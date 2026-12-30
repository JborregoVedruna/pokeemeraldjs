/** Los Pokémon salvajes de cada mapa (gs_enc_data.json), con los de HeartGold y, a medias en su hueco, los que solo salen en SoulSilver. */
import { SWARM, type EncounterTable, type LetterWildsConfig, type SpeciesId, type SwarmPlace, type SwarmsConfig, type TimeOfDay } from '@pokejs/core';
import { shareSlots, type RawSlot } from '../lib/sharedEncounters';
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
  /** Los de las apariciones masivas y el que se pesca de noche. */
  readonly landSwarm?: Versioned<string>;
  readonly surfSwarm?: Versioned<string>;
  readonly fishSwarm?: Versioned<string>;
  readonly nightFish?: Versioned<string>;
  readonly fishing: { readonly old_rod: Group; readonly good_rod: Group; readonly super_rod: Group };
}

/** La bandera con la que empiezan las apariciones masivas (EnableMassOutbreaks) y la variable con el sitio de hoy. */
export const SWARMS = { flag: 'FLAG_MASS_OUTBREAKS', variable: 'VAR_MASS_OUTBREAK_PLACE' } as const;

/** Cuánto sale cada hueco, de cien (src/field/encounter_check.c). */
const WEIGHTS = {
  land: [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1],
  water: [60, 30, 5, 4, 1],
  fishing: [40, 30, 15, 10, 5],
  rock_smash: [80, 20],
} as const;

/** La hora de HeartGold que vale en cada una del motor: por la tarde salen los de día. */
const HOURS: Readonly<Record<TimeOfDay, keyof Hours>> = { morning: 'morn', day: 'day', evening: 'day', night: 'nite' };

/** Las dos versiones: la nuestra y la que presta sus exclusivos. */
type Version = 'HEARTGOLD' | 'SOULSILVER';
/** Un valor, tal como es en una versión. */
const inVersion = <T>(value: Versioned<T>, version: Version): T => (typeof value === 'object' && value !== null && 'HEARTGOLD' in value ? value[version] : (value as T));
/** El valor de HeartGold. */
const ours = <T>(value: Versioned<T>): T => inVersion(value, 'HEARTGOLD');

/** Un hueco a una hora, en una versión. */
const rawSlot = (mon: Mon, hour: keyof Hours, version: Version): RawSlot => {
  const level = inVersion(mon.level, version);
  const species = inVersion(typeof mon.species === 'object' && 'morn' in mon.species ? mon.species[hour] : (mon.species as Versioned<string>), version);
  return { species, min_level: typeof level === 'number' ? level : level.min, max_level: typeof level === 'number' ? level : level.max };
};

/** Las especies salvajes que solo salen en SoulSilver: ninguna zona de HeartGold las tiene a ninguna hora. */
const exclusives = (entries: readonly Entry[]): ReadonlySet<string> => {
  const mons = entries.flatMap(({ land, surf, rock_smash, fishing }) => [land, surf, rock_smash, ...Object.values(fishing)].flatMap((group) => group.mons));
  /** Todas las de una versión. */
  const all = (version: Version): Set<string> => new Set(mons.flatMap((mon) => (Object.keys(HOURS) as TimeOfDay[]).map((time) => rawSlot(mon, HOURS[time], version).species)));
  const mine = all('HEARTGOLD');
  return new Set([...all('SOULSILVER')].filter((species) => !mine.has(species)));
};

/** Los huecos de un grupo a una hora, con lo que pesa cada uno y el número que tenía en el original. */
const shared = (group: Group, weights: readonly number[], hour: keyof Hours, exclusive: ReadonlySet<string>): readonly (EncounterTable['slots'][number] & { readonly from: number })[] => {
  /** Cada hueco lleva su número, para poder seguirlo cuando se reparte en dos. */
  const raws = (version: Version): (RawSlot & { readonly from: number })[] => group.mons.map((mon, from) => ({ ...rawSlot(mon, hour, version), from }));
  return (shareSlots(raws('HEARTGOLD'), raws('SOULSILVER'), exclusive, group.mons.map((_, i) => i), weights) as (ReturnType<typeof shareSlots>[number] & { readonly from: number })[])
    .map(({ species, min_level, max_level, weight, from }) => ({ speciesId: speciesId(species) as SpeciesId, minLevel: min_level, maxLevel: max_level, weight, from }))
    .filter((slot) => slot.speciesId !== 'none' && slot.weight > 0);
};
/** Los mismos huecos, como los quiere el motor. */
const slotsOf = (...args: Parameters<typeof shared>): EncounterTable['slots'] => shared(...args).map(({ from: _, ...slot }) => slot);

