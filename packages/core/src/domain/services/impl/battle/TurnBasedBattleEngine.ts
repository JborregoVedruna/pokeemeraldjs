import { err, ok, domainError, type Result } from '../../../../shared/Result';
import { BattleId, type BattleAction, type BattlerRef, type BattleState, type SideConditions } from '../../../battle/BattleTypes';
import { attemptCapture } from '../../../mechanics/Capture';
import { tryEscape } from '../../../mechanics/Escape';
import type { EffortValues } from '../../../pokemon/Stats';
import { addEffortValues, experienceGain, levelForExp } from '../../../mechanics/Experience';
import { calculateStats } from '../../../mechanics/StatCalculator';
import { applyStatStage } from '../../../mechanics/StatStages';
import type { Item } from '../../../items/Item';
import { maxPp, type MoveSlot } from '../../../pokemon/Move';
import { MAX_MOVES, type PokemonData, type PokemonUid } from '../../../pokemon/PokemonInstance';
import type { BattleEngine, BattleSetup, BattleTransition } from '../../BattleEngine';
import type { DamageCalculator } from '../../DamageCalculator';
import type { RandomSource } from '../../RandomSource';
import { BattleAi } from './BattleAi';
import { STRUGGLE_SLOT, type BattleCatalog } from './BattleCatalog';
import { BattleDraft, freshBattler, opponentOf } from './BattleDraft';
import { MoveExecutor } from './MoveExecutor';

const NO_CONDITIONS: SideConditions = {
  reflectTurns: 0, lightScreenTurns: 0, safeguardTurns: 0, mistTurns: 0, tailwindTurns: 0,
  spikesLayers: 0, toxicSpikesLayers: 0, stealthRock: false,
};

/** Prioridad de cada tipo de acción antes de mirar la del movimiento. */
const ACTION_BRACKET: Readonly<Record<BattleAction['kind'], number>> = { run: 3, switch: 2, item: 2, fight: 0 };

const PLAYER: BattlerRef = { side: 'player', slot: 0 };

/** ¿El objeto haría algo sobre ese Pokémon? (Si no, no se gasta, como en el original.) */
const itemHasEffect = (effect: Item['effect'], target: PokemonData): boolean => {
  switch (effect.kind) {
    case 'heal_hp':
      return target.currentHp > 0 && target.currentHp < target.stats.hp;
    case 'cure_status':
      return target.status.kind !== 'none' && (effect.statuses === 'all' || effect.statuses.includes(target.status.kind));
    case 'revive':
      return target.currentHp === 0;
    default:
      return false;
  }
};
const OPPONENT: BattlerRef = { side: 'opponent', slot: 0 };

/** Con Pokérus (aunque ya esté curado) se ganan el doble de EV. */
const doubled = (evs: EffortValues): EffortValues => ({
  hp: evs.hp * 2, attack: evs.attack * 2, defense: evs.defense * 2, speed: evs.speed * 2, spAttack: evs.spAttack * 2, spDefense: evs.spDefense * 2,
});

/**
 * Motor de combate por turnos (individuales). Es una máquina de estados pura:
 * recibe un BattleState y devuelve el siguiente junto con los eventos en orden.
 * Fases: intro → awaiting_actions ⇄ resolving_turn → (awaiting_replacement) → finished.
 */
export class TurnBasedBattleEngine implements BattleEngine {
  private readonly moves: MoveExecutor;
  private readonly ai: BattleAi;

  constructor(
    private readonly catalog: BattleCatalog,
    damage: DamageCalculator,
    private readonly random: RandomSource,
  ) {
    this.moves = new MoveExecutor(catalog, damage, random);
    this.ai = new BattleAi(catalog, damage, random);
  }

