import type { PlayerState } from '../player/PlayerState';
import type { RandomSource } from '../services/RandomSource';
import type { EncounterTable } from '../world/WorldMap';

/** Cuándo vale algo de la radio. Todo lo que se diga tiene que cumplirse. */
export interface RadioWhen {
  readonly flags?: readonly string[];
  readonly unless?: readonly string[];
  /** Esa variable vale entre esos dos números. */
  readonly range?: { readonly variable: string; readonly from: number; readonly to: number };
  /** Medallas que hay que tener, por lo menos. */
  readonly badges?: number;
  /** Se lleva ese objeto. */
  readonly item?: string;
  /** O no se lleva este. */
  readonly lacks?: string;
  /** Días de la semana (0, domingo). */
  readonly days?: readonly number[];
  /** Solo en esos mapas. */
  readonly maps?: readonly string[];
  /** Solo con esos diales o en esas emisoras. */
  readonly dials?: readonly string[];
  readonly stations?: readonly string[];
}

/** Algo que se dice (clave de texto). */
export interface RadioLine {
  readonly text: string;
  readonly when?: RadioWhen;
  /** La bandera que se pone al oírlo. */
  readonly sets?: string;
  /** Su primer hueco: el texto de la lista que dice esa variable. */
  readonly fill?: { readonly variable: string; readonly texts: readonly string[] };
}

/** Un sitio del que se puede hablar, con los Pokémon que salen en él. */
export interface RadioPlace {
  /** Su zona de la región. */
  readonly section: string;
  readonly species: readonly string[];
  readonly when?: RadioWhen;
}

/** Un trozo de un programa. */
export type RadioPart =
  /** `count` cosas distintas, al azar entre las que valen. */
  | { readonly kind: 'say'; readonly lines: readonly RadioLine[]; readonly count: number }
  /** Dónde se han visto Pokémon: `seen` (huecos 1, el sitio, y 2, la especie) y lo que se comenta (`remark`: la especie en el 2 y dos frases en `slots`). */
  | { readonly kind: 'sightings'; /** El aviso de la aparición masiva de hoy. */ readonly swarm?: string; readonly count: number; readonly places: readonly RadioPlace[]; readonly seen: string; readonly remark: string; readonly phrases: readonly [readonly string[], readonly string[]]; readonly slots: readonly [number, number] };

/** Lo que suena en un programa: la primera que valga, y de ella una al azar. */
export interface RadioSong {
  readonly songs: readonly string[];
  readonly when?: RadioWhen;
}

/** Un programa. */
export interface RadioProgram {
  /** Claves de texto de su título y de quien lo lleva. */
  readonly title: string;
  readonly host?: string;
  readonly music: readonly RadioSong[];
  readonly parts: readonly RadioPart[];
  /** La despedida, que va con la sintonía. */
  readonly closing?: string;
  /** Tras él van los anuncios. */
  readonly ads?: boolean;
  /** Al repetirse no vuelve a presentarse: se queda en su última parte. */
  readonly loopsLast?: boolean;
}

/** Una emisora: sus programas, que se turnan cada hora. `at`: su sitio en el dial; sin él, se coge en todo el dial. */
export interface RadioStation {
  readonly programs: readonly string[];
  readonly at?: number;
}

/** Lo que cambia la música de la radio mientras se anda con ella puesta. */
export interface RadioEffect {
  /** Más o menos salvajes, como las flautas. */
  readonly rate?: 'up' | 'down';
  /** Cambia los salvajes de la hierba por los de esa emisión (`EncounterTable.broadcasts`). */
  readonly broadcast?: string;
  /** Su número para los guiones (`radio.playing`). */
  readonly code?: number;
}

/** La radio de un juego. Sin ella, no hay. */
export interface RadioConfig {
  /** Se tiene la radio. */
  readonly flag: string;
  /** Las banderas de las medallas que cuentan para `RadioWhen.badges`. */
  readonly badges: readonly string[];
  /** Hasta dónde llega el dial. */
  readonly length: number;
  /** Qué emisoras se cogen: vale el primero que se cumpla. */
  readonly dials: readonly { readonly id: string; readonly stations: readonly string[]; readonly when?: RadioWhen }[];
  readonly stations: Readonly<Record<string, RadioStation>>;
  readonly programs: Readonly<Record<string, RadioProgram>>;
  /** Los anuncios, con su título. */
  readonly ads: { readonly title: string; readonly lines: readonly RadioLine[] };
  readonly jingle: string;
  /** Por canción. */
  readonly effects: Readonly<Record<string, RadioEffect>>;
  /** Variables que cambian cada día por un número al azar menor que `count`, distinto del de ayer. */
  readonly daily: readonly { readonly variable: string; readonly count: number }[];
}

