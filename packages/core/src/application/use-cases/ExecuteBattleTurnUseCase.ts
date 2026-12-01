import type { RandomSource } from '../../domain/services/RandomSource';
import { pokerusAfterBattle } from '../../domain/pokemon/Pokerus';
import { adjustFriendship } from '../../domain/pokemon/Friendship';
import type { EvolutionService } from '../pokemon/EvolutionService';
import { markCaught, markSeen, opponentsSentOut } from '../../domain/pokedex/Pokedex';
import { ok, err, domainError, type Result } from '../../shared/Result';
import type { BattleAction, BattleOutcome, BattleState } from '../../domain/battle/BattleTypes';
import type { DomainEvent } from '../../domain/events/DomainEvent';
import type { ItemId } from '../../domain/items/Item';
import type { BattleEngine, BattleTransition } from '../../domain/services/BattleEngine';
import { PokemonInstance, type PokemonData, type PokemonUid } from '../../domain/pokemon/PokemonInstance';
import * as Storage from '../../domain/storage/PokemonStorage';
import { EMPTY_GAME_CONFIG, storageName } from '../../domain/config/GameConfig';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';

export type BattleTurnInput =
  | { readonly kind: 'actions'; readonly actions: readonly BattleAction[] }
  | { readonly kind: 'replacement'; readonly partyIndex: number };


/** Tope de dinero (MAX_MONEY). */
const MAX_MONEY = 999_999;

export class ExecuteBattleTurnUseCase {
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

  async execute(input: BattleTurnInput): Promise<Result<BattleState>> {
    if (this.session.mode !== 'battle') {
      return err(domainError('battle.not_active', 'No hay combate en curso'));
    }
    const state = this.session.requireBattle();
    const itemAction = input.kind === 'actions' ? input.actions.find((a) => a.kind === 'item' && a.actor.side === 'player') : undefined;
    if (itemAction?.kind === 'item' && this.session.requirePlayer().inventory.quantityOf(itemAction.itemId) === 0) {
      return err(domainError('battle.item_missing', `No te quedan ${itemAction.itemId}`));
    }
    const result: Result<BattleTransition> = input.kind === 'actions'
      ? this.engine.submitActions(state, input.actions)
      : this.engine.submitReplacement(state, input.partyIndex);
    if (!result.ok) return result;

    const { state: next } = result.value;
    // Al terminar: texto de derrota del entrenador, dinero ganado o perdido.
    const events = next.phase === 'finished' ? [...result.value.events, ...this.endingEvents(next)] : result.value.events;
    this.session.battle = next;
    // Los eventos se publican antes de esperar al renderer para que la UI externa se sincronice.
    const sentOut = opponentsSentOut(events);
    if (sentOut.length > 0) this.session.player = markSeen(this.session.requirePlayer(), sentOut);
    this.events.publishAll(events);
    // Al ganar suena la música de victoria mientras se reparte la experiencia.
    if (next.phase === 'finished') {
      const audio = (await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG)).audio;
      // Música de victoria: la del entrenador (líderes y Liga tienen la suya) o la general.
      if (next.outcome?.kind === 'win') this.audio.playMusic(next.kind === 'trainer' ? (next.sides.opponent.trainer?.victoryMusic ?? audio.trainerVictory) : audio.wildVictory);
      else if (next.outcome?.kind === 'caught') this.audio.playMusic(audio.caught);
    }
    await this.renderer.playSequence(events);
    if (itemAction?.kind === 'item') await this.consumeItem(itemAction.itemId);
    await this.renderer.updateBattle(next, { inventory: this.session.requirePlayer().data.inventory });

    if (next.phase === 'finished') await this.finish(next);
    return ok(next);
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
    if (state.outcome?.kind === 'win' && state.kind === 'trainer' && trainer) {
      const last = trainer.party[trainer.party.length - 1];
      const reward = 4 * (last?.level ?? 1) * trainer.baseReward;
      this.session.player = player.with({ money: Math.min(MAX_MONEY, player.data.money + reward) });
      const out: DomainEvent[] = [];
      if (trainer.defeatText) out.push(message('trainer_defeat_text', { trainer: trainer.name, text: trainer.defeatText }));
      out.push(message('money_won', { player: player.data.name, amount: reward, trainer: trainer.name }));
      return out;
    }
    if (state.outcome?.kind === 'lose') {
      const lost = Math.floor(player.data.money / 2);
      this.session.player = player.with({ money: player.data.money - lost });
      return [message('whited_out', { player: player.data.name, amount: lost, trainer: trainer?.name ?? '' })];
    }
    return [];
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

