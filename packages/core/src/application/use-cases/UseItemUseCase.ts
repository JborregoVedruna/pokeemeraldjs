import { friendshipContext } from '../pokemon/friendshipContext';
import { evsPerStat, MAX_EV_PER_STAT } from '../../domain/pokemon/Stats';
import { fieldGen } from '../../domain/config/FieldRules';
import { monStats } from '../../domain/pokemon/MonStats';
import { feature } from '../../domain/config/Features';
import { evCap } from '../../domain/mechanics/Caps';
import { forgetRules } from '../pokemon/MoveLearnFlow';
import { otherAbility } from '../../domain/pokemon/AbilityItems';
import { ok, err, domainError, type Result } from '../../shared/Result';
import type { Item, ItemId, Pocket } from '../../domain/items/Item';
import { MoveId, maxPp } from '../../domain/pokemon/Move';
import { itemFriendship, adjustFriendship } from '../../domain/pokemon/Friendship';
import { tryFormChange } from '../../domain/pokemon/FormChanges';
import { fuse, fusionRole, unfuse } from '../../domain/pokemon/Fusion';
import type { SpeciesId } from '../../domain/pokemon/Species';
import { timeOfDay } from '../../domain/world/TimeOfDay';
import type { IClockPort } from '../ports/driven/IClockPort';
import type { EvolutionService } from '../pokemon/EvolutionService';
import { canLearnByMachine, teachMove } from '../../domain/pokemon/TeachMove';
import { EMPTY_GAME_CONFIG } from '../../domain/config/GameConfig';
import { MAX_PARTY_SIZE, statNature, type PokemonData, type PokemonUid } from '../../domain/pokemon/PokemonInstance';
import { PokemonInstance } from '../../domain/pokemon/PokemonInstance';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';

const MAX_DYNAMAX_LEVEL = 10;

