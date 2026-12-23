import { GIMMICK_KINDS, type BattlerRef, type BattleState, type GimmickKind } from '../../../battle/BattleTypes';
import { formChangeTarget, hasFormChangeMethod } from '../../../pokemon/FormChanges';
import type { PokemonData, PokemonUid } from '../../../pokemon/PokemonInstance';
import type { BattleCatalog } from './BattleCatalog';
import { BattleDraft } from './BattleDraft';
import type { MoveExecutor } from './MoveExecutor';

/*
 * Las mecánicas que se activan al elegir el movimiento (gGimmicksInfo de battle_gimmick.c). Cada entrenador usa cada una
 * una vez por combate y un Pokémon no puede tener dos a la vez.
 */

/** Quién la gasta: el entrenador del Pokémon (con dos en un lado, cada uno la suya). */
const ownerOf = (draft: BattleDraft, ref: BattlerRef): number => (draft.side(ref.side).owners ? ref.slot : 0);

/** GetActiveGimmick: la que tiene activa ese Pokémon (sigue aunque se retire y vuelva), o null. */
export const activeGimmickOf = (draft: BattleDraft, side: BattlerRef['side'], uid: PokemonUid): GimmickKind | null => {
  const v = draft.field[`gimmick:${side}:${uid}`];
  return typeof v === 'string' ? (v as GimmickKind) : null;
};

export const activeGimmick = (draft: BattleDraft, ref: BattlerRef): GimmickKind | null => {
  const uid = draft.battler(ref)?.pokemonUid;
  return uid ? activeGimmickOf(draft, ref.side, uid) : null;
};

/** HasTrainerUsedGimmick. */
export const hasUsedGimmick = (draft: BattleDraft, ref: BattlerRef, kind: GimmickKind): boolean => draft.fieldNum(`gimmickUsed:${ref.side}:${ownerOf(draft, ref)}:${kind}`) > 0;

/** ¿Lleva el jugador el objeto clave (Mega Aro, Pulsera Z…)? A los rivales y al compañero no se les pide. */
const hasKeyItem = (draft: BattleDraft, ref: BattlerRef, kind: GimmickKind): boolean =>
  ref.side !== 'player' || (!!draft.side('player').trainerB && ref.slot === 1) || draft.fieldNum(`gimmickItem:${kind}`) > 0;

const formBy = (mon: PokemonData, method: string, catalog: BattleCatalog): boolean => {
  const species = catalog.species.get(mon.speciesId);
  if (!species || !hasFormChangeMethod(species, method)) return false;
  const into = formChangeTarget(species, method, { heldItemId: mon.heldItemId ? String(mon.heldItemId) : null, moves: mon.moves.map((m) => String(m.moveId)) });
  return into !== species.id && !!catalog.species.get(into);
};

/** Lo que piden CanMegaEvolve y CanUltraBurst (y, cuando estén, las demás mecánicas). */
const canActivate = (draft: BattleDraft, ref: BattlerRef, kind: GimmickKind, catalog: BattleCatalog): boolean => {
  const mon = draft.pokemon(ref);
  if (!mon || mon.currentHp <= 0) return false;
  if (!hasKeyItem(draft, ref, kind) || hasUsedGimmick(draft, ref, kind) || activeGimmick(draft, ref) !== null) return false;
  if (draft.vol(ref, 'transformedInto') !== undefined || draft.num(ref, 'transformed') > 0) return false;
  const zCrystal = !!mon.heldItemId && catalog.items.get(mon.heldItemId)?.holdEffect === 'z_crystal';
  switch (kind) {
    case 'mega':
      return !zCrystal && (formBy(mon, 'battle_mega_evolution_item', catalog) || formBy(mon, 'battle_mega_evolution_move', catalog));
    case 'ultra_burst':
      return zCrystal && formBy(mon, 'battle_ultra_burst', catalog);
    default:
      return false;
  }
};