  start(setup: BattleSetup): BattleTransition {
    if (setup.format === 'double') throw new Error('Los combates dobles llegarán en una fase posterior');
    const firstAble = (party: readonly PokemonData[]) => party.find((p) => p.currentHp > 0);
    const playerLead = firstAble(setup.playerParty);
    const opponentLead = firstAble(setup.opponentParty);
    if (!playerLead || !opponentLead) throw new Error('Ambos lados necesitan al menos un Pokémon en condiciones');

    const state: BattleState = {
      id: BattleId(`battle-${this.random.nextUint32().toString(16)}`),
      kind: setup.kind,
      format: setup.format,
      phase: 'intro',
      turn: 1,
      sides: {
        player: { id: 'player', party: setup.playerParty, active: [freshBattler(playerLead.uid)], conditions: NO_CONDITIONS, trainer: null },
        opponent: { id: 'opponent', party: setup.opponentParty, active: [freshBattler(opponentLead.uid)], conditions: NO_CONDITIONS, trainer: setup.opponentTrainer },
      },
      weather: setup.initialWeather,
      escapeAttempts: 0,
      canEscape: setup.canEscape ?? true,
      participants: {},
      outcome: null,
    };
    const draft = new BattleDraft(state);
    draft.emit({ type: 'battle.started', battleId: state.id, state });
    draft.message(setup.kind === 'wild' ? 'wild_appeared' : 'trainer_challenge', {
      pokemon: this.moves.nameOf(draft, OPPONENT),
      trainer: setup.opponentTrainer?.name ?? '',
      trainerClass: setup.opponentTrainer?.trainerClass ?? '',
    });
    draft.emit({ type: 'battle.pokemon_sent_out', battleId: state.id, at: OPPONENT, pokemon: opponentLead });
    draft.emit({ type: 'battle.pokemon_sent_out', battleId: state.id, at: PLAYER, pokemon: playerLead });
    draft.recordParticipation();
    if (setup.initialWeather.weather !== 'none') {
      draft.emit({ type: 'battle.weather_changed', battleId: state.id, weather: setup.initialWeather.weather });
    }
    this.awaitActions(draft);
    return { state: draft.toState(), events: draft.events };
  }

  legalActions(state: BattleState, actor: BattlerRef): readonly BattleAction[] {
    const draft = new BattleDraft(state);
    const mon = draft.pokemon(actor);
    if (!mon || mon.currentHp === 0) return [];
    const target = opponentOf(actor.side) === 'player' ? PLAYER : OPPONENT;
    const actions: BattleAction[] = [];
    mon.moves.forEach((m, i) => {
      if (m.pp > 0) actions.push({ kind: 'fight', actor, moveSlot: i, target });
    });
    if (actions.length === 0) actions.push({ kind: 'fight', actor, moveSlot: STRUGGLE_SLOT, target });
    draft.parties[actor.side].forEach((p, i) => {
      if (p.currentHp > 0 && p.uid !== mon.uid) actions.push({ kind: 'switch', actor, partyIndex: i });
    });
    if (state.kind === 'wild' && state.canEscape && actor.side === 'player') actions.push({ kind: 'run', actor });
    return actions;
  }

  submitActions(state: BattleState, actions: readonly BattleAction[]): Result<BattleTransition> {
    if (state.phase !== 'awaiting_actions') return err(domainError('battle.wrong_phase', `Fase actual: ${state.phase}`));
    const playerAction = actions.find((a) => a.actor.side === 'player');
    if (!playerAction) return err(domainError('battle.missing_action', 'Falta la acción del jugador'));
    const validation = this.validate(state, playerAction);
    if (!validation.ok) return validation;

    const draft = new BattleDraft({ ...state, phase: 'resolving_turn' });
    const opponentAction = this.ai.chooseAction(draft, OPPONENT, this.legalActions(state, OPPONENT));
    const ordered = this.order(draft, [playerAction, opponentAction]);

    for (const action of ordered) {
      if (draft.phase === 'finished') break;
      const actor = draft.pokemon(action.actor);
      if (!actor || actor.currentHp === 0) continue;
      this.perform(draft, action);
      this.checkFaints(draft);
    }
    if (draft.phase !== 'finished') {
      this.endOfTurn(draft);
      this.checkFaints(draft);
    }
    if (draft.phase !== 'finished') this.advance(draft);
    return ok({ state: draft.toState(), events: draft.events });
  }

