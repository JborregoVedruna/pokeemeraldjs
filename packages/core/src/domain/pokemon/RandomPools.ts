/** Especies y objetos al azar para los guiones (random_mon_generation.c), con las reglas que ponga cada juego. */
import type { Item } from '../items/Item';
import type { Species } from './Species';

/** Una forma de sacar una especie al azar (struct RandomSpeciesGeneratorOptions). Sin nada puesto, cualquiera de la Pokédex nacional. */
export interface RandomSpeciesOption {
  /** Solo entre estas; sin poner, entre todas las de la Pokédex. */
  readonly pool?: readonly string[];
  /** Estas no, ni sus formas. */
  readonly banned?: readonly string[];
  readonly noLegendary?: true;
  readonly noMythical?: true;
  readonly noSubLegendary?: true;
  readonly noUltraBeast?: true;
  readonly noParadox?: true;
  /** Solo las que suman lo que se pide, más o menos el margen (IsInBstRangeFilterFunc). */
  readonly byStats?: true;
  /** También sus otras formas, menos las que solo salen en combate o fundiéndose. */
  readonly forms?: true;
  /** Las de la Pokédex regional en vez de la nacional. */
  readonly regional?: true;
}

/** Una forma de sacar un objeto al azar (struct RandomItemGeneratorOptions). */
export interface RandomItemOption {
  readonly pool?: readonly string[];
  /** Efectos al llevarlo que no pueden salir (`bannedHoldEffects`). */
  readonly bannedEffects?: readonly string[];
  /** Solo los que hacen algo al llevarlos (IsHeldItemFilterFunc). */
  readonly heldOnly?: true;
}

/** Estas cambian de forma con un objeto o fuera del combate, y aun así todas sus formas pueden salir (IsRandomSpeciesFormTableException). */
const OPEN_FORMS: ReadonlySet<string> = new Set(['rotom', 'oricorio', 'tornadus', 'thundurus', 'landorus', 'enamorus']);
/** Las de Darmanitan van aparte: la de Galar sale y las del Modo Daruma, no. */
const OWN_RULE: Readonly<Record<string, boolean>> = { darmanitan_zen: false, darmanitan_galar_zen: false, darmanitan_galar: true };

/** La primera de la lista que valga, mirándolas sin orden (RandomElementFromFilteredArray); `null`, ninguna. */
const pickAllowed = <T>(list: readonly T[], roll: (n: number) => number, allowed: (one: T) => boolean): T | null => {
  const left = [...list];
  while (left.length > 0) {
    // Se saca una al azar; si no vale, se tapa su hueco con la última y se sigue con las demás.
    const index = roll(left.length);
    const one = left[index] as T;
    if (allowed(one)) return one;
    left[index] = left[left.length - 1] as T;
    left.pop();
  }
  return null;
};

/** La especie que sale con esas reglas, o `null` si no vale ninguna. `around`: cuánto deben sumar sus características y el margen. */
export const randomSpecies = (
  all: ReadonlyMap<string, Species>, option: RandomSpeciesOption, roll: (n: number) => number,
  { around = null, fused = new Set() }: { readonly around?: { readonly total: number; readonly margin: number } | null; /** Las que salen de una fusión o se gastan en ella. */ readonly fused?: ReadonlySet<string> } = {},
): Species | null => {
  /** La especie de la que es una forma (GetBaseSpecies). */
  const baseOf = (id: string): string => String(all.get(id)?.baseSpecies ?? id);
  const banned = new Set(option.banned?.map(baseOf));
  /** IsSpeciesBannedByRandomSpeciesOptions. */
  const barred = (one: Species): boolean => {
    if (banned.has(baseOf(String(one.id)))) return true;
    if ((option.noLegendary && one.restrictedLegendary) || (option.noMythical && one.mythical) || (option.noSubLegendary && one.subLegendary)) return true;
    if ((option.noUltraBeast && one.ultraBeast) || (option.noParadox && one.paradox)) return true;
    if (!option.byStats) return false;
    // Sin decir cuánto, el original avisa y no deja pasar a ninguna.
    if (!around) return true;
    const total = Object.values(all.get(baseOf(String(one.id)))?.baseStats ?? {}).reduce((sum, n) => sum + n, 0);
    return total < around.total - around.margin || total > around.total + around.margin;
  };
  /** IsRandomSpeciesFormAllowed: ni las de combate ni las que son el resultado de un cambio o una fusión. */
  const formAllowed = (one: Species, family: readonly Species[]): boolean => {
    const id = String(one.id);
    if (id in OWN_RULE) return OWN_RULE[id] === true;
    const base = baseOf(id);
    const changed = fused.has(id) || family.some((other) => other.formChanges?.some((change) => String(change.into) === id));
    return !(id !== base && !OPEN_FORMS.has(base) && changed) && !one.neverRandom;
  };
  const pool = option.pool
    ? option.pool.flatMap((id) => all.get(id) ?? [])
    : [...all.values()].filter((one) => !one.baseSpecies && (option.regional ? one.regionalDex !== undefined : one.nationalDex > 0));
  let form: Species | null = null;
  const found = pickAllowed(pool, roll, (one) => {
    const family = [one, ...(one.forms ?? []).flatMap((id) => all.get(String(id)) ?? [])];
    if (!option.forms || family.length === 1) return !barred((form = one));
    // De las formas que valen, una cualquiera.
    const usable = family.filter((other) => formAllowed(other, family) && !barred(other));
    form = usable[roll(Math.max(1, usable.length))] ?? null;
    return form !== null;
  });
  return found && form;
};

/** El objeto que sale con esas reglas, o `null` (GetRandomItemWithSeed): ni objetos clave ni máquinas que no tienen precio. */
export const randomItem = (all: ReadonlyMap<string, Item>, option: RandomItemOption, roll: (n: number) => number): Item | null =>
  pickAllowed(option.pool ? option.pool.flatMap((id) => all.get(id) ?? []) : [...all.values()], roll, (one) =>
    one.pocket !== 'key_items' && !(one.pocket === 'tm_hm' && one.price === 0)
    && !option.bannedEffects?.includes(String(one.holdEffect ?? 'none')) && !(option.heldOnly && !one.holdEffect));
