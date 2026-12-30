import { fieldGen } from '../../domain/config/FieldRules';
import type { CoachTexts } from '../../domain/services/BattleEngine';
import { healsAfter } from '../../domain/battle/BringPick';
import { isSaving, saveWinnings } from '../../domain/savings/Savings';
import { fullyHealed } from '../../domain/mechanics/Healing';
import { gen } from '../../domain/config/BattleRules';
import { feature, featureOn, ALWAYS } from '../../domain/config/Features';
import { teraCharge } from '../../domain/battle/PlayerGimmicks';
import type { RoamerService } from '../world/RoamerService';
import { removePokeblock, safariPokeblockReaction } from '../../domain/pokeblock/Pokeblock';
import { text, textPages } from '../../shared/Texts';
import type { RandomSource } from '../../domain/services/RandomSource';
import { pokerusAfterBattle, pokerusRules } from '../../domain/pokemon/Pokerus';
import { adjustFriendship, soothingItems } from '../../domain/pokemon/Friendship';
import type { EvolutionService } from '../pokemon/EvolutionService';
import { markCaught, markSeen, opponentsSentOut } from '../../domain/pokedex/Pokedex';
import { ok, err, domainError, type Result } from '../../shared/Result';
import type { BattleAction, BattleOutcome, BattleState } from '../../domain/battle/BattleTypes';
import type { DomainEvent } from '../../domain/events/DomainEvent';
import { ItemId } from '../../domain/items/Item';
import type { BattleEngine, BattleTransition } from '../../domain/services/BattleEngine';
import { MAX_PARTY_SIZE, PokemonInstance, type PokemonData, type PokemonUid } from '../../domain/pokemon/PokemonInstance';
import * as Storage from '../../domain/storage/PokemonStorage';
import { EMPTY_GAME_CONFIG, storageName, type GameConfig } from '../../domain/config/GameConfig';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';
import { pokedexId, pokedexIds } from '../pokemon/pokedexIds';
import { chooseMoveToReplace, learnedMoveText, type MoveLearnDialog, forgetRules } from '../pokemon/MoveLearnFlow';
import type { MoveId } from '../../domain/pokemon/Move';

export type BattleTurnInput =
  | { readonly kind: 'actions'; readonly actions: readonly BattleAction[] }
  | { readonly kind: 'replacement'; readonly partyIndex: number }
  /** ESTILO CAMBIO: cambiar (índice) o no (null) antes de que el rival saque a otro. */
  | { readonly kind: 'shift'; readonly partyIndex: number | null }
  | { readonly kind: 'catch'; readonly itemId: ItemId | null };


/** Tope de dinero (MAX_MONEY). */
const MAX_MONEY = 999_999;

/** sWhiteOutBadgeMoney: por cada nivel del Pokémon más alto, según las medallas. */
const WHITEOUT_MONEY = [8, 16, 24, 36, 48, 64, 80, 100, 120] as const;

/**
 * Juega un turno: lo pasa por el combate, lo enseña y, al acabar, guarda lo que ha cambiado (experiencia, dinero, capturas,
 * evoluciones…).
 */
export class ExecuteBattleTurnUseCase {
  /** Los errantes (lo pone createGameApplication). */
  roamers: RoamerService | null = null;
  /** Lo que pasa en la tele tras un combate salvaje. */
  afterWildBattle: (() => Promise<void>) | null = null;

  constructor(
    private readonly session: GameSession,
    private readonly engine: BattleEngine,
    private readonly data: IDataRepositoryPort,
    private readonly events: IEventPublisherPort,
    private readonly renderer: IRendererPort,
    private readonly audio: IAudioPort,
    /** Se llama al volver al mapa (p. ej. para continuar el script que lanzó el combate, o reaparecer tras perder). */
    private readonly onReturnToOverworld: (outcome: BattleOutcome | null) => Promise<void> = async () => {},
    private readonly evolution: EvolutionService | null = null,
    // Sin fuente de azar (tests antiguos): nunca hay contagio.
    private readonly random: RandomSource = { nextInt: (n) => n - 1, range: (_min, max) => max, chance: () => false, nextUint32: () => 0xffffffff },
  ) {}

  /** Objetos que doblan el premio y bayas (se cargan al empezar a jugar el turno). */
  private doublePrize = new Set<string>();
  private berries = new Set<string>();
  /** Los que, equipados, aumentan la amistad. */
  private soothing: ReadonlySet<string> = new Set();

  /** Las flags de las medallas (para el dinero que se pierde). */
  private badgeFlags: readonly string[] = [];
  /** La configuración del juego, por la generación de cada regla. */
  private rules: GameConfig = EMPTY_GAME_CONFIG;

  /** Los datos del juego que hacen falta para el turno. */
  private async loadItemSets(): Promise<void> {
    this.rules = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    this.badgeFlags = this.rules.flags.badges;
    if (this.berries.size > 0) return;
    const items = typeof this.data.getAllItems === 'function' ? await this.data.getAllItems().catch(() => new Map()) : new Map();
    this.soothing = soothingItems(items.values());
    for (const item of items.values()) {
      if (item.holdEffect === 'double_prize') this.doublePrize.add(String(item.id));
      if (item.pocket === 'berries') this.berries.add(String(item.id));
    }
  }

