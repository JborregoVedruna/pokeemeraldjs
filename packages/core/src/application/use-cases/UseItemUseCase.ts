import { ok, err, domainError, type Result } from '../../shared/Result';
import type { ItemId, Pocket } from '../../domain/items/Item';
import { MoveId, maxPp } from '../../domain/pokemon/Move';
import { adjustFriendship } from '../../domain/pokemon/Friendship';
import { calculateStats } from '../../domain/mechanics/StatCalculator';
import type { EvolutionService } from '../pokemon/EvolutionService';
import { canLearnByMachine, teachMove } from '../../domain/pokemon/TeachMove';
import { EMPTY_GAME_CONFIG } from '../../domain/config/GameConfig';
import type { PokemonUid } from '../../domain/pokemon/PokemonInstance';
import { PokemonInstance } from '../../domain/pokemon/PokemonInstance';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';

export interface UseItemInput {
  readonly itemId: ItemId;
  readonly targetUid: PokemonUid | null;
  /** MT/MO con 4 movimientos: cuál se olvida. */
  readonly forgetMoveIndex?: number | null;
  /** Más PP / PP Máximos: a qué movimiento. */
  readonly moveIndex?: number | null;
}

/**
 * Uso de objetos fuera de combate. En combate el objeto se convierte
 * en una BattleAction de tipo 'item' que resuelve el BattleEngine.
 */
export class UseItemUseCase {
  constructor(
    private readonly session: GameSession,
    private readonly data: IDataRepositoryPort,
    private readonly events: IEventPublisherPort,
    private readonly evolution: EvolutionService | null = null,
  ) {}

  async execute(input: UseItemInput): Promise<Result<void>> {
    if (this.session.mode === 'battle') {
      return err(domainError('item.use_battle_action', 'En combate usa una acción de tipo item'));
    }
    const player = this.session.requirePlayer();
    const item = await this.data.getItem(input.itemId);
    if (item.usage === 'battle' || item.usage === 'none') {
      return err(domainError('item.not_usable_here', `${item.name} no se puede usar ahora`));
    }
    // Repelente: no necesita objetivo.
    if (item.effect.kind === 'repel') {
      if (player.data.repelStepsLeft > 0) return err(domainError('item.repel_active', 'El efecto del Repelente anterior aún dura.'));
      const removedRepel = player.inventory.remove(item.pocket, item.id);
      if (!removedRepel.ok) return removedRepel;
      this.session.player = player.withInventory(removedRepel.value).with({ repelStepsLeft: item.effect.steps });
      this.events.publishAll([
        { type: 'item.used', itemId: item.id, targetUid: null, context: 'field' },
        { type: 'inventory.changed', itemId: item.id, quantity: removedRepel.value.quantityOf(item.id), inventory: removedRepel.value.toJSON() },
      ]);
      return ok(undefined);
    }

    const party = player.party;
    const index = party.findIndex((p) => p.uid === input.targetUid);
    const target = party[index];

    // MT/MO: enseñar el movimiento (las MO y las MT reutilizables no se gastan).
    if (item.effect.kind === 'teach_move') {
      if (!target) return err(domainError('item.no_target', 'Elige un POKéMON'));
      const [species, move, config] = await Promise.all([
        this.data.getSpecies(target.data.speciesId),
        this.data.getMove(MoveId(item.effect.moveId)),
        this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG),
      ]);
      if (!canLearnByMachine(species, move.id)) return err(domainError('teach.incompatible', `${species.name} no puede aprender ${move.name}.`));
      const taught = teachMove(target, move, input.forgetMoveIndex ?? null, config.unforgettableMoves);
      if (!taught.ok) return taught;
      let inventory = player.inventory;
      if (!item.reusable) {
        const removedTm = inventory.remove(item.pocket, item.id);
        if (!removedTm.ok) return removedTm;
        inventory = removedTm.value;
      }
      const learned = PokemonInstance.create(adjustFriendship(taught.value.data, 'learn_tmhm', { mapSection: this.session.currentMap?.data.regionMapSection ?? null }));
      const nextParty = party.map((p, i) => (i === index ? learned : p));
      const withParty = player.withParty(nextParty);
      if (!withParty.ok) return withParty;
      this.session.player = withParty.value.withInventory(inventory);
      this.events.publishAll([
        { type: 'item.used', itemId: item.id, targetUid: input.targetUid, context: 'field' },
        { type: 'inventory.changed', itemId: item.id, quantity: inventory.quantityOf(item.id), inventory: inventory.toJSON() },
        { type: 'party.changed', party: this.session.player.data.party },
      ]);
      return ok(undefined);
    }