  submitReplacement(state: BattleState, partyIndex: number): Result<BattleTransition> {
    if (state.phase !== 'awaiting_replacement') return err(domainError('battle.wrong_phase', `Fase actual: ${state.phase}`));
    const replacement = state.sides.player.party[partyIndex];
    if (!replacement || replacement.currentHp === 0) return err(domainError('battle.invalid_replacement', 'Ese Pokémon no puede combatir'));
    const draft = new BattleDraft(state);
    this.sendOut(draft, PLAYER, replacement.uid);
    this.awaitActions(draft);
    return ok({ state: draft.toState(), events: draft.events });
  }

  // ----------------------------------------------------------------------- turno

  private validate(state: BattleState, action: BattleAction): Result<void> {
    const legal = this.legalActions(state, action.actor);
    const allowed = legal.some((l) => {
      if (l.kind !== action.kind) return false;
      if (l.kind === 'fight' && action.kind === 'fight') return l.moveSlot === action.moveSlot;
      if (l.kind === 'switch' && action.kind === 'switch') return l.partyIndex === action.partyIndex;
      return true;
    });
    if (action.kind === 'item') {
      const item = this.catalog.items.get(action.itemId);
      if (!item || (item.usage !== 'battle' && item.usage !== 'both')) return err(domainError('battle.item_not_usable', `No se puede usar ${action.itemId} en combate`));
      if (item.effect.kind === 'poke_ball' && state.kind !== 'wild') return err(domainError('battle.cannot_catch_trainer', 'No se pueden capturar Pokémon de otros entrenadores'));
      if (item.effect.kind !== 'poke_ball') {
        const activeUid = state.sides.player.active[0]?.pokemonUid;
        const target = action.targetPartyIndex !== null
          ? state.sides.player.party[action.targetPartyIndex]
          : state.sides.player.party.find((p) => p.uid === activeUid);
        if (!target || !itemHasEffect(item.effect, target)) return err(domainError('battle.item_no_effect', 'No tendría ningún efecto.'));
      }
      return ok(undefined);
    }
    return allowed ? ok(undefined) : err(domainError('battle.illegal_action', `Acción no permitida: ${action.kind}`));
  }

  /** Orden del turno: huir → cambios/objetos → movimientos por prioridad y Velocidad (empates al azar). */
  private order(draft: BattleDraft, actions: BattleAction[]): BattleAction[] {
    const keyed = actions.map((action) => {
      let priority = 0;
      if (action.kind === 'fight') {
        const slot = draft.pokemon(action.actor)?.moves[action.moveSlot];
        priority = slot ? (this.catalog.moves.get(slot.moveId)?.priority ?? 0) : 0;
      }
      return { action, bracket: ACTION_BRACKET[action.kind], priority, speed: this.effectiveSpeed(draft, action.actor), tie: this.random.nextInt(65536) };
    });
    keyed.sort((a, b) => b.bracket - a.bracket || b.priority - a.priority || b.speed - a.speed || a.tie - b.tie);
    return keyed.map((k) => k.action);
  }

  effectiveSpeed(draft: BattleDraft, ref: BattlerRef): number {
    const mon = draft.pokemon(ref);
    const b = draft.battler(ref);
    if (!mon || !b) return 0;
    let speed = applyStatStage(mon.stats.speed, b.stages.speed);
    if (mon.status.kind === 'paralysis' && mon.abilityId !== 'quick_feet') speed = Math.floor(speed / 2);
    return speed;
  }

  private perform(draft: BattleDraft, action: BattleAction): void {
    switch (action.kind) {
      case 'fight':
        this.moves.execute(draft, action.actor, action.moveSlot, action.target);
        return;
      case 'switch': {
        const next = draft.parties[action.actor.side][action.partyIndex];
        if (next) this.sendOut(draft, action.actor, next.uid);
        return;
      }
      case 'run': {
        const escaped = tryEscape(
          this.effectiveSpeed(draft, PLAYER), this.effectiveSpeed(draft, OPPONENT), draft.escapeAttempts, this.random,
          { isGhost: this.moves.typesOf(draft.pokemon(PLAYER)!).includes('ghost'), hasRunAway: draft.pokemon(PLAYER)?.abilityId === 'run_away' },
        );
        draft.escapeAttempts++;
        draft.emit({ type: 'battle.escape_attempted', battleId: draft.id, success: escaped });
        if (escaped) {
          draft.message('got_away_safely');
          this.finish(draft, { kind: 'fled' });
        } else draft.message('cant_escape');
        return;
      }
      case 'item':
        this.useItem(draft, action);
        return;
    }
  }

