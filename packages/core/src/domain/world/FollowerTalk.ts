import type { PokemonData } from '../pokemon/PokemonInstance';
import type { Direction } from './Direction';
import type { Emote } from '../scripting/Movement';

/**
 * Lo que hace el Pokémon que sigue al jugador cuando se le habla, si el juego trae sus propias escenas (follow_mon_interaction.c): unas
 * reglas miran cómo está y lo que tiene alrededor, y la primera que se cumple dice qué escena sale. Con ella cambian su ánimo y su
 * amistad, y a veces da algo.
 */
export interface FollowerTalkData {
  /** Las reglas, en el orden en que se miran: unas en todas partes, las de la zona del mapa (MAPSEC_*) y las demás. */
  readonly first: readonly FollowerTalkRule[];
  readonly zones: Readonly<Record<string, readonly FollowerTalkRule[]>>;
  readonly rest: readonly FollowerTalkRule[];
  readonly scenes: Readonly<Record<string, FollowerScene>>;
  /** Los gestos que se hacen en las escenas. */
  readonly moves: Readonly<Record<string, readonly FollowerGesture[]>>;
  /** Lo que tiene cada especie (`species` de las reglas): un número de 0 a 255. */
  readonly traits: Readonly<Record<string, number>>;
  /** Qué es cada objeto (`held` de las reglas), si no basta con su bolsillo. */
  readonly kinds?: Readonly<Record<string, string>>;
  /** Lo que suena al recibir una hoja brillante, y la flag que se pone. */
  readonly fanfare?: string;
  readonly tokenFlag?: string;
}

/** Desde cuánto y hasta cuánto, los dos incluidos. */
export type Range = readonly [least: number, most: number];

/** Una regla: qué escena sale y lo que hace falta. Lo que no lleva, da igual. */
export interface FollowerTalkRule {
  readonly scene: number;
  /** Cuántas veces de cada cien se mira siquiera. */
  readonly chance: number;
  readonly flag?: string;
  /** Lo que lleva: algo (`any`), nada (`none`) o un objeto de esa clase (`FollowerTalkData.kinds`; si no, su bolsillo). */
  readonly held?: string;
  /** Los PS que le quedan, en tanto por ciento. */
  readonly hp?: Range;
  readonly statuses?: readonly string[];
  readonly natures?: readonly string[];
  readonly gender?: 'male' | 'other';
  readonly type?: string;
  readonly friendship?: Range;
  readonly mood?: Range;
  /** Lo que tiene su especie (`FollowerTalkData.traits`). */
  readonly trait?: Range;
  /** En cuál de las competiciones es mejor, por su lugar en `ATHLETIC_STAT`. */
  readonly best?: number;
  /** Le falta la hoja brillante de ese número (del 1 al 5). */
  readonly lacksToken?: number;
  readonly map?: string;
  readonly weathers?: readonly string[];
  /** Entre qué horas, en punto; la última no entra. */
  readonly hours?: Range;
  /** La casilla que pisa, y si en ella salen salvajes. */
  readonly behaviors?: readonly string[];
  readonly wild?: boolean;
  readonly facing?: Direction;
  /** Cuánta gente hay junto al jugador, y cuántos objetos escondidos quedan en el mapa. */
  readonly near?: Range;
  readonly hidden?: Range;
}

/** Una escena: lo que hace, por pasos, y lo que pasa al acabar. */
export interface FollowerScene {
  readonly steps: readonly FollowerSceneStep[];
  /** El último texto pregunta: qué escena sigue si se dice que sí y si se dice que no. */
  readonly ask?: { readonly yes?: number; readonly no?: number };
  /** Lo que le cambian la amistad y el ánimo. */
  readonly friendship?: number;
  readonly mood?: number;
  /** Lo que da: un accesorio, por su número, o una hoja brillante (del 1 al 5). */
  readonly accessory?: number;
  readonly token?: number;
}

/** Un paso de una escena: el gesto, el bocadillo, lo que se dice y cuánto se espera (en fotogramas). */
export interface FollowerSceneStep {
  readonly move?: number;
  readonly emote?: Emote;
  /** La clave de su texto. */
  readonly text?: string;
  /** Lo que suena en los momentos del gesto que lo piden: un sonido o su grito. */
  readonly sound?: string | { readonly cry: true };
  readonly wait?: number;
}

