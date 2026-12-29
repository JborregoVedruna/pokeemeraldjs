/** Los Pokémon salvajes de cada mapa (gs_enc_data.json), con los de HeartGold donde las dos versiones cambian. */
import type { EncounterTable, SpeciesId, TimeOfDay } from '@pokejs/core';
import { speciesId } from './ids';
import type { HeartGoldSource } from './source';

/** Un valor que puede cambiar con la versión. */
type Versioned<T> = T | { readonly HEARTGOLD: T; readonly SOULSILVER: T };
type Range = Versioned<number | { readonly min: number; readonly max: number }>;
type Hours = { readonly morn: Versioned<string>; readonly day: Versioned<string>; readonly nite: Versioned<string> };
interface Mon {
  readonly level: Range;
  readonly species: Versioned<string> | Hours;
}
interface Group {
  readonly rate: number;
  readonly mons: readonly Mon[];
}
interface Entry {
  readonly map: string;
  readonly land: Group;
  readonly surf: Group;
  readonly rock_smash: Group;
  /** Las dos especies de cada una con la radio puesta. */
  readonly hoenn?: readonly Versioned<string>[];
  readonly sinnoh?: readonly Versioned<string>[];
  readonly fishing: { readonly old_rod: Group; readonly good_rod: Group; readonly super_rod: Group };
}

/** Cuánto sale cada hueco, de cien (src/field/encounter_check.c). */
const WEIGHTS = {
  land: [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1],
  water: [60, 30, 5, 4, 1],
  fishing: [40, 30, 15, 10, 5],
  rock_smash: [80, 20],
} as const;

/** La hora de HeartGold que vale en cada una del motor: por la tarde salen los de día. */
const HOURS: Readonly<Record<TimeOfDay, keyof Hours>> = { morning: 'morn', day: 'day', evening: 'day', night: 'nite' };

/** El valor de HeartGold. */
const ours = <T>(value: Versioned<T>): T => (typeof value === 'object' && value !== null && 'HEARTGOLD' in value ? value.HEARTGOLD : (value as T));

/** Los huecos de un grupo a una hora, con lo que pesa cada uno. */
const slotsOf = (group: Group, weights: readonly number[], hour: keyof Hours): EncounterTable['slots'] =>
  group.mons.map((mon, i) => {
    const level = ours(mon.level);
    const species = typeof mon.species === 'object' && 'morn' in mon.species ? ours(mon.species[hour]) : ours(mon.species as Versioned<string>);
    return { speciesId: speciesId(species) as SpeciesId, minLevel: typeof level === 'number' ? level : level.min, maxLevel: typeof level === 'number' ? level : level.max, weight: weights[i] ?? 0 };
  }).filter((s) => s.speciesId !== 'none' && s.weight > 0);

/** Los huecos de la hierba que cambian con la música de Hoenn o de Sinnoh (`EncSlotArray_Update_HoennSinnohSounds`): el 2 y el 3 con la primera especie, y el 4 y el 5 con la segunda. */
const broadcastsOf = (entry: Entry): Pick<EncounterTable, 'broadcasts'> => {
  const heard = (['hoenn', 'sinnoh'] as const).flatMap((name) => {
    const [first, second] = (entry[name] ?? []).map((s) => speciesId(ours(s)) as SpeciesId);
    return first && second && first !== 'none' && second !== 'none' ? [[name, { 2: first, 3: first, 4: second, 5: second }] as const] : [];
  });
  return heard.length > 0 ? { broadcasts: Object.fromEntries(heard) } : {};
};

/** Las tablas de un mapa. En la hierba, una por hora solo si cambian con ella. */
const tablesOf = (entry: Entry): EncounterTable[] => {
  const out: EncounterTable[] = [];
  const add = (method: EncounterTable['method'], group: Group, weights: readonly number[], extra: Pick<EncounterTable, 'broadcasts'> = {}): void => {
    const slots = slotsOf(group, weights, 'day');
    if (group.rate > 0 && slots.length > 0) out.push({ method, rate: group.rate, slots, ...extra });
  };
  const byHour = (Object.keys(HOURS) as TimeOfDay[]).map((time) => ({ time, slots: slotsOf(entry.land, WEIGHTS.land, HOURS[time]) }));
  if (new Set(byHour.map((h) => JSON.stringify(h.slots))).size > 1 && entry.land.rate > 0) {
    out.push(...byHour.map(({ time, slots }) => ({ method: 'land' as const, time, rate: entry.land.rate, slots, ...broadcastsOf(entry) })));
  } else add('land', entry.land, WEIGHTS.land, broadcastsOf(entry));
  add('water', entry.surf, WEIGHTS.water);
  add('rock_smash', entry.rock_smash, WEIGHTS.rock_smash);
  add('fishing_old', entry.fishing.old_rod, WEIGHTS.fishing);
  add('fishing_good', entry.fishing.good_rod, WEIGHTS.fishing);
  add('fishing_super', entry.fishing.super_rod, WEIGHTS.fishing);
  return out;
};

/** Las tablas de cada banco de encuentros, por su código (`R29`). */
export const readEncounters = (source: HeartGoldSource): ReadonlyMap<string, readonly EncounterTable[]> =>
  new Map(source.json<{ encounters: Entry[] }>('files/fielddata/encountdata/gs_enc_data.json').encounters.map((e) => [e.map, tablesOf(e)]));