  private useItem(draft: BattleDraft, action: Extract<BattleAction, { kind: 'item' }>): void {
    const item = this.catalog.items.get(action.itemId);
    if (!item) return;
    const effect = item.effect;
    if (effect.kind === 'poke_ball') {
      const wild = draft.pokemon(OPPONENT);
      const species = wild ? this.catalog.species.get(wild.speciesId) : undefined;
      if (!wild || !species) return;
      const result = attemptCapture(
        { maxHp: wild.stats.hp, currentHp: wild.currentHp, level: wild.level, catchRate: species.catchRate, status: wild.status, ballMultiplier: effect.catchMultiplier, guaranteed: effect.catchMultiplier >= 255 },
        this.random,
      );
      draft.emit({ type: 'battle.capture_attempted', battleId: draft.id, ballId: item.id, shakes: Math.min(3, result.shakes), success: result.success });
      if (result.success) {
        draft.updatePokemon('opponent', wild.uid, { caughtBall: item.id });
        draft.message('gotcha', { pokemon: species.name });
        this.awardExperience(draft, wild); // generación 6+: también da experiencia al capturar
        this.finish(draft, { kind: 'caught', pokemonUid: wild.uid });
      } else draft.message(result.shakes === 0 ? 'broke_free' : 'almost_had_it');
      return;
    }
    const index = action.targetPartyIndex ?? draft.partyIndex('player', draft.battler(PLAYER)!.pokemonUid);
    const target = draft.parties.player[index];
    if (!target) return;
    const activeRef = draft.battler(PLAYER)?.pokemonUid === target.uid ? PLAYER : null;
    switch (effect.kind) {
      case 'heal_hp': {
        if (target.currentHp === 0) return;
        const amount = effect.amount === 'full' ? target.stats.hp : effect.amount;
        if (activeRef) this.moves.heal(draft, activeRef, amount);
        else draft.updatePokemon('player', target.uid, { currentHp: Math.min(target.stats.hp, target.currentHp + amount) });
        break;
      }
      case 'cure_status':
        if (target.status.kind === 'none') return;
        if (effect.statuses === 'all' || effect.statuses.includes(target.status.kind)) {
          draft.updatePokemon('player', target.uid, { status: { kind: 'none' } });
          if (activeRef) draft.emit({ type: 'battle.status_cured', battleId: draft.id, target: activeRef, status: target.status.kind });
        }
        break;
      case 'revive':
        if (target.currentHp > 0) return;
        draft.updatePokemon('player', target.uid, { currentHp: Math.max(1, Math.floor(target.stats.hp * effect.hpFraction)) });
        break;
      default:
        draft.message('item_no_effect', { item: item.name });
        return;
    }
    draft.emit({ type: 'item.used', itemId: item.id, targetUid: target.uid, context: 'battle' });
  }

  // ----------------------------------------------------------- fin de turno