/** Un momento de un gesto: hacia dónde se gira, cuánto se mueve (en puntos) y cuánto dura. */
export interface FollowerGesture {
  readonly face?: Direction;
  readonly x: number;
  readonly y: number;
  readonly frames: number;
  readonly sound?: true;
}

/** Lo que miran las reglas. */
export interface FollowerTalkSituation {
  readonly mon: PokemonData;
  readonly types: readonly string[];
  readonly mood: number;
  /** Qué clase de objeto lleva, o `null`. */
  readonly held: string | null;
  readonly best: number;
  readonly map: string;
  readonly zone: string | null;
  readonly weather: string;
  readonly hour: number;
  readonly behavior: string | null;
  readonly wild: boolean;
  readonly facing: Direction;
  readonly near: number;
  readonly hidden: number;
  readonly hasFlag: (flag: string) => boolean;
}

/** Está dentro. Sin límites, siempre. */
const within = (range: Range | undefined, value: number): boolean => !range || (value >= range[0] && value <= range[1]);
/** Es uno de ellos. Sin lista, siempre. */
const among = (list: readonly string[] | undefined, value: string | null): boolean => !list || (value !== null && list.includes(value));

/** ¿Se cumple? (FollowMonRule_Matches). El tanto por ciento se tira aparte. */
const holds = (rule: FollowerTalkRule, s: FollowerTalkSituation, traits: Readonly<Record<string, number>>): boolean => {
  const { mon } = s;
  // Cómo está.
  if (!within(rule.hp, Math.floor((mon.currentHp * 100) / Math.max(1, mon.stats.hp)))) return false;
  if (!among(rule.statuses, mon.status.kind) || !among(rule.natures, mon.nature)) return false;
  if (rule.gender && (rule.gender === 'male') !== (mon.gender === 'male')) return false;
  if (rule.type && !s.types.includes(rule.type)) return false;
  if (!within(rule.friendship, mon.friendship) || !within(rule.mood, s.mood)) return false;
  if (rule.held && rule.held !== (s.held ?? 'none') && !(rule.held === 'any' && s.held)) return false;
  // Lo que tiene su especie: la que no está en la tabla no cumple ninguna.
  if (rule.trait && !within(rule.trait, traits[mon.speciesId] ?? -1)) return false;
  if (rule.best !== undefined && rule.best !== s.best) return false;
  // En el original se mira el mismo bit cinco veces: basta con que le falte esa.
  if (rule.lacksToken && mon.tokens?.includes(rule.lacksToken)) return false;
  // Dónde está.
  if (rule.flag !== undefined && !s.hasFlag(rule.flag)) return false;
  if (rule.map !== undefined && rule.map !== s.map) return false;
  if (!among(rule.weathers, s.weather) || !among(rule.behaviors, s.behavior)) return false;
  if (rule.hours && !within([rule.hours[0], rule.hours[1] - 1], s.hour)) return false;
  if (rule.wild !== undefined && rule.wild !== s.wild) return false;
  if (rule.facing && rule.facing !== s.facing) return false;
  return within(rule.near, s.near) && within(rule.hidden, s.hidden);
};

/** Qué escena sale (FollowMon_SelectInteraction), o `null` si ninguna regla se cumple. `random(n)`: de 0 a n - 1. */
export const pickScene = (data: FollowerTalkData, s: FollowerTalkSituation, random: (n: number) => number): FollowerScene | null => {
  const rules = [...data.first, ...(data.zones[s.zone ?? ''] ?? []), ...data.rest];
  const found = rules.find((rule) => random(100) < rule.chance && holds(rule, s, data.traits));
  return (found && data.scenes[found.scene]) ?? null;
};

/** Los topes del ánimo. */
export const MAX_MOOD = 127;
/** El ánimo tras un cambio (FollowMonMood_Add). */
export const changedMood = (mood: number, by: number): number => Math.max(-MAX_MOOD, Math.min(MAX_MOOD, mood + by));
/** El ánimo tras un paso: poco a poco se le pasa (FollowMonMood_MoveTowardsNeutral). */
export const calmerMood = (mood: number): number => mood - Math.sign(mood);

/** Cuántas hojas brillantes hay. */
export const TOKENS = 5;
/** Las hojas de un Pokémon: de 0 a 5, y una más con la corona (MonGetShinyLeafCount). */
export const tokenCount = (mon: Pick<PokemonData, 'tokens' | 'crown'>): number => {
  const count = mon.tokens?.length ?? 0;
  return count === TOKENS && mon.crown ? TOKENS + 1 : count;
};
