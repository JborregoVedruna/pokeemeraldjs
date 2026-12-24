import { domainError, err, ok, type Result } from '../../shared/Result';
import { withForm } from './FormChanges';
import { maxPp, type Move, type MoveId } from './Move';
import type { PokemonData } from './PokemonInstance';
import type { Species, SpeciesId } from './Species';

/**
 * Fusiones de pokeemerald-expansion (struct Fusion, form_change_tables.h y party_menu.c): con su objeto, `first` se
 * une a `second` y pasa a ser `into`; el segundo se guarda en su hueco (`storage`, gPokemonStorage.fusions) hasta que
 * se usa el objeto otra vez para separarlos.
 */
export interface FusionRule {
  readonly storage: number;
  readonly item: string;
  readonly first: string;
  readonly second: string;
  readonly into: string;
  /** Movimiento que aprende al fusionarse. */
  readonly move?: string;
  /** Movimientos que se cambian al fusionarse (y al revés al separarse): Kyurem. Sin ellos, olvida los que no son suyos. */
  readonly swap?: readonly (readonly [string, string])[];
}

export type Fusions = Readonly<Record<string, PokemonData>>;
type Lookup = (id: string) => Species | undefined;

/** IsFusionMon: qué papel tiene la especie (la primera entrada de su tabla en la que aparece). */
export const fusionRole = (speciesId: string, rules: readonly FusionRule[]): 'fused' | 'first' | 'second' | null => {
  for (const r of rules) {
    if (r.into === speciesId) return 'fused';
    if (r.first === speciesId) return 'first';
    if (r.second === speciesId) return 'second';
  }
  return null;
};

/** ¿Puede empezar una fusión con este objeto? (ItemUseCB_Fusion, FUSE_MON). */
export const startsFusion = (speciesId: string, item: string, rules: readonly FusionRule[]): boolean =>
  fusionRole(speciesId, rules) === 'first' && rules.some((r) => r.first === speciesId && r.item === item);

export interface FusionResult {
  readonly party: readonly PokemonData[];
  readonly fusions: Fusions;
  /** El Pokémon que ha cambiado y el movimiento que quiere aprender. */
  readonly uid: PokemonData['uid'];
  readonly learns: string | null;
}

/** Cambia los movimientos propios de una forma por los de la otra al fusionar o separar (SwapFusionMonMoves). */
const swapMoves = (mon: PokemonData, pairs: readonly (readonly [string, string])[], from: 0 | 1, moves: ReadonlyMap<MoveId, Move>): PokemonData => ({
  ...mon,
  moves: mon.moves.map((m) => {
    const pair = pairs.find((p) => p[from] === String(m.moveId));
    const id = pair?.[from === 0 ? 1 : 0] as MoveId | undefined;
    const move = id ? moves.get(id) : undefined;
    return id && move ? { ...m, moveId: id, pp: maxPp(move, 0) } : m;
  }),
});

/** Une dos Pokémon del equipo; `null` en error: no tiene efecto. */
export const fuse = (
  party: readonly PokemonData[], fusions: Fusions, first: number, second: number, item: string,
  rules: readonly FusionRule[], species: Lookup, moves: ReadonlyMap<MoveId, Move>,
): Result<FusionResult> => {
  const a = party[first];
  const b = party[second];
  const rule = a && b && first !== second && !a.isEgg && !b.isEgg
    ? rules.find((r) => !fusions[r.storage] && r.item === item && r.first === String(a.speciesId) && r.second === String(b.speciesId))
    : undefined;
  const from = a ? species(a.speciesId) : undefined;
  const into = rule ? species(rule.into) : undefined;
  if (!a || !b || !rule || !from || !into) return err(domainError('item.no_effect', 'No tendría ningún efecto'));
  let mon = withForm(a, from, into);
  if (rule.swap) mon = swapMoves(mon, rule.swap, 0, moves);
  return ok({
    party: party.map((p, i) => (i === first ? mon : p)).filter((_, i) => i !== second),
    fusions: { ...fusions, [rule.storage]: b },
    uid: a.uid,
    learns: rule.move ?? null,
  });
};

/** Separa un Pokémon fusionado; el otro vuelve al final del equipo. */
export const unfuse = (
  party: readonly PokemonData[], fusions: Fusions, index: number, item: string, maxParty: number,
  rules: readonly FusionRule[], species: Lookup, moves: ReadonlyMap<MoveId, Move>, emptyMove: string | null,
): Result<FusionResult> => {
  if (party.length >= maxParty) return err(domainError('fusion.party_full', 'El equipo está completo'));
  const mon = party[index];
  const rule = mon ? rules.find((r) => r.into === String(mon.speciesId) && r.item === item && String(fusions[r.storage]?.speciesId ?? '') === r.second) : undefined;
  const from = mon ? species(mon.speciesId) : undefined;
  const into = rule ? species(rule.first) : undefined;
  const partner = rule ? fusions[rule.storage] : undefined;
  if (!mon || !rule || !from || !into || !partner) return err(domainError('item.no_effect', 'No tendría ningún efecto'));
  let alone = withForm(mon, from, into);
  if (rule.swap) alone = swapMoves(alone, rule.swap, 1, moves);
  // DeleteInvalidFusionMoves: olvida lo que no podría saber por nivel, MT, tutor o huevo.
  else alone = { ...alone, moves: alone.moves.filter((m) => into.levelUpMoves.some((l) => l.moveId === m.moveId) || !!into.teachableMoves?.includes(m.moveId) || !!into.eggMoves?.includes(m.moveId)) };
  const { [String(rule.storage)]: _gone, ...rest } = fusions;
  return ok({
    party: [...party.map((p, i) => (i === index ? alone : p)), partner],
    fusions: rest,
    uid: mon.uid,
    learns: alone.moves.length === 0 ? emptyMove : null,
  });
};

/** Un objeto que pregunta la forma con un menú (FORM_CHANGE_ITEM_USE_MULTICHOICE): el Catálogo Rotom, el Cubo Zygarde. */
export interface FormMenu {
  /** Pregunta y opciones (claves de texto). */
  readonly prompt?: string;
  readonly window: { readonly left: number; readonly top: number; readonly width: number };
  readonly options: readonly { readonly label: string; readonly move?: string }[];
  /** Movimientos de las otras formas, que olvida al cambiar (sRotomFormChangeMoves). */
  readonly forget?: readonly string[];
}

export interface FormItemRules {
  readonly fusions: readonly FusionRule[];
  readonly menus: Readonly<Record<string, FormMenu>>;
  /** El movimiento que recibe quien se queda sin ninguno al separarse. */
  readonly emptyMove?: string;
}

export type { SpeciesId };