export interface UseItemInput {
  readonly itemId: ItemId;
  readonly targetUid: PokemonUid | null;
  /** MT/MO con 4 movimientos: cuál se olvida. */
  readonly forgetMoveIndex?: number | null;
  /** Más PP / PP Máximos: a qué movimiento. */
  readonly moveIndex?: number | null;
  /** Fusiones: el segundo Pokémon. */
  readonly secondUid?: PokemonUid | null;
  /** Objetos que preguntan la forma: la opción. */
  readonly choice?: number | null;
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
    private readonly clock: IClockPort | null = null,
  ) {}

  /** Usa un objeto fuera de combate. Falla si ahí no se puede o no tendría efecto. */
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
    // Repelentes y cebos: comparten contador; solo se mira si queda del mismo tipo.
    if (item.effect.kind === 'repel' || item.effect.kind === 'lure') {
      if (player.data.repelStepsLeft > 0 && (player.data.lastSpray ?? 'repel') === item.effect.kind)
        return err(domainError(item.effect.kind === 'lure' ? 'item.lure_active' : 'item.repel_active', 'El efecto del anterior aún dura.'));
      const removedRepel = player.inventory.remove(item.pocket, item.id);
      if (!removedRepel.ok) return removedRepel;
      const remembers = !!feature(await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG), 'items.lastSprayVariable');
      this.session.player = player.withInventory(removedRepel.value).with({ repelStepsLeft: item.effect.steps, lastSpray: item.effect.kind, ...(remembers ? { lastSprayItem: String(item.id) } : {}) });
      this.events.publishAll([
        { type: 'item.used', itemId: item.id, targetUid: null, context: 'field' },
        { type: 'inventory.changed', itemId: item.id, quantity: removedRepel.value.quantityOf(item.id), inventory: removedRepel.value.toJSON() },
      ]);
      return ok(undefined);
    }

    // Flautas Blanca y Negra (ItemUseOutOfBattle_BlackWhiteFlute): una apaga a la otra; no se gastan.
    if (item.effect.kind === 'encounter_flute') {
      const flags = (await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG)).field.fluteFlags;
      if (!flags) return err(domainError('item.not_implemented', 'Sin flautas en este juego'));
      const up = item.effect.rate === 'up';
      this.session.player = player.setFlag(up ? flags.up : flags.down).clearFlag(up ? flags.down : flags.up);
      this.events.publish({ type: 'item.used', itemId: item.id, targetUid: null, context: 'field' });
      return ok(undefined);
    }
    // Poké Flauta: despierta al equipo; no se gasta. El mensaje lo pone quien la usa (mirando si alguien dormía).
    if (item.effect.kind === 'poke_flute') {
      const party = player.data.party.map((p) => (p.status.kind === 'sleep' && !p.isEgg ? { ...p, status: { kind: 'none' as const } } : p));
      this.session.player = player.with({ party });
      this.events.publishAll([{ type: 'item.used', itemId: item.id, targetUid: null, context: 'field' }, { type: 'party.changed', party }]);
      return ok(undefined);
    }
    // Monedero y Bote de Polvo: solo dicen cuánto hay (el mensaje lo pone quien lo usa).
    if (item.effect.kind === 'counter') return ok(undefined);

    const party = player.party;
    const index = party.findIndex((p) => p.uid === input.targetUid);
    const target = party[index];
    // Con un huevo no se puede usar nada.
    if (target?.data.isEgg) return err(domainError('item.no_effect', 'No tendría ningún efecto'));

    // MT/MO: enseñar el movimiento (las MO y las MT reutilizables no se gastan).
    if (item.effect.kind === 'teach_move') {
      if (!target) return err(domainError('item.no_target', 'Elige un POKéMON'));
      const [species, move, config] = await Promise.all([
        this.data.getSpecies(target.data.speciesId),
        this.data.getMove(MoveId(item.effect.moveId)),
        this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG),
      ]);
      if (!canLearnByMachine(species, move.id)) return err(domainError('teach.incompatible', `${species.name} no puede aprender ${move.name}.`));
      const taught = teachMove(target, move, input.forgetMoveIndex ?? null, forgetRules(config).unforgettable);
      if (!taught.ok) return taught;
      let inventory = player.inventory;
      if (!item.reusable) {
        const removedTm = inventory.remove(item.pocket, item.id);
        if (!removedTm.ok) return removedTm;
        inventory = removedTm.value;
      }
      const learned = PokemonInstance.create(adjustFriendship(taught.value.data, 'learn_tmhm', await friendshipContext(this.session, this.data)));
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
    const where = await friendshipContext(this.session, this.data);
    // Piedras y Caramelo Raro: su escena (evolución, subir de nivel) la lleva EvolutionService.
    if ((effect.kind === 'evolution' || effect.kind === 'level_up' || effect.kind === 'exp_candy') && target) {
      if (!this.evolution) return err(domainError('item.not_implemented', 'Sin escena de evolución'));
      const used = effect.kind === 'evolution' ? await this.evolution.withItem(target.uid, item.id) : await this.evolution.rareCandy(target.uid, effect.kind === 'exp_candy' ? effect.amount : undefined);
      if (!used) return err(domainError('item.no_effect', 'No tendría ningún efecto'));
      return this.consume(item.pocket, item.id, input.targetUid);
    }
    if (effect.kind === 'form_change' || effect.kind === 'form_menu' || effect.kind === 'fusion') {
      if (!target) return err(domainError('item.no_target', 'Elige un POKéMON'));
      return this.changeForm(item, index, input);
    }
    switch (effect.kind) {
      case 'ev_boost': {
        if (!target) break;
        const evs = target.data.evs;
        const total = Object.values(evs).reduce((a, b) => a + b, 0);
        const rules = await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
        const most = feature(rules, 'caps.evItems') ? evCap(rules, player) : 510;
        // Las que llegan hasta el tope llegan al de la generación elegida.
        const limit = effect.limit === MAX_EV_PER_STAT ? evsPerStat(rules) : effect.limit;
        if (evs[effect.stat] >= limit || total >= most) break;
        const gain = Math.min(effect.amount, limit - evs[effect.stat], most - total);
        const species = await this.data.getSpecies(target.data.speciesId);
        const nextEvs = { ...evs, [effect.stat]: evs[effect.stat] + gain };
        const stats = monStats(species, { ...target.data, evs: nextEvs });
        const fed = { ...target.data, evs: nextEvs, stats, currentHp: target.data.currentHp === 0 ? 0 : Math.min(stats.hp, target.data.currentHp + (stats.hp - target.data.stats.hp)) };
        const data = effect.friendship === undefined ? adjustFriendship(fed, 'vitamin', where) : effect.friendship ? itemFriendship(fed, effect.friendship, where) : fed;
        updated = PokemonInstance.create(data);
        break;
      }
      case 'ev_reduce': {
        // Quita EV y sube la amistad; si no cambia ninguna de las dos, no tiene efecto.
        if (!target) break;
        const evs = target.data.evs;
        // I_BERRY_EV_JUMP: en la 4.ª generación, los que pasan de 100 bajan de golpe a 100.
        const jumps = fieldGen(await this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG), 'berryEvJump') === 4;
        const lowered = Math.max(0, evs[effect.stat] - effect.amount);
        const nextEvs = { ...evs, [effect.stat]: jumps ? Math.min(100, lowered) : lowered };
        const friendlier = itemFriendship(target.data, effect.friendship, where);
        if (nextEvs[effect.stat] === evs[effect.stat] && friendlier === target.data) break;
        const species = await this.data.getSpecies(target.data.speciesId);
        const stats = monStats(species, { ...target.data, evs: nextEvs });
        const currentHp = target.currentHp === 0 ? 0 : Math.max(1, target.currentHp + (stats.hp - target.data.stats.hp));
        updated = PokemonInstance.create({ ...friendlier, evs: nextEvs, stats, currentHp });
        break;
      }
      case 'ev_reset': {
        if (!target || Object.values(target.data.evs).every((v) => v === 0)) break;
        const evs = { hp: 0, attack: 0, defense: 0, speed: 0, spAttack: 0, spDefense: 0 };
        updated = PokemonInstance.create(await this.withStats({ ...target.data, evs }));
        break;
      }
      case 'mint':
        // La naturaleza de verdad no cambia (los gustos siguen igual): solo la que cuenta para las estadísticas.
        if (!target || statNature(target.data) === effect.nature) break;
        updated = PokemonInstance.create(await this.withStats({ ...target.data, mintNature: effect.nature as PokemonData['nature'] }));
        break;
      case 'ability': {
        if (!target) break;
        const next = otherAbility(await this.data.getSpecies(target.data.speciesId), String(target.data.abilityId), effect.with);
        if (next) updated = target.with({ abilityId: next as PokemonData['abilityId'] });
        break;
      }
      case 'dynamax_candy':
        if (target && (target.data.dynamaxLevel ?? 0) < MAX_DYNAMAX_LEVEL) updated = target.with({ dynamaxLevel: (target.data.dynamaxLevel ?? 0) + 1 });
        break;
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
      case 'heal_hp': {
        // Pociones, bebidas, Restaurar Todo (cura también el estado) y las hierbas (bajan la amistad).
        if (!target || target.isFainted) break;
        const kind = target.data.status.kind;
        const cures = effect.cure !== undefined && kind !== 'none' && (effect.cure === 'all' || effect.cure.includes(kind));
        if (target.currentHp === target.maxHp && !cures) break;
        let next = target.restoreHp(effect.amount === 'full' ? target.maxHp : effect.fraction ? Math.floor(target.maxHp * effect.fraction) : effect.amount);
        if (cures) next = next.cureStatus();
        updated = effect.friendship ? PokemonInstance.create(itemFriendship(next.data, effect.friendship, where)) : next;
        break;
      }
      case 'cure_status': {
        const kind = target?.data.status.kind;
        if (!target || kind === undefined || kind === 'none') break;
        if (effect.statuses === 'all' || effect.statuses.includes(kind)) updated = target.cureStatus();
        if (updated && effect.friendship) updated = PokemonInstance.create(itemFriendship(updated.data, effect.friendship, where));
        break;
      }
      case 'revive': {
        // Ceniza Sagrada: revive a todo el equipo.
        if (effect.all) {
          const revived = party.map((p) => (p.isFainted && !p.data.isEgg ? p.restoreHp(p.maxHp) : p));
          if (revived.every((p, i) => p === party[i])) break;
          const withAll = player.withParty(revived);
          if (!withAll.ok) return withAll;
          this.session.player = withAll.value;
          return this.consume(item.pocket, item.id, input.targetUid);
        }
        if (!target || !target.isFainted) break;
        updated = target.restoreHp(Math.max(1, Math.floor(target.maxHp * effect.hpFraction)));
        if (effect.friendship) updated = PokemonInstance.create(itemFriendship(updated.data, effect.friendship, where));
        break;
      }
      case 'restore_pp': {
        // Éter / Elixir (y Baya Zanama): a un movimiento o a todos.
        if (!target) break;
        const moves = await Promise.all(target.data.moves.map((m) => this.data.getMove(m.moveId)));
        const restore = (i: number, m: (typeof target.data.moves)[number]) => {
          const max = maxPp(moves[i]!, m.ppUps);
          return { ...m, pp: effect.amount === 'full' ? max : Math.min(max, m.pp + effect.amount) };
        };
        const slots = effect.allMoves ? target.data.moves.map((_m, i) => i) : [input.moveIndex ?? -1];
        if (!effect.allMoves && !target.data.moves[slots[0]!]) return err(domainError('item.choose_move', 'Elige un movimiento'));
        const next = target.data.moves.map((m, i) => (slots.includes(i) ? restore(i, m) : m));
        if (next.every((m, i) => m.pp === target.data.moves[i]!.pp)) break;
        updated = target.with({ moves: next });
        break;
      }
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

  /**
   * Objetos que cambian la forma: los de FORM_CHANGE_ITEM_USE (Meteorito, Gracídea de día, Vasija Castigo, néctares…), los
   * que la preguntan (_MULTICHOICE) y las fusiones. El movimiento que toca aprender queda en `session.pendingFormMove`
   * (FormChangeTeachMove): se enseña después de decir que se ha transformado.
   */
  private async changeForm(item: Item, index: number, input: UseItemInput): Promise<Result<void>> {
    const player = this.session.requirePlayer();
    const [species, moves, config] = await Promise.all([this.data.getAllSpecies(), this.data.getAllMoves(), this.data.getGameConfig().catch(() => EMPTY_GAME_CONFIG)]);
    const speciesOf = (id: string) => species.get(id as SpeciesId);
    const party = player.data.party;
    const mon = party[index]!;
    let next: readonly PokemonData[];
    let fusions = player.data.fusions ?? {};
    let learns: string | null = null;
    if (item.effect.kind === 'fusion') {
      const rules = config.formItems?.fusions ?? [];
      const second = input.secondUid ? party.findIndex((p) => p.uid === input.secondUid) : -1;
      const done = fusionRole(mon.speciesId, rules) === 'fused' && !input.secondUid
        ? unfuse(party, fusions, index, item.id, MAX_PARTY_SIZE, rules, speciesOf, moves, config.formItems?.emptyMove ?? null)
        : fuse(party, fusions, index, second, item.id, rules, speciesOf, moves);
      if (!done.ok) return done;
      next = done.value.party;
      fusions = done.value.fusions;
      learns = done.value.learns;
    } else {
      const hour = new Date(this.clock?.now() ?? Date.now()).getHours();
      const night = timeOfDay(hour, config.timesOfDay) === 'night';
      const menu = item.effect.kind === 'form_menu' ? config.formItems?.menus[item.id] : undefined;
      let changed = menu
        ? tryFormChange(mon, 'item_use_multichoice', speciesOf, { itemUsed: item.id, multichoice: input.choice ?? 0 })
        : tryFormChange(mon, 'item_use', speciesOf, { itemUsed: item.id, night });
      if (changed === mon) return err(domainError('item.no_effect', 'No tendría ningún efecto'));
      if (menu?.forget) changed = { ...changed, moves: changed.moves.filter((m) => !menu.forget!.includes(String(m.moveId))) };
      const option = menu?.options[input.choice ?? 0];
      learns = option?.move ?? null;
      // I_ROTOM_CATALOG_THUNDER_SHOCK: hasta la 8.ª generación, el movimiento de la forma base solo se aprende si no queda ninguno.
      const base = !speciesOf(changed.speciesId)?.baseSpecies;
      if (learns && base && fieldGen(config, 'formMenuBaseMove') < 9 && changed.moves.length > 0) learns = null;
      next = party.map((p, i) => (i === index ? changed : p));
    }
    this.session.player = player.with({ party: next, ...(item.effect.kind === 'fusion' ? { fusions } : {}) });
    this.session.pendingFormMove = learns ? { uid: mon.uid, moveId: MoveId(learns) } : null;
    if (!item.reusable) return this.consume(item.pocket, item.id, input.targetUid);
    this.events.publishAll([
      { type: 'item.used', itemId: item.id, targetUid: input.targetUid, context: 'field' },
      { type: 'party.changed', party: this.session.player.data.party },
    ]);
    return ok(undefined);
  }

  /** Recalcula las estadísticas tras cambiar los EV o la naturaleza (un debilitado sigue debilitado). */
  private async withStats(mon: PokemonData): Promise<PokemonData> {
    const species = await this.data.getSpecies(mon.speciesId);
    const stats = monStats(species, mon);
    return { ...mon, stats, currentHp: mon.currentHp === 0 ? 0 : Math.max(1, mon.currentHp + (stats.hp - mon.stats.hp)) };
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