/** Los huecos de la hierba que cambian con la música de Hoenn o de Sinnoh (`EncSlotArray_Update_HoennSinnohSounds`): el 2 y el 3 con la primera especie, y el 4 y el 5 con la segunda. */
const broadcastsOf = (entry: Entry, hour: keyof Hours, exclusive: ReadonlySet<string>): Pick<EncounterTable, 'broadcasts'> => {
  const places = shared(entry.land, WEIGHTS.land, hour, exclusive);
  const heard = (['hoenn', 'sinnoh'] as const).flatMap((name) => {
    const [first, second] = (entry[name] ?? []).map((s) => speciesId(ours(s)) as SpeciesId);
    if (!first || !second || first === 'none' || second === 'none') return [];
    // Un hueco repartido entre las dos versiones se cambia entero.
    return [[name, Object.fromEntries(places.flatMap(({ from }, i) => (from === 2 || from === 3 ? [[i, first]] : from === 4 || from === 5 ? [[i, second]] : [])))] as const];
  });
  return heard.length > 0 ? { broadcasts: Object.fromEntries(heard) } : {};
};

/** Los cambios de una tabla, de dos en dos. */
const both = (one: Pick<EncounterTable, 'broadcasts'>, other: Pick<EncounterTable, 'broadcasts'>): Pick<EncounterTable, 'broadcasts'> =>
  (one.broadcasts || other.broadcasts ? { broadcasts: { ...one.broadcasts, ...other.broadcasts } } : {});

/** Los huecos que se lleva la aparición masiva (EncSlots_Update_LandSwarm, …SurfingSwarm y …FishingSwarm). */
const SWARM_SLOTS: Readonly<Partial<Record<EncounterTable['method'], readonly number[]>>> = { land: [0, 1], water: [0], fishing_old: [2], fishing_good: [0, 2, 3], fishing_super: [0, 1, 2, 3, 4] };
/** Los huecos que cambian de noche al pescar (EncSlotArray_Update_NightFishing). */
const NIGHT_SLOT: Readonly<Partial<Record<EncounterTable['method'], number>>> = { fishing_good: 3, fishing_super: 1 };

/** Una especie, o `null` si no hay ninguna. */
const some = (species: Versioned<string> | undefined): SpeciesId | null => {
  const id = species === undefined ? 'none' : speciesId(ours(species));
  return id === 'none' ? null : (id as SpeciesId);
};

/** La especie de la aparición masiva de ese banco con ese método. */
export const swarmSpecies = (entry: Pick<Entry, 'landSwarm' | 'surfSwarm' | 'fishSwarm'>, method: string): SpeciesId | null =>
  some(method === 'land' ? entry.landSwarm : method === 'water' ? entry.surfSwarm : method.startsWith('fishing') ? entry.fishSwarm : undefined);

/** Lo que cambia una aparición masiva en una tabla. */
const swarmOf = (entry: Entry, method: EncounterTable['method'], places: ReturnType<typeof shared>): Pick<EncounterTable, 'broadcasts'> => {
  const species = swarmSpecies(entry, method);
  return species ? { broadcasts: { [SWARM]: Object.fromEntries(places.flatMap(({ from }, i) => (SWARM_SLOTS[method]?.includes(from) ? [[i, species]] : []))) } } : {};
};