  private endOfTurn(draft: BattleDraft): void {
    const weather = draft.weather.weather;
    for (const ref of draft.activeRefs()) {
      const mon = draft.pokemon(ref);
      if (!mon || mon.currentHp === 0) continue;
      const types = this.moves.typesOf(mon);
      const max = mon.stats.hp;
      // Clima
      if (weather === 'sandstorm' && !types.some((t) => t === 'rock' || t === 'ground' || t === 'steel')) {
        this.moves.dealDamage(draft, ref, Math.max(1, Math.floor(max / 16)), 1, false);
        draft.message('buffeted_by_sandstorm', { pokemon: this.moves.nameOf(draft, ref) });
      } else if (weather === 'hail' && !types.includes('ice')) {
        this.moves.dealDamage(draft, ref, Math.max(1, Math.floor(max / 16)), 1, false);
        draft.message('pelted_by_hail', { pokemon: this.moves.nameOf(draft, ref) });
      }
      // Estados (quemadura 1/16 desde la 7.ª generación, veneno 1/8, tóxico n/16)
      const current = draft.pokemon(ref);
      if (!current || current.currentHp === 0) continue;
      const status = current.status;
      if (status.kind === 'burn' || status.kind === 'frostbite') {
        this.moves.dealDamage(draft, ref, Math.max(1, Math.floor(max / 16)), 1, false);
        draft.message(status.kind === 'burn' ? 'hurt_by_burn' : 'hurt_by_frostbite', { pokemon: this.moves.nameOf(draft, ref) });
      } else if (status.kind === 'poison' && current.abilityId !== 'poison_heal') {
        this.moves.dealDamage(draft, ref, Math.max(1, Math.floor(max / 8)), 1, false);
        draft.message('hurt_by_poison', { pokemon: this.moves.nameOf(draft, ref) });
      } else if (status.kind === 'toxic') {
        const counter = Math.min(15, status.counter + 1);
        draft.updatePokemon(ref.side, current.uid, { status: { kind: 'toxic', counter } });
        this.moves.dealDamage(draft, ref, Math.max(1, Math.floor((max * counter) / 16)), 1, false);
        draft.message('hurt_by_poison', { pokemon: this.moves.nameOf(draft, ref) });
      }
    }
    // Duración del clima
    if (draft.weather.turnsLeft !== null) {
      const left = draft.weather.turnsLeft - 1;
      if (left <= 0) {
        draft.weather = { weather: 'none', turnsLeft: null };
        draft.emit({ type: 'battle.weather_changed', battleId: draft.id, weather: 'none' });
      } else draft.weather = { ...draft.weather, turnsLeft: left };
    }
    // Volátiles que duran un turno
    for (const ref of draft.activeRefs()) {
      const b = draft.battler(ref);
      if (!b) continue;
      draft.updateBattler(ref, {
        volatiles: b.volatiles.filter((v) => v !== 'flinch' && v !== 'protect'),
        turnsOnField: b.turnsOnField + 1,
      });
    }
    draft.emit({ type: 'battle.turn_ended', battleId: draft.id, turn: draft.turn });
  }

  /** Procesa debilitados: experiencia, fin de combate o cambios forzosos. */
  private checkFaints(draft: BattleDraft): void {
    for (const ref of draft.activeRefs()) {
      const mon = draft.pokemon(ref);
      const battler = draft.battler(ref);
      if (!mon || !battler || mon.currentHp > 0) continue;
      draft.emit({ type: 'battle.pokemon_fainted', battleId: draft.id, at: ref, pokemonUid: mon.uid });
      draft.message('fainted', { pokemon: this.moves.nameOf(draft, ref) });
      draft.active[ref.side][ref.slot] = null;
      if (ref.side === 'opponent') this.awardExperience(draft, mon);
    }
    if (draft.ableCount('player') === 0) return this.finish(draft, { kind: 'lose' });
    if (draft.ableCount('opponent') === 0) return this.finish(draft, { kind: 'win' });
  }

  private advance(draft: BattleDraft): void {
    // El rival entrenador saca al siguiente en cuanto se debilita el suyo.
    if (!draft.battler(OPPONENT)) {
      const next = draft.parties.opponent.find((p) => p.currentHp > 0);
      if (next) {
        draft.message('trainer_sent_out', { trainer: draft.side('opponent').trainer?.name ?? '', pokemon: next.nickname ?? this.catalog.species.get(next.speciesId)?.name ?? next.speciesId });
        this.sendOut(draft, OPPONENT, next.uid);
      }
    }
    if (!draft.battler(PLAYER)) {
      draft.phase = 'awaiting_replacement';
      draft.turn++;
      draft.emit({ type: 'battle.awaiting_replacement', battleId: draft.id, side: 'player' });
      return;
    }
    draft.turn++;
    this.awaitActions(draft);
  }

  private awaitActions(draft: BattleDraft): void {
    draft.phase = 'awaiting_actions';
    draft.acted.clear();
    draft.emit({ type: 'battle.awaiting_action', battleId: draft.id, actor: PLAYER, turn: draft.turn });
  }