/** Lo que se mira para saber qué se oye. */
export interface RadioMoment {
  readonly player: PlayerState;
  readonly map: string;
  /** El día de la semana y la hora. */
  readonly day: number;
  readonly hour: number;
  readonly dial?: string;
  readonly station?: string;
}

/** Cómo de bien se coge una emisora. */
export type RadioSignal = 'clear' | 'weak';

/** ¿Se cumple la condición? Sin ella, siempre. */
export const radioConditionMet = (radio: RadioConfig, when: RadioWhen | undefined, { player, map, day, dial, station }: RadioMoment): boolean => {
  if (!when) return true;
  const { flags, unless, range, badges, item, lacks, days, maps, dials, stations } = when;
  // La partida: banderas, una variable, medallas y mochila.
  if (flags && !flags.every((f) => player.hasFlag(f))) return false;
  if (unless?.some((f) => player.hasFlag(f))) return false;
  if (range && (player.getVar(range.variable) < range.from || player.getVar(range.variable) > range.to)) return false;
  if (badges !== undefined && radio.badges.filter((f) => player.hasFlag(f)).length < badges) return false;
  if (item && player.inventory.quantityOf(item as never) === 0) return false;
  if (lacks && player.inventory.quantityOf(lacks as never) > 0) return false;
  // Y dónde y cuándo se escucha.
  if (days && !days.includes(day)) return false;
  if (maps && !maps.includes(map)) return false;
  if (dials && !dials.includes(dial ?? '')) return false;
  return !stations || stations.includes(station ?? '');
};

/** El dial de donde está el jugador. Sin ninguno, no llega nada. */
export const radioDial = (radio: RadioConfig, moment: RadioMoment): { readonly id: string; readonly stations: readonly string[] } =>
  radio.dials.find((d) => radioConditionMet(radio, d.when, moment)) ?? { id: '', stations: [] };

/** La emisora que se coge en ese punto del dial: limpia si es el suyo y con ruido si es el de al lado. */
export const tunedStation = (radio: RadioConfig, stations: readonly string[], at: number): { readonly id: string; readonly signal: RadioSignal } | null => {
  let weak: string | null = null;
  for (const id of stations) {
    const place = radio.stations[id]?.at;
    const far = place === undefined ? 0 : Math.abs(place - at);
    if (far === 0) return { id, signal: 'clear' };
    if (far === 1) weak ??= id;
  }
  return weak === null ? null : { id: weak, signal: 'weak' };
};

/** El programa que echa ahora una emisora: cambia cada hora (`RadioShow_TranslateStationID`). */
export const programOnAir = (radio: RadioConfig, station: string, hour: number): string | null => {
  const programs = radio.stations[station]?.programs ?? [];
  return programs[hour % Math.max(1, programs.length)] ?? null;
};

/** `count` cosas distintas de una lista, al azar. Si no hay tantas, todas. */
export const pickSome = <T>(from: readonly T[], count: number, random: RandomSource): T[] => {
  const left = [...from];
  const out: T[] = [];
  while (out.length < count && left.length > 0) out.push(...left.splice(random.nextInt(left.length), 1));
  return out;
};

/** Ruido en un texto (`String_RadioAddStatic`): cada letra se pierde `level` de cada 101 veces. */
export const addStatic = (text: string, level: number, random: RandomSource): string => [...text].map((c) => (c !== ' ' && random.nextInt(101) < level ? '.' : c)).join('');

/** Lo que hace la canción de la radio que suena, si hace algo. */
export const radioEffect = (radio: RadioConfig | undefined, song: string | null): RadioEffect | null => (song === null ? null : radio?.effects[song] ?? null);

/** Cambia los salvajes de una tabla por los de una emisión. */
export const withBroadcast = (table: EncounterTable, broadcast: string | null | undefined): EncounterTable => {
  const swaps = broadcast ? table.broadcasts?.[broadcast] : undefined;
  return swaps ? { ...table, slots: table.slots.map((slot, i) => (swaps[i] ? { ...slot, speciesId: swaps[i] } : slot)) } : table;
};

/** Lo que cambia en la radio con los días. */
export const radioDaysPassed = (player: PlayerState, radio: RadioConfig, random: RandomSource): PlayerState => radio.daily.reduce((p, { variable, count }) => {
  // Si sale el mismo de ayer, vale el siguiente.
  const next = random.nextInt(count);
  return p.setVar(variable, next === p.getVar(variable) ? (next + 1) % count : next);
}, player);
