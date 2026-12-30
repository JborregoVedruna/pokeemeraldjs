import { gen, type BattleRule } from './BattleRules';
import { FIELD_RULES, fieldGen, type FieldRule } from './FieldRules';
import type { FeatureConfig } from './Features';
import type { Ability } from '../pokemon/Ability';
import type { Move } from '../pokemon/Move';
import type { TypeChartData } from '../pokemon/TypeChart';

/** Los campos de un movimiento o una habilidad que cambian; `null`, que ese campo no está. */
export type DataPatch<T> = { readonly [K in keyof T]?: T[K] | null };

/** Lo que cambia una regla en los datos si su generación está entre esas dos (de la 1 a la 10, Champions). */
export interface GenerationChange<T> {
  /** La regla de combate o de fuera del combate (los concursos) que lo cambia. */
  readonly rule: BattleRule | FieldRule;
  readonly from: number;
  readonly to: number;
  readonly changes: T;
}

/**
 * Los datos de otras generaciones (`battle_generations.json`): potencia, tipo y marcas de los movimientos, tabla de tipos y marcas de
 * las habilidades. Son diferencias con lo que el juego trae en moves.json, type_chart.json y abilities.json.
 */
export interface GenerationData {
  readonly moves: readonly GenerationChange<Readonly<Record<string, DataPatch<Move>>>>[];
  readonly abilities: readonly GenerationChange<Readonly<Record<string, DataPatch<Ability>>>>[];
  readonly typeChart: readonly GenerationChange<TypeChartData>[];
}

/** Un juego sin datos de otras generaciones. */
export const NO_GENERATIONS: GenerationData = { moves: [], abilities: [], typeChart: [] };

/** La generación elegida para una regla, sea de combate o de fuera. */
const generationOf = (features: FeatureConfig | undefined, rule: BattleRule | FieldRule): number =>
  rule in FIELD_RULES ? fieldGen(rulesOf(features), rule as FieldRule) : gen(rulesOf(features), rule as BattleRule);

/** Las funciones del juego en la forma en que las pide `gen`; sin ellas, un objeto vacío. */
const rulesOf = (features: FeatureConfig | undefined): { readonly features?: FeatureConfig } => (features ? { features } : {});

/**
 * Los cambios que tocan con las reglas elegidas: los de las que no están como las trae el juego.
 * @param list Los cambios de un fichero de datos.
 * @param features Las funciones que se usan ahora.
 * @param own Las que trae el juego (con las que se extrajeron los datos).
 */
export const changesFor = <T>(list: readonly GenerationChange<T>[], features: FeatureConfig | undefined, own: FeatureConfig | undefined): readonly T[] =>
  list.filter((c) => {
    const chosen = generationOf(features, c.rule);
    return chosen !== generationOf(own, c.rule) && chosen >= c.from && chosen <= c.to;
  }).map((c) => c.changes);

/** Un movimiento o una habilidad con sus campos cambiados. */
export const patched = <T extends object>(value: T, patches: readonly (DataPatch<T> | undefined)[]): T => {
  const applied = patches.filter((p): p is DataPatch<T> => p !== undefined);
  if (applied.length === 0) return value;
  const merged = Object.assign({}, value, ...applied) as Record<string, unknown>;
  // Lo de los concursos llega a trozos (la categoría de una regla y el efecto de otra): se juntan sobre lo que ya tenía.
  const contests = [value, ...applied].flatMap((p) => ((p as { readonly contest?: object | null }).contest ?? []));
  if (contests.length > 1) merged['contest'] = Object.assign({}, ...contests);
  return Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== null)) as T;
};

/** Todos los de un mapa con lo que les cambia la generación elegida. */
export const patchedAll = <K, T extends { readonly id: K }>(all: ReadonlyMap<K, T>, changes: readonly Readonly<Record<string, DataPatch<T>>>[]): ReadonlyMap<K, T> =>
  changes.length === 0 ? all : new Map([...all].map(([id, value]) => [id, patched(value, changes.map((c) => c[String(id)]))]));