  /** Juega un turno con lo que ha elegido el jugador. Falla si no hay combate o la acción no es legal. */
  async execute(input: BattleTurnInput): Promise<Result<BattleState>> {
    await this.loadItemSets();
    if (this.session.mode !== 'battle') {
      return err(domainError('battle.not_active', 'No hay combate en curso'));
    }
    const state = this.session.requireBattle();
    if (input.kind === 'catch' && input.itemId && this.session.requirePlayer().inventory.quantityOf(input.itemId) === 0) return err(domainError('battle.item_missing', `No te quedan ${input.itemId}`));
    const itemAction = input.kind === 'actions' ? input.actions.find((a) => a.kind === 'item' && a.actor.side === 'player') : undefined;
    // Las bolas de un concurso de capturas no están en la mochila.
    const contestBall = itemAction?.kind === 'item' && String(state.field?.['contestBall'] ?? '') === String(itemAction.itemId);
    if (itemAction && !contestBall && state.field?.['contestBall'] !== undefined) return err(domainError('battle.illegal_action', 'En el concurso solo se usan sus bolas'));
    if (contestBall && Number(state.field?.['contestBalls']) <= 0) return err(domainError('battle.item_missing', 'No quedan bolas del concurso'));
    if (!contestBall && itemAction?.kind === 'item' && this.session.requirePlayer().inventory.quantityOf(itemAction.itemId) === 0) {
      return err(domainError('battle.item_missing', `No te quedan ${itemAction.itemId}`));
    }
    // Zona Safari: el Pokécubo elegido del estuche se gasta al lanzarlo (PokeblockAction_UseInBattle) y el salvaje
    // reacciona según su naturaleza.
    let actions = input.kind === 'actions' ? input.actions : [];
    const thrown = actions.find((a): a is Extract<BattleAction, { kind: 'safari_pokeblock' }> => a.kind === 'safari_pokeblock' && a.pokeblockIndex !== undefined);
    if (thrown) {
      const player = this.session.requirePlayer();
      const block = (player.data.pokeblocks ?? [])[thrown.pokeblockIndex!];
      const wild = state.sides.opponent.party.find((p) => p.uid === state.sides.opponent.active[0]?.pokemonUid);
      if (!block || !wild) return err(domainError('battle.illegal_action', 'Ese Pokécubo no está en el estuche'));
      this.session.player = player.with({ pokeblocks: removePokeblock(player.data.pokeblocks ?? [], thrown.pokeblockIndex!) });
      const resolved: BattleAction = { kind: 'safari_pokeblock', actor: thrown.actor, name: text(`gPokeblockNames_${block.color}`), color: block.color, reaction: safariPokeblockReaction(wild.nature, block) };
      actions = actions.map((a) => (a === thrown ? resolved : a));
    }
    const result: Result<BattleTransition> = input.kind === 'actions'
      ? this.engine.submitActions(state, actions)
      : input.kind === 'shift'
        ? this.engine.submitShift(state, input.partyIndex)
        : input.kind === 'catch'
        ? this.engine.submitCatch(state, input.itemId)
        : this.engine.submitReplacement(state, input.partyIndex);
    if (!result.ok) return result;

    let next = result.value.state;
    this.trackSummary(state, result.value.events);
    // Al terminar: texto de derrota del entrenador, dinero ganado o perdido.
    const money = this.session.requirePlayer().data.money;
    const events = next.phase === 'finished' ? [...result.value.events, ...this.endingEvents(next), ...this.payDayEvents(next)] : result.value.events;
    // Si alguien guarda parte de lo que se gana, se la queda ya.
    if (next.phase === 'finished') {
      const player = this.session.requirePlayer();
      this.session.player = saveWinnings(player, this.rules.savings, player.data.money - money, this.random);
    }
    this.session.battle = next;
    // Los eventos se publican antes de esperar al renderer para que la UI externa se sincronice.
    const sentOut = opponentsSentOut(events, !!state.sides.player.trainerB && feature(this.rules, 'battle.partnerMonsSeen'));
    if (sentOut.length > 0) this.session.player = markSeen(this.session.requirePlayer(), await pokedexIds(this.data, sentOut));
    this.events.publishAll(events);
    const cut = next.phase === 'finished' ? endMusicAt(events, next) : -1;
    // Aprender movimientos a mitad de la secuencia (BattleScript_AskToLearnMove): se para en cada aviso.
    let start = 0;
    for (const [i, event] of events.entries()) {
      if (i === cut) {
        await this.renderer.playSequence(events.slice(start, i));
        start = i;
        await this.playEndMusic(next);
      }
      if (event.type !== 'battle.move_learn_prompt' && event.type !== 'battle.revive_choice' && event.type !== 'battle.caught') continue;
      await this.renderer.playSequence(events.slice(start, i));
      start = i + 1;
      if (event.type === 'battle.caught') {
        await this.welcomeCaught(next, event.pokemonUid);
        continue;
      }
      next = event.type === 'battle.revive_choice' ? await this.reviveInBattle(next) : await this.learnInBattle(next, event.pokemonUid, event.moveId);
      this.session.battle = next;
    }
    await this.renderer.playSequence(events.slice(start));
    // Una bola apartada por el entrenador no se gasta.
    if (contestBall) next = this.spendContestBall(next);
    else if (itemAction?.kind === 'item' && !events.some((e) => e.type === 'battle.capture_attempted' && e.blocked && !e.spent)) await this.consumeItem(itemAction.itemId);
    if (input.kind === 'catch' && input.itemId) await this.consumeItem(input.itemId);
    await this.renderer.updateBattle(next, { inventory: this.session.requirePlayer().data.inventory });

    if (next.phase === 'finished') await this.finish(next);
    return ok(next);
  }