/** gBattleStruct->gimmick.usableGimmick: la que puede activar este combatiente ahora, o null. La usan el motor y el menú. */
export const usableGimmickIn = (draft: BattleDraft, ref: BattlerRef, catalog: BattleCatalog): GimmickKind | null =>
  GIMMICK_KINDS.find((k) => canActivate(draft, ref, k, catalog)) ?? null;

export const usableGimmick = (state: BattleState, ref: BattlerRef, catalog: BattleCatalog): GimmickKind | null => usableGimmickIn(new BattleDraft(state), ref, catalog);

/** Activa las mecánicas elegidas (ActivateGimmick) y hace la regresión primigenia. */
export class Gimmicks {
  constructor(
    private readonly exec: MoveExecutor,
    private readonly catalog: BattleCatalog,
  ) {}

  private mark(draft: BattleDraft, ref: BattlerRef, kind: GimmickKind): void {
    draft.setField(`gimmick:${ref.side}:${draft.battler(ref)!.pokemonUid}`, kind);
    draft.setField(`gimmickUsed:${ref.side}:${ownerOf(draft, ref)}:${kind}`, 1);
  }

  /** Nombre del entrenador de ese combatiente ({B_ATK_TRAINER_NAME}). */
  private trainerName(draft: BattleDraft, ref: BattlerRef): string {
    const side = draft.side(ref.side);
    if (side.owners && ref.slot === 1) return side.trainerB?.name ?? '';
    return ref.side === 'player' ? String(draft.field['playerName'] ?? '') : side.trainer?.name ?? '';
  }

  /** TryActivateGimmick: la que eligió, si todavía puede. */
  activate(draft: BattleDraft, ref: BattlerRef, kind: GimmickKind): void {
    if (!canActivate(draft, ref, kind, this.catalog)) return;
    const mon = draft.pokemon(ref)!;
    const atk = {
      atk: this.exec.nameOf(draft, ref), atkSide: ref.side, atkTrainer: this.trainerName(draft, ref),
      item: mon.heldItemId ? this.catalog.items.get(mon.heldItemId)?.name ?? '' : '',
    };
    this.mark(draft, ref, kind);
    if (kind === 'mega') {
      // ActivateMegaEvolution: con un movimiento (Rayquaza y Ascenso Draco) o con su piedra.
      const wish = this.exec.forms.wouldChange(draft, ref, ['battle_mega_evolution_move']);
      draft.message(wish ? 'STRINGID_FERVENTWISHREACHED' : 'STRINGID_MEGAEVOREACTING', atk);
      this.exec.forms.tryChange(draft, ref, [wish ? 'battle_mega_evolution_move' : 'battle_mega_evolution_item'], {}, 'mega');
      draft.message('STRINGID_MEGAEVOEVOLVED', { ...atk, buff1: this.catalog.species.get(draft.pokemon(ref)!.speciesId)?.name ?? '' });
      this.afterFormChange(draft, ref);
    } else if (kind === 'ultra_burst') {
      draft.message('STRINGID_ULTRABURSTREACTING', atk);
      this.exec.forms.tryChange(draft, ref, ['battle_ultra_burst'], {}, 'ultra_burst');
      draft.message('STRINGID_ULTRABURSTCOMPLETED', atk);
      this.afterFormChange(draft, ref);
    }
  }

  /** switchinabilities + effectsafterformchange: la habilidad nueva hace lo suyo como si acabara de salir. */
  private afterFormChange(draft: BattleDraft, ref: BattlerRef): void {
    this.exec.abilities.onEntry(draft, ref);
    this.exec.abilities.clearPrimalWeather(draft);
    this.exec.abilities.onFieldChange(draft);
  }

  /** TryPrimalReversion: Groudon con el Orbe Rojo y Kyogre con el Orbe Azul, al salir (antes que su habilidad). */
  primalReversion(draft: BattleDraft, ref: BattlerRef): void {
    if (!this.exec.forms.tryChange(draft, ref, ['battle_primal_reversion'], {}, 'primal')) return;
    draft.message('STRINGID_PKMNREVERTEDTOPRIMAL', this.exec.scr(draft, ref));
  }
}