  private sendOut(draft: BattleDraft, ref: BattlerRef, uid: PokemonUid): void {
    const previous = draft.battler(ref);
    if (previous && previous.pokemonUid !== uid) {
      draft.emit({ type: 'battle.pokemon_withdrawn', battleId: draft.id, at: ref, pokemonUid: previous.pokemonUid });
      // Tóxico vuelve a contar desde 1 al cambiar.
      const prevMon = draft.pokemonByUid(ref.side, previous.pokemonUid);
      if (prevMon?.status.kind === 'toxic') draft.updatePokemon(ref.side, prevMon.uid, { status: { kind: 'toxic', counter: 0 } });
    }
    draft.active[ref.side][ref.slot] = freshBattler(uid);
    const mon = draft.pokemonByUid(ref.side, uid);
    if (mon) draft.emit({ type: 'battle.pokemon_sent_out', battleId: draft.id, at: ref, pokemon: mon });
    draft.recordParticipation();
  }

  private finish(draft: BattleDraft, outcome: NonNullable<BattleState['outcome']>): void {
    draft.phase = 'finished';
    draft.outcome = outcome;
    draft.emit({ type: 'battle.ended', battleId: draft.id, outcome });
  }

  // ------------------------------------------------------------ experiencia

  private awardExperience(draft: BattleDraft, defeated: PokemonData): void {
    const species = this.catalog.species.get(defeated.speciesId);
    if (!species) return;
    const receivers = (draft.participants[defeated.uid] ?? []).filter((uid) => (draft.pokemonByUid('player', uid)?.currentHp ?? 0) > 0);
    for (const uid of receivers) {
      const mon = draft.pokemonByUid('player', uid);
      if (!mon || mon.level >= 100) continue;
      // Contra entrenadores la experiencia se multiplica por 1,5.
      const amount = experienceGain({ baseExpYield: species.baseExpYield, defeatedLevel: defeated.level, receiverLevel: mon.level, boosts: draft.kind === 'trainer' ? 1 : 0 });
      const expAfter = mon.experience + amount;
      draft.updatePokemon('player', uid, { experience: expAfter, evs: addEffortValues(mon.evs, mon.pokerus ? doubled(species.evYield) : species.evYield) });
      draft.emit({ type: 'battle.exp_gained', battleId: draft.id, pokemonUid: uid, amount, expBefore: mon.experience, expAfter });
      this.levelUp(draft, uid);
    }
  }

  private levelUp(draft: BattleDraft, uid: PokemonUid): void {
    const mon = draft.pokemonByUid('player', uid);
    const species = mon ? this.catalog.species.get(mon.speciesId) : undefined;
    if (!mon || !species) return;
    const newLevel = levelForExp(species.growthRate, mon.experience);
    if (newLevel <= mon.level) return;

    const stats = calculateStats(species.baseStats, mon.ivs, mon.evs, newLevel, mon.nature, species.id === 'shedinja');
    const hpGain = stats.hp - mon.stats.hp;
    let moves: MoveSlot[] = [...mon.moves];
    for (let level = mon.level + 1; level <= newLevel; level++) {
      draft.emit({ type: 'battle.level_up', battleId: draft.id, pokemonUid: uid, newLevel: level });
      for (const learn of species.levelUpMoves.filter((m) => m.level === level)) {
        if (moves.some((m) => m.moveId === learn.moveId)) continue;
        const move = this.catalog.moves.get(learn.moveId);
        if (moves.length < MAX_MOVES && move) {
          moves = [...moves, { moveId: learn.moveId, pp: maxPp(move, 0), ppUps: 0 }];
          draft.message('learned_move', { pokemon: mon.nickname ?? species.name, move: move.name });
        } else {
          draft.emit({ type: 'battle.move_learn_prompt', battleId: draft.id, pokemonUid: uid, moveId: learn.moveId });
        }
      }
    }
    draft.updatePokemon('player', uid, {
      level: newLevel,
      stats,
      currentHp: mon.currentHp === 0 ? 0 : Math.min(stats.hp, mon.currentHp + hpGain),
      moves,
    });
  }
}