  /** Un combate que ya está decidido al empezar (las trampas que traía han debilitado al último): lo que se dice al acabar y la vuelta al mapa. */
  async settle(state: BattleState): Promise<void> {
    await this.loadItemSets();
    const events = [...this.endingEvents(state), ...this.payDayEvents(state)];
    this.events.publishAll(events);
    await this.playEndMusic(state);
    await this.renderer.playSequence(events);
    await this.finish(state);
  }

  /** La música de victoria (la del entrenador, si tiene la suya) o de captura; se calla el aviso de pocos PS. */
  private async playEndMusic(state: BattleState): Promise<void> {
    const audio = (await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG)).audio;
    this.audio.stopSound?.('se_low_health');
    if (state.outcome?.kind === 'win') this.audio.playMusic(state.kind === 'trainer' ? (state.sides.opponent.trainer?.victoryMusic ?? audio.trainerVictory) : audio.wildVictory);
    else if (state.outcome?.kind === 'caught') {
      if (!audio.caughtIntro) return this.audio.playMusic(audio.caught);
      // MUS_RG_CAUGHT_INTRO suena como efecto con la música parada y luego empieza la de captura.
      this.audio.stopMusic();
      void this.audio.playFanfare(audio.caughtIntro).then(() => {
        if (this.session.battle?.id === state.id) this.audio.playMusic(audio.caught);
      });
    }
  }

  /** Cambia de sitio dos movimientos en mitad del combate (HandleMoveSwitching). */
  async swapMoves(slot: number, a: number, b: number): Promise<Result<BattleState>> {
    const state = this.session.battle;
    if (!state) return err(domainError('battle.none', 'No hay combate'));
    const result = this.engine.swapMoves(state, slot, a, b);
    if (!result.ok) return result;
    // Sin avisar a la pantalla: es ella la que lo pide, a medio elegir, y ya tiene el estado nuevo en la sesión.
    this.session.battle = result.value.state;
    return ok(result.value.state);
  }

  /**
   * Un movimiento nuevo con cuatro ya sabidos (Cmd_yesnoboxlearnmove): pregunta en el cuadro del combate, la ficha
   * para olvidar y, si se elige uno, lo cambia en el combate y suena la fanfarria de "¡X aprendió Y!".
   */
  private async learnInBattle(state: BattleState, uid: PokemonUid, moveId: MoveId): Promise<BattleState> {
    const mon = state.sides.player.party.find((p) => p.uid === uid);
    if (!mon || mon.moves.some((m) => m.moveId === moveId)) return state;
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const move = await this.data.getMove(moveId).catch(() => null);
    if (!move) return state;
    const species = await this.data.getSpecies(mon.speciesId).catch(() => null);
    const name = mon.nickname ?? species?.name.toUpperCase() ?? String(mon.speciesId);
    const known = await Promise.all(mon.moves.map((m) => this.data.getMove(m.moveId).then((x) => x.name.toUpperCase()).catch(() => String(m.moveId))));
    const dialog: MoveLearnDialog = {
      message: (pages) => this.renderer.battleMessage(pages),
      ask: (pages) => this.renderer.battleAsk(pages),
      chooseMoveToForget: (request) => this.renderer.chooseMoveToForget(request),
      playSe: (id) => this.audio.playSound(id.toLowerCase()),
    };
    const slot = await chooseMoveToReplace(
      dialog,
      { mon, moveId, unforgettable: forgetRules(config).unforgettable },
      { mon: name, move: move.name.toUpperCase(), known },
      { style: 'battle', ...forgetRules(config) },
    );
    if (slot === null) return state;
    const learned = this.engine.learnMove(state, uid, moveId, slot);
    if (!learned.ok) return state;
    if (config.audio.levelUp) void this.audio.playFanfare(config.audio.levelUp);
    await this.renderer.battleMessage(learnedMoveText('battle', name, move.name.toUpperCase()));
    await this.renderer.updateBattle(learned.value.state, { inventory: this.session.requirePlayer().data.inventory });
    return learned.value.state;
  }

  /** El concurso se queda con el recién capturado. */
  private contestKeeps = false;

  /** BugContestSwapMon: en un concurso solo se guarda uno, así que si ya hay otro se elige con cuál quedarse. El mote se pone al acabar. */
  private async keepInContest(name: string): Promise<void> {
    this.contestKeeps = true;
    const kept = this.session.requirePlayer().data.catchContest?.mon;
    if (!kept) return;
    const names = { caught: name, kept: (await this.data.getSpecies(kept.speciesId)).name };
    this.contestKeeps = await this.renderer.battleAsk(textPages('contest.swap', names));
    await this.renderer.battleMessage(textPages(this.contestKeeps ? 'contest.swapped' : 'contest.not_swapped', names));
  }

  /** Lo que se ha decidido con el recién capturado: su mote y, con el equipo lleno, a quién sustituye. */
  private caught: { readonly nickname: string | null; readonly swap: number | null } = { nickname: null, swap: null };

  /**
   * BattleScript_SuccessBallThrow: si la especie es nueva, su ficha de la Pokédex; el mote; y con el equipo lleno, si se
   * cambia por uno del equipo (B_CATCH_SWAP_INTO_PARTY, sin mandar al PC a los que saben una MO) o va a la caja.
   */
  private async welcomeCaught(state: BattleState, uid: PokemonUid): Promise<void> {
    this.caught = { nickname: null, swap: null };
    const mon = state.sides.opponent.party.find((p) => p.uid === uid);
    const species = mon ? await this.data.getSpecies(mon.speciesId).catch(() => null) : null;
    if (!mon || !species) return;
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const player = this.session.requirePlayer();
    const name = species.name;
    const say = (key: string, params: Record<string, string>): Promise<void> => this.renderer.battleMessage(textPages(key, params));
    const dexId = await pokedexId(this.data, mon.speciesId);
    if (!(player.data.pokedex.caught as readonly string[]).includes(dexId)) {
      await say('STRINGID_PKMNDATAADDEDTODEX', { B_DEF_NAME: name });
      const base = String(species.id) === dexId ? species : await this.data.getSpecies(dexId as never).catch(() => species);
      const national = !config.pokedex.nationalFlag || player.hasFlag(config.pokedex.nationalFlag) || base.regionalDex === undefined;
      await this.renderer.battleDexPage?.(String(species.id), String(national ? base.nationalDex : base.regionalDex).padStart(3, '0'), mon.shiny);
    }
    if (state.field?.['contestBall'] !== undefined) return this.keepInContest(name);
    if (await this.renderer.battleAsk(textPages('STRINGID_GIVENICKNAMECAPTURED', { B_DEF_NAME: name }))) {
      const typed = (await this.renderer.battleAskName?.({ maxLength: 12, speciesId: String(mon.speciesId), speciesName: name, gender: mon.gender }) ?? '').trim();
      if (typed && typed.toUpperCase() !== name.toUpperCase()) this.caught = { ...this.caught, nickname: typed };
    }
    if (player.party.length < MAX_PARTY_SIZE) return;
    if (this.renderer.battleChooseForBox && gen(config, 'catchSwapIntoParty') >= 7 && await this.renderer.battleAsk(textPages('STRINGID_SENDCAUGHTMONPARTYORBOX', { B_DEF_NAME: this.caught.nickname ?? name }))) {
      // El equipo, como ha quedado en el combate.
      const party = state.sides.player.party;
      const moves = await this.data.getAllItems().then((items) => new Set([...items.values()].flatMap((i) => (i.effect.kind === 'teach_move' && String(i.id).startsWith('hm') ? [i.effect.moveId] : [])))).catch(() => new Set<string>());
      const locked = party.flatMap((p, i) => (p.moves.some((m) => moves.has(String(m.moveId))) ? [i] : []));
      const swap = await this.renderer.battleChooseForBox(party, locked);
      if (swap >= 0) this.caught = { ...this.caught, swap };
    }
    const gone = this.caught.swap !== null ? state.sides.player.party[this.caught.swap] : null;
    const goneSpecies = gone ? await this.data.getSpecies(gone.speciesId).catch(() => null) : null;
    const boxed = gone ? gone.nickname ?? goneSpecies?.name ?? String(gone.speciesId) : this.caught.nickname ?? name;
    // A qué caja irá (SendMonToPC: la actual o la siguiente con sitio).
    const spot = Storage.storeMon(player, gone ?? mon);
    if (!spot.ok) return;
    const pc = storageName(config, (f) => player.hasFlag(f));
    await this.renderer.battleMessage(textPages('battle.sent_to_pc', { name: boxed, pc, box: Storage.boxName(player, spot.value.box) }));
  }

  /** Plegaria Vital del jugador: elige un debilitado (el menú no deja salir sin elegir) y vuelve con la mitad de PS. */
  private async reviveInBattle(state: BattleState): Promise<BattleState> {
    const index = await this.renderer.battleChooseFainted();
    const revived = this.engine.revive(state, index);
    if (!revived.ok) return state;
    const mon = revived.value.state.sides.player.party[index];
    const species = mon ? await this.data.getSpecies(mon.speciesId).catch(() => null) : null;
    await this.renderer.battleMessage(textPages('STRINGID_PKMNREVIVEDREADYTOFIGHT', { B_BUFF1: mon?.nickname ?? species?.name.toUpperCase() ?? '' }));
    await this.renderer.updateBattle(revived.value.state, { inventory: this.session.requirePlayer().data.inventory });
    return revived.value.state;
  }

  /** gBattleResults: los dos primeros que salieron, el último movimiento y qué pasó (para los reporteros de la TV). */
  private trackSummary(state: BattleState, events: readonly DomainEvent[]): void {
    const speciesOf = (uid: PokemonUid | undefined): string | null => (uid ? String(state.sides.player.party.find((p) => p.uid === uid)?.speciesId ?? '') || null : null);
    let s = this.session.battleSummary?.battleId === String(state.id) ? this.session.battleSummary : {
      battleId: String(state.id), mon1: speciesOf(state.sides.player.active[0]?.pokemonUid), mon2: null, lastMove: null,
      damaged: false, fainted: false, healed: false, threwBall: false,
    };
    for (const e of events) {
      if (e.type === 'battle.pokemon_sent_out' && e.at.side === 'player') {
        const species = String(e.pokemon.speciesId);
        if (!s.mon1) s = { ...s, mon1: species };
        else if (!s.mon2 && species !== s.mon1) s = { ...s, mon2: species };
      } else if (e.type === 'battle.move_used' && e.user.side === 'player') s = { ...s, lastMove: String(e.moveId) };
      else if (e.type === 'battle.damage_dealt' && e.target.side === 'player') s = { ...s, damaged: true };
      else if (e.type === 'battle.pokemon_fainted' && e.at.side === 'player') s = { ...s, fainted: true };
      else if (e.type === 'battle.capture_attempted') s = { ...s, threwBall: true };
      else if (e.type === 'item.used') s = { ...s, healed: true };
    }
    this.session.battleSummary = s;
  }

  /** Día de Pago: al ganar se recoge el dinero esparcido (BattleScript_PayDayMoneyAndPickUpItems). */
  private payDayEvents(state: BattleState): DomainEvent[] {
    const amount = Number(state.field?.['payDay'] ?? 0);
    if (amount <= 0 || state.outcome?.kind !== 'win') return [];
    const player = this.session.requirePlayer();
    this.session.player = player.with({ money: Math.min(MAX_MONEY, player.data.money + amount) });
    return [{ type: 'battle.message', battleId: state.id, key: 'STRINGID_PLAYERPICKEDUPMONEY', params: { buff1: amount } }];
  }

  /**
   * Fin de combate como en el original: contra un entrenador, su frase de
   * derrota y el premio (4 × nivel del último Pokémon × dinero de la clase);
   * al perder, se pierde la mitad del dinero.
   */
  private endingEvents(state: BattleState): DomainEvent[] {
    const player = this.session.requirePlayer();
    const trainer = state.sides.opponent.trainer;
    const message = (key: string, params: Record<string, string | number>): DomainEvent => ({ type: 'battle.message', battleId: state.id, key, params });
    // El primer combate, con el profesor al lado: también comenta cómo ha acabado; y lo que dice el rival al ganar.
    const guide = state.field?.['coach'] !== undefined ? (JSON.parse(String(state.field['coach'])) as CoachTexts) : null;
    const comment = (key: string | undefined): DomainEvent[] => (key ? [{ type: 'battle.coach', battleId: state.id, lines: [{ key }] }] : []);
    const early = this.session.pendingTrainerBattle?.earlyRival;
    const taunt = early && state.outcome?.kind === 'lose' && early.victory && trainer ? [message('trainer_defeat_text', { trainer: trainer.name, text: early.victory.join('\n') }), ...comment(guide?.lose)] : [];
    // Combates de instalación (BattleScript_FrontierTrainerBattleWon): sin dinero al ganar ni al perder.
    if (this.session.pendingTrainerBattle?.facility && state.kind === 'trainer') {
      if (state.outcome?.kind !== 'win' || !trainer) return [];
      const second = state.sides.opponent.trainerB ?? null;
      return (second ? [trainer, second] : [trainer]).filter((t) => t.defeatText).map((t) => message('trainer_defeat_text', { trainer: t.name, text: t.defeatText ?? '' }));
    }
    if (state.outcome?.kind === 'win' && state.kind === 'trainer' && trainer) {
      // GetTrainerMoneyToGive: 4 × nivel del último × dinero de la clase; ×2 en un combate doble de un solo
      // entrenador; con dos entrenadores, la suma de los dos.
      const second = state.sides.opponent.trainerB ?? null;
      const trainers = second ? [trainer, second] : [trainer];
      const doubled = !second && state.format === 'double' ? 2 : 1;
      // Moneda Amuleto / Incienso Duplo (HOLD_EFFECT_DOUBLE_PRIZE) en uno que haya salido: el doble (moneyMultiplier).
      const fought = new Set(Object.values(state.participants).flat().map(String));
      const amulet = state.sides.player.party.some((p) => fought.has(String(p.uid)) && p.heldItemId && this.doublePrize.has(String(p.heldItemId))) ? 2 : 1;
      const reward = trainers.reduce((sum, t) => sum + 4 * (t.party[t.party.length - 1]?.level ?? 1) * t.baseReward * doubled * amulet * (state.field?.['happyHour'] ? 2 : 1), 0);
      this.session.player = player.with({ money: Math.min(MAX_MONEY, player.data.money + reward) });
      const out: DomainEvent[] = [];
      for (const t of trainers) if (t.defeatText) out.push(message('trainer_defeat_text', { trainer: t.name, text: t.defeatText }));
      out.push(message(isSaving(player, this.rules.savings) ? 'money_won_saved' : 'money_won', { player: player.data.name, amount: reward, trainer: trainer.name }));
      return [...out, ...comment(guide?.win)];
    }
    // B_FLAG_NO_WHITEOUT: ni textos ni dinero perdido; la historia sigue.
    if (state.outcome?.kind === 'lose' && !Number(state.field?.['noWhiteout'] ?? 0)) {
      // Cmd_getmoneyreward (B_WHITEOUT_MONEY, 4.ª generación en adelante): según las medallas y el nivel más alto.
      const level = Math.max(1, ...player.data.party.filter((p) => !p.isEgg).map((p) => p.level));
      const badges = this.badgeFlags.filter((f) => player.hasFlag(f)).length;
      const lost = gen(this.rules, 'whiteoutMoney') < 4 ? Math.floor(player.data.money / 2) : Math.min(player.data.money, (WHITEOUT_MONEY[Math.min(badges, WHITEOUT_MONEY.length - 1)] ?? 0) * level);
      this.session.player = player.with({ money: player.data.money - lost });
      const paid = message(state.kind === 'trainer' ? 'STRINGID_PLAYERWHITEOUT2_TRAINER' : 'STRINGID_PLAYERWHITEOUT2_WILD', { buff1: lost });
      return state.outcome.forfeited ? [paid] : [...taunt, message('STRINGID_PLAYERWHITEOUT', {}), paid, message('STRINGID_PLAYERWHITEOUT3', {})];
    }
    return taunt;
  }

  /** Descuenta de la mochila el objeto usado en combate. */
  private async consumeItem(itemId: ItemId): Promise<void> {
    const player = this.session.requirePlayer();
    const item = await this.data.getItem(itemId);
    const removed = player.inventory.remove(item.pocket, item.id);
    if (!removed.ok) return;
    this.session.player = player.withInventory(removed.value);
    this.events.publish({ type: 'inventory.changed', itemId: item.id, quantity: removed.value.quantityOf(item.id), inventory: removed.value.toJSON() });
  }

  /** Gasta una bola del concurso de capturas: en el combate y en lo que lleva el jugador. */
  private spendContestBall(state: BattleState): BattleState {
    const balls = Number(state.field?.['contestBalls']) - 1;
    const player = this.session.requirePlayer();
    if (player.data.catchContest) this.session.player = player.with({ catchContest: { ...player.data.catchContest, balls } });
    const next = { ...state, field: { ...state.field, contestBalls: balls } };
    this.session.battle = next;
    return next;
  }

  /** Vuelca el equipo resultante (PS, PP, EXP, capturas) al estado del jugador. */
  private async finish(state: BattleState): Promise<void> {
    // ActivateTera: el Teraorbe pierde la carga (B_FLAG_TERA_ORB_CHARGED) hasta que se cure al equipo.
    const settings = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const spent = Number(state.field?.['gimmickUsed:player:0:tera'] ?? 0) > 0 && !featureOn(settings, 'tera.freeFlag', this.session.requirePlayer()) ? teraCharge(this.session.requirePlayer(), settings) : null;
    if (spent) this.session.player = this.session.requirePlayer().clearFlag(spent);
    // HandleBattleVariantEndParty: el combate aéreo se acaba aquí.
    const sky = Number(state.field?.['skyBattle'] ?? 0) > 0 ? feature(settings, 'skyBattle.flag') : null;
    if (sky && sky !== ALWAYS) this.session.player = this.session.requirePlayer().clearFlag(sky);
    // Tras elegir equipo, vuelve como estaba (LoadPlayerParty) salvo con `bringPick.retainChanges`, y se cura si toca.
    const picked = Number(state.field?.['bringPick'] ?? 0) > 0 ? feature(settings, 'bringPick.flag') : null;
    if (picked && picked !== ALWAYS) this.session.player = this.session.requirePlayer().clearFlag(picked);
    const untouched = picked !== null && !feature(settings, 'bringPick.retainChanges');
    const player = this.session.requirePlayer();
    const outcome = state.outcome;
    // Amistad: +por cada nivel subido, -1 si se debilitó (AdjustFriendship en el combate).
    const before = new Map(player.data.party.map((p) => [p.uid as string, p]));
    const where = { mapSection: this.session.currentMap?.data.regionMapSection ?? null, soothing: this.soothing };
    // El del rival de más nivel que queda en el campo: contra uno 30 niveles por encima, la derrota duele más.
    const strongest = Math.max(0, ...state.sides.opponent.active.map((a) => state.sides.opponent.party.find((m) => m.uid === a?.pokemonUid)?.level ?? 0));
    const leveled: PokemonUid[] = [];
    // En el Frente y las demás instalaciones la amistad no cambia (ShouldSkipFriendshipChange).
    const facility = this.session.pendingTrainerBattle?.facility || this.session.pendingTrainerBattle?.frontier || Number(state.field?.['facility'] ?? 0) > 0;
    // Con compañero solo vuelven los Pokémon del jugador (los del compañero no son suyos).
    const side = state.sides.player;
    const partnered = !!side.trainerB && !!side.owners;
    const battleParty = partnered ? side.party.filter((_, i) => side.owners?.[i] === 0) : side.party;
    const withFriendship = battleParty.map((p) => {
      const old = before.get(p.uid);
      let mon: PokemonData = p;
      // TryRestoreHeldItems (B_RESTORE_HELD_BATTLE_ITEMS Gen 9 y B_TRAINERS_KNOCK_OFF_ITEMS): lo que llevaba al empezar
      // vuelve, lo haya gastado, perdido o cambiado, salvo las bayas.
      if (old?.heldItemId && gen(settings, 'restoreHeldBattleItems') >= 9 && p.heldItemId !== old.heldItemId && !this.berries.has(String(old.heldItemId))) mon = { ...mon, heldItemId: old.heldItemId };
      if (old && p.level > old.level) {
        leveled.push(p.uid);
        for (let l = old.level; l < p.level && !facility; l++) mon = adjustFriendship(mon, 'grow_level', where);
      }
      if (!facility && old && old.currentHp > 0 && p.currentHp === 0) mon = adjustFriendship(mon, strongest - p.level > 29 ? 'faint_large' : 'faint_small', where);
      return mon;
    });
    // Pokérus: contagio y propagación al volver del combate.
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const infected = pokerusAfterBattle(withFriendship, pokerusRules(config, this.session.player ?? undefined), this.random);
    // Derrota: (simplificado) el equipo se recupera por completo, como al volver a casa.
    let party = infected.map((p) => {
      const mon = PokemonInstance.create(p);
      return outcome?.kind === 'lose' && !Number(state.field?.['noWhiteout'] ?? 0)
        ? mon.with({ currentHp: p.stats.hp, status: { kind: 'none' }, moves: p.moves.map((m) => ({ ...m })) })
        : mon;
    });
    // La mitad que luchó vuelve a su sitio en el equipo entero (CB2_EndSpecialTrainerBattle / LoadPlayerParty).
    if (partnered || battleParty.length < player.data.party.length) {
      const fought = new Map(party.map((p) => [String(p.data.uid), p]));
      party = player.data.party.map((p) => fought.get(String(p.uid)) ?? PokemonInstance.create(p));
      this.session.halfParty = null;
    }
    let toBox: PokemonData | null = null;
    let contestMon: PokemonData | null = null;
    if (outcome?.kind === 'caught') {
      const found = state.sides.opponent.party.find((p) => p.uid === outcome.pokemonUid);
      const { nickname, swap } = this.caught;
      this.caught = { nickname: null, swap: null };
      // Nota del entrenador: nivel y zona donde se capturó.
      const caught = found ? PokemonInstance.create({ ...found, ...(nickname ? { nickname } : {}), met: { level: found.level, mapSection: this.session.currentMap?.data.regionMapSection ?? null } }) : null;
      const contest = state.field?.['contestBall'] !== undefined ? this.session.requirePlayer().data.catchContest : undefined;
      if (contest) {
        // En un concurso no entra en el equipo: lo guardan los del concurso.
        if (caught && this.contestKeeps) contestMon = caught.data;
      } else if (caught && party.length < MAX_PARTY_SIZE) party = [...party, caught];
      else if (caught && swap !== null && party[swap]) {
        toBox = party[swap]!.data;
        party = party.map((p, k) => (k === swap ? caught : p));
      } else if (caught) toBox = caught.data;
    }
    if (untouched) party = player.data.party.map((p) => PokemonInstance.create(p));
    if (picked && healsAfter(settings)) {
      const moves = await this.data.getAllMoves();
      party = party.map((p) => PokemonInstance.create(fullyHealed(p.data, moves)));
    }
    const updated = player.withParty(party);
    if (updated.ok) {
      let next = updated.value;
      // Pokédex: la especie capturada queda registrada.
      const caughtMon = outcome?.kind === 'caught' ? state.sides.opponent.party.find((p) => p.uid === outcome.pokemonUid) : undefined;
      if (caughtMon) next = markCaught(next, await pokedexId(this.data, caughtMon.speciesId)).incrementStat('pokemon_captures');
      // Con el equipo lleno, la captura (o el sustituido) va a la caja actual del PC (SendMonToPC).
      if (toBox) {
        const stored = Storage.storeMon(next, toBox);
        if (stored.ok) next = stored.value.player;
      }
      if (contestMon && next.data.catchContest) next = next.with({ catchContest: { ...next.data.catchContest, mon: contestMon } });
      this.session.player = next;
      this.events.publish({ type: 'party.changed', party: next.data.party });
    }
    // CB2_EndSafariBattle: las Safari Balls que quedan, las capturas y los Pokécubos lanzados.
    const safariBalls = state.field?.['safariBalls'];
    const inSafari = this.session.requirePlayer().data.safari;
    if (safariBalls !== undefined && inSafari) {
      this.session.player = this.session.requirePlayer().with({
        safari: {
          ...inSafari,
          balls: Number(safariBalls),
          caught: inSafari.caught + (outcome?.kind === 'caught' ? 1 : 0),
          pokeblocksUsed: inSafari.pokeblocksUsed + Number(state.field?.['safariPkblThrows'] ?? 0),
        },
      });
    }
    // Recogida y Recogemiel, al ganar.
    if (outcome?.kind === 'win') await this.pickUpItems(state.rules?.arena === true || Number(state.field?.['facility'] ?? 0) > 0);
    // Lo robado a los salvajes, a la mochila (wildItemPending).
    for (const id of String(state.field?.['stolenItems'] ?? '').split(',').filter(Boolean)) {
      const item = await this.data.getItem(ItemId(id)).catch(() => null);
      const bag = item ? this.session.requirePlayer().inventory.add(item.pocket, item.id, 1) : null;
      if (bag?.ok) this.session.player = this.session.requirePlayer().with({ inventory: bag.value.toJSON() });
    }
    // UpdateRoamerHPStatus / SetRoamerInactive (BATTLE_TYPE_ROAMER).
    this.roamers?.afterBattle(state, outcome ?? null);
    // TryPutPokemonTodayOnAir: tras un combate salvaje, las noticias y los brotes de la tele.
    if (state.kind === 'wild') await this.afterWildBattle?.();
    // gBattleResults.lastUsedMovePlayer / lastUsedMoveOpponent (el Domo Batalla dice con qué se ganó).
    this.session.lastBattleMoves = { player: String(state.field?.['lastUsedMove:player'] ?? ''), opponent: String(state.field?.['lastUsedMove:opponent'] ?? '') };
    this.session.battle = null;
    this.session.mode = 'overworld';
    await this.renderer.setMode('overworld');
    await this.renderer.showMap(this.session.effectiveMap(), this.session.requirePlayer());
    this.events.publish({ type: 'player.updated', player: this.session.requirePlayer().toJSON() });
    // Evoluciones de los que subieron de nivel (también tras perder, desde la 6.ª generación).
    // Las que piden algo del combate (críticos de Farfetch'd de Galar) se miran en todo el equipo.
    const rules = await this.data.getGameConfig().catch(() => null);
    if (this.evolution && !untouched && (outcome?.kind !== 'lose' || gen(rules, 'evolutionAfterWhiteout') >= 6)) await this.evolution.afterBattle(leveled, (uid) => Number(state.field?.[`crits:${uid}`] ?? 0));
    await this.onReturnToOverworld(outcome ?? null);
  }

  /** Cmd_pickup: los que no llevan nada pueden acabar con un objeto (Recogida, un 10 %; Recogemiel, un 5 % por tramo de diez niveles). */
  private async pickUpItems(facility: boolean): Promise<void> {
    const config = await this.data.getGameConfig().catch(() => null);
    const pickup = config?.pickup;
    // En las instalaciones del Frente, lo que llevan vuelve a ser lo de antes al salir.
    if (!pickup || facility) return;
    const player = this.session.requirePlayer();
    const party = player.data.party.map((mon) => {
      // P_SHUCKLE_BERRY_JUICE: en la 2.ª generación, una de cada dieciséis veces fermenta la baya que lleva.
      if (String(mon.speciesId) === 'shuckle' && mon.heldItemId === 'oran_berry' && fieldGen(config, 'heldBerryJuice') === 2 && this.random.nextInt(16) === 0) return { ...mon, heldItemId: ItemId('berry_juice') };
      if (mon.isEgg || mon.heldItemId) return mon;
      const tier = Math.min(9, Math.floor((mon.level - 1) / 10));
      let item: string | undefined;
      if (String(mon.abilityId) === 'pickup' && this.random.nextInt(10) === 0) {
        let roll = this.random.nextInt(100);
        item = pickup.items.find((x) => (roll -= x.percent[tier] ?? 0) < 0)?.item;
      } else if (String(mon.abilityId) === 'honey_gather' && this.random.nextInt(100) < (tier + 1) * 5) item = pickup.honey;
      return item ? { ...mon, heldItemId: ItemId(item) } : mon;
    });
    if (party.some((m, i) => m !== player.data.party[i])) this.session.player = player.with({ party });
  }
}

/**
 * Cuándo empieza la música del final: con un salvaje, al repartir la experiencia (Cmd_getexp); con un entrenador, al acabar
 * (HandleEndTurn_BattleWon); al capturar, después de la bola.
 */
const endMusicAt = (events: readonly DomainEvent[], state: BattleState): number => {
  const find = (type: DomainEvent['type']): number => events.findIndex((e) => e.type === type);
  const ended = find('battle.ended');
  if (state.outcome?.kind === 'caught') return events.findIndex((e) => e.type === 'battle.capture_attempted' && e.success) + 1;
  if (state.outcome?.kind !== 'win' || state.kind === 'trainer') return ended;
  // La experiencia del último en caer.
  const fainted = events.map((e) => e.type === 'battle.pokemon_fainted' && e.at.side === 'opponent').lastIndexOf(true);
  const exp = events.findIndex((e, i) => i > fainted && e.type === 'battle.exp_gained');
  return exp >= 0 ? exp : ended;
};