    let updated: PokemonInstance | null = null;
    const effect = item.effect;
    const mapSection = this.session.currentMap?.data.regionMapSection ?? null;
    // Piedras y Caramelo Raro: su escena (evolución, subir de nivel) la lleva EvolutionService.
    if ((effect.kind === 'evolution' || effect.kind === 'level_up') && target) {
      if (!this.evolution) return err(domainError('item.not_implemented', 'Sin escena de evolución'));
      const used = effect.kind === 'evolution' ? await this.evolution.withItem(target.uid, item.id) : await this.evolution.rareCandy(target.uid);
      if (!used) return err(domainError('item.no_effect', 'No tendría ningún efecto'));
      return this.consume(item.pocket, item.id, input.targetUid);
    }
    switch (effect.kind) {
      case 'ev_boost': {
        if (!target) break;
        const evs = target.data.evs;
        const total = Object.values(evs).reduce((a, b) => a + b, 0);
        if (evs[effect.stat] >= effect.limit || total >= 510) break;
        const gain = Math.min(effect.amount, effect.limit - evs[effect.stat], 510 - total);
        const species = await this.data.getSpecies(target.data.speciesId);
        const nextEvs = { ...evs, [effect.stat]: evs[effect.stat] + gain };
        const stats = calculateStats(species.baseStats, target.data.ivs, nextEvs, target.data.level, target.data.nature, species.id === 'shedinja');
        const data = adjustFriendship({ ...target.data, evs: nextEvs, stats, currentHp: Math.min(stats.hp, target.data.currentHp + (stats.hp - target.data.stats.hp)) }, 'vitamin', { mapSection });
        updated = PokemonInstance.create(data);
        break;
      }
      case 'pp_up': {
        const slot = target?.data.moves[input.moveIndex ?? -1];
        if (!target || !slot) return err(domainError('item.choose_move', 'Elige un movimiento'));
        if (slot.ppUps >= 3) break;
        const move = await this.data.getMove(slot.moveId);
        const ppUps = effect.max ? 3 : slot.ppUps + 1;
        const gained = maxPp(move, ppUps) - maxPp(move, slot.ppUps);
        updated = target.with({ moves: target.data.moves.map((m, i) => (i === input.moveIndex ? { ...m, ppUps, pp: m.pp + gained } : m)) });
        break;
      }
      case 'heal_hp':
        if (!target || target.isFainted || target.currentHp === target.maxHp) break;
        updated = target.restoreHp(effect.amount === 'full' ? target.maxHp : effect.amount);
        break;
      case 'cure_status': {
        const kind = target?.data.status.kind;
        if (!target || kind === undefined || kind === 'none') break;
        if (effect.statuses === 'all' || effect.statuses.includes(kind)) updated = target.cureStatus();
        break;
      }
      case 'revive':
        if (!target || !target.isFainted) break;
        updated = target.restoreHp(Math.max(1, Math.floor(target.maxHp * effect.hpFraction)));
        break;
      default:
        return err(domainError('item.not_implemented', `Efecto ${effect.kind} pendiente de implementar`));
    }
    if (!updated) return err(domainError('item.no_effect', 'No tendría ningún efecto'));

    const nextParty = party.map((p, i) => (i === index && updated ? updated : p));
    const withParty = player.withParty(nextParty);
    if (!withParty.ok) return withParty;
    this.session.player = withParty.value;
    return this.consume(item.pocket, item.id, input.targetUid);
  }

  /** Gasta una unidad del objeto y anuncia los cambios. */
  private consume(pocket: Pocket, itemId: ItemId, targetUid: PokemonUid | null): Result<void> {
    const player = this.session.requirePlayer();
    const removed = player.inventory.remove(pocket, itemId);
    if (!removed.ok) return removed;
    this.session.player = player.withInventory(removed.value);
    this.events.publishAll([
      { type: 'item.used', itemId, targetUid, context: 'field' },
      { type: 'inventory.changed', itemId, quantity: removed.value.quantityOf(itemId), inventory: removed.value.toJSON() },
      { type: 'party.changed', party: this.session.player.data.party },
    ]);
    return ok(undefined);
  }
}