  /** Vuelca el equipo resultante (PS, PP, EXP, capturas) al estado del jugador. */
  private async finish(state: BattleState): Promise<void> {
    const player = this.session.requirePlayer();
    const outcome = state.outcome;
    // Amistad: +por cada nivel subido, -1 si se debilitó (AdjustFriendship en el combate).
    const before = new Map(player.data.party.map((p) => [p.uid as string, p]));
    const mapSection = this.session.currentMap?.data.regionMapSection ?? null;
    const leveled: PokemonUid[] = [];
    const withFriendship = state.sides.player.party.map((p) => {
      const old = before.get(p.uid);
      let mon: PokemonData = p;
      if (old && p.level > old.level) {
        leveled.push(p.uid);
        for (let l = old.level; l < p.level; l++) mon = adjustFriendship(mon, 'grow_level', { mapSection });
      }
      if (old && old.currentHp > 0 && p.currentHp === 0) mon = adjustFriendship(mon, 'faint_small', { mapSection });
      return mon;
    });
    // Pokérus: contagio y propagación al volver del combate.
    const config = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    const infected = pokerusAfterBattle(withFriendship, config.pokerus, this.random);
    // Derrota: (simplificado) el equipo se recupera por completo, como al volver a casa.
    let party = infected.map((p) => {
      const mon = PokemonInstance.create(p);
      return outcome?.kind === 'lose'
        ? mon.with({ currentHp: p.stats.hp, status: { kind: 'none' }, moves: p.moves.map((m) => ({ ...m })) })
        : mon;
    });
    let sentToPc: { name: string; box: string } | null = null;
    let caughtToBox: PokemonData | null = null;
    if (outcome?.kind === 'caught') {
      const found = state.sides.opponent.party.find((p) => p.uid === outcome.pokemonUid);
      // Nota del entrenador: nivel y zona donde se capturó.
      const caught = found ? { ...found, met: { level: found.level, mapSection: this.session.currentMap?.data.regionMapSection ?? null } } : undefined;
      if (caught && party.length < 6) party = [...party, PokemonInstance.create(caught)];
      else if (caught) caughtToBox = caught;
    }
    const updated = player.withParty(party);
    if (updated.ok) {
      let next = updated.value;
      // Pokédex: la especie capturada queda registrada.
      const caughtMon = outcome?.kind === 'caught' ? state.sides.opponent.party.find((p) => p.uid === outcome.pokemonUid) : undefined;
      if (caughtMon) next = markCaught(next, caughtMon.speciesId).incrementStat('pokemon_captures');
      // Con el equipo lleno, la captura va a la caja actual del PC (SendMonToPC).
      if (caughtToBox) {
        const stored = Storage.storeMon(next, caughtToBox);
        if (stored.ok) {
          next = stored.value.player;
          const species = await this.data.getSpecies(caughtToBox.speciesId).catch(() => null);
          sentToPc = { name: caughtToBox.nickname ?? species?.name.toUpperCase() ?? String(caughtToBox.speciesId), box: Storage.boxName(next, stored.value.box) };
        }
      }
      this.session.player = next;
      this.events.publish({ type: 'party.changed', party: next.data.party });
    }
    this.session.battle = null;
    this.session.mode = 'overworld';
    await this.renderer.setMode('overworld');
    await this.renderer.showMap(this.session.effectiveMap(), this.session.requirePlayer());
    this.events.publish({ type: 'player.updated', player: this.session.requirePlayer().toJSON() });
    if (sentToPc) {
      const player = this.session.requirePlayer();
      const pc = storageName(await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG), (f) => player.hasFlag(f));
      await this.renderer.showMessage([`${sentToPc.name} se ha enviado al ${pc}.\nEstá en la ${sentToPc.box}.`], { ask: 'none' });
      await this.renderer.closeMessage();
    }
    // Evoluciones de los que subieron de nivel (no tras perder: se vuelve a casa).
    if (this.evolution && outcome?.kind !== 'lose' && leveled.length > 0) await this.evolution.afterLevelUp(leveled);
    await this.onReturnToOverworld(outcome ?? null);
  }
}