/** Las tablas de un mapa. En la hierba, una por hora solo si cambian con ella. */
const tablesOf = (entry: Entry, exclusive: ReadonlySet<string>): EncounterTable[] => {
  const out: EncounterTable[] = [];
  /** Una tabla, con lo que cambian en ella la radio y las apariciones masivas. De noche se pesca además otra especie. */
  const add = (method: EncounterTable['method'], group: Group, weights: readonly number[], extra: Pick<EncounterTable, 'broadcasts'> = {}): void => {
    const places = shared(group, weights, 'day', exclusive);
    if (group.rate <= 0 || places.length === 0) return;
    const broadcasts = { ...extra.broadcasts, ...swarmOf(entry, method, places).broadcasts };
    const [night, slot] = [some(entry.nightFish), NIGHT_SLOT[method]];
    /** La tabla con el de noche o sin él. */
    const table = (dark: boolean): EncounterTable => ({
      method, rate: group.rate, slots: places.map(({ from, ...one }) => (dark && night && from === slot ? { ...one, speciesId: night } : one)), ...(Object.keys(broadcasts).length > 0 ? { broadcasts } : {}),
    });
    if (night && slot !== undefined) out.push(...(Object.keys(HOURS) as TimeOfDay[]).map((time) => ({ ...table(time === 'night'), time })));
    else out.push(table(false));
  };
  const byHour = (Object.keys(HOURS) as TimeOfDay[]).map((time) => ({ time, slots: slotsOf(entry.land, WEIGHTS.land, HOURS[time], exclusive) }));
  if (new Set(byHour.map((h) => JSON.stringify(h.slots))).size > 1 && entry.land.rate > 0) {
    out.push(...byHour.map(({ time, slots }) => ({ method: 'land' as const, time, rate: entry.land.rate, slots, ...both(broadcastsOf(entry, HOURS[time], exclusive), swarmOf(entry, 'land', shared(entry.land, WEIGHTS.land, HOURS[time], exclusive))) })));
  } else add('land', entry.land, WEIGHTS.land, broadcastsOf(entry, 'day', exclusive));
  add('water', entry.surf, WEIGHTS.water);
  add('rock_smash', entry.rock_smash, WEIGHTS.rock_smash);
  add('fishing_old', entry.fishing.old_rod, WEIGHTS.fishing);
  add('fishing_good', entry.fishing.good_rod, WEIGHTS.fishing);
  add('fishing_super', entry.fishing.super_rod, WEIGHTS.fishing);
  return out;
};

/** Las letras de Unown que suelta cada puzle de las Ruinas Alfa (`sUnlockedUnown_*`); las dos del final solo salen en la sala de Sinjoh. */
export const readLetterWilds = (source: HeartGoldSource, mapName: (constant: string) => string | null): LetterWildsConfig => {
  const text = source.exists('src/field/encounter_check.c') ? source.text('src/field/encounter_check.c') : '';
  /** Las letras de uno de los grupos, por su número: la A es la 0. */
  const letters = (group: string): number[] => [...(new RegExp(`sUnlockedUnown_${group}\\[\\] = \\{([^}]*)\\}`).exec(text)?.[1] ?? '').matchAll(/UNOWN_(\w+)/g)]
    .map(([, name = '']) => (name === 'EXCLAMATION_MARK' ? 26 : name === 'QUESTION_MARK' ? 27 : name.charCodeAt(0) - 65));
  const sinjoh = mapName('MAP_RUINS_OF_ALPH_HALL_ENTRANCE_SINJOH_EVENT');
  return {
    groups: [['Kabuto', 'KABUTO'], ['Aerodactyl', 'AERODACTYL'], ['Omanyte', 'OMANYTE'], ['HoOh', 'HO_OH']].map(([group = '', flag = '']) => ({ flag: `FLAG_SYS_ALPH_PUZZLE_${flag}`, letters: letters(group) })),
    maps: sinjoh ? { [sinjoh]: letters('Sinjoh') } : {}, song: 'seq_gs_radio_unknown',
  };
};

/** Las apariciones masivas (`sSwarmMapLUT` de `src/swarm.c`): cada día, en uno de estos sitios. */
export const readSwarms = (source: HeartGoldSource, place: (constant: string) => { readonly mapId: string | null; readonly section: string; readonly bank: string }): SwarmsConfig | undefined => {
  if (!source.exists('src/swarm.c')) return undefined;
  const { encounters } = source.json<{ encounters: Entry[] }>('files/fielddata/encountdata/gs_enc_data.json');
  const rows = /sSwarmMapLUT\[[^=]*= \{([\s\S]*?)\n\};/.exec(source.text('src/swarm.c'))?.[1] ?? '';
  const places = [...rows.matchAll(/\{ (MAP_\w+),\s*(\d) \}/g)].flatMap((m): SwarmPlace[] => {
    const { mapId, section, bank } = place(m[1] ?? '');
    // 0, en la hierba; 1, en el agua; 2, pescando.
    const method = (['land', 'water', 'fishing'] as const)[Number(m[2])] ?? 'land';
    const entry = encounters.find((e) => e.map === bank);
    const species = entry && swarmSpecies(entry, method);
    return mapId && species ? [{ mapId, method, section, species }] : [];
  });
  return { flag: SWARMS.flag, variable: SWARMS.variable, places };
};

/** Las tablas de cada banco de encuentros, por su código (`R29`). */
export const readEncounters = (source: HeartGoldSource): ReadonlyMap<string, readonly EncounterTable[]> => {
  const { encounters } = source.json<{ encounters: Entry[] }>('files/fielddata/encountdata/gs_enc_data.json');
  const exclusive = exclusives(encounters);
  return new Map(encounters.map((e) => [e.map, tablesOf(e, exclusive)]));
};
