import type { PlayerState } from '../player/PlayerState';
import type { PokemonData } from '../pokemon/PokemonInstance';
import type { RandomSource } from '../services/RandomSource';
import type { EncounterTime } from './EncounterRules';
import type { EncounterMethod, EncounterTable } from './WorldMap';

/**
 * Lo que el Pokémon que va en cabeza cambia fuera del combate (wild_encounter.c, ow_abilities.c): cuántos encuentros hay, de
 * qué tipo y de qué nivel, y la naturaleza, el sexo y el objeto de los salvajes. Reglas de la configuración de expansion.
 */

/** Datos del mundo que miran las reglas de los encuentros. */
export interface EncounterContext {
  /** Los primeros pasos tras llegar a un mapa o acabar un combate no dan encuentros (sWildEncounterImmunitySteps). */
  readonly immune?: boolean;
  /** Se acaba de pisar otro tipo de casilla: un 40 % de las veces no se comprueba (AllowWildCheckOnNewMetatile). */
  readonly newTile?: boolean;
  /** Flauta Blanca o Negra tocada en este mapa (ApplyFluteEncounterRateMod). */
  readonly flute?: 'up' | 'down' | null;
  /** La emisión de la radio que cambia los salvajes (`EncounterTable.broadcasts`). */
  readonly broadcast?: string | null;
  /** Clima del mapa (Velo Arena y Manto Níveo). */
  readonly weather?: string | null;
  /** Efecto del objeto que lleva el primero (Amuleto: HOLD_EFFECT_REPEL). */
  readonly leadHoldEffect?: string | null;
  /** Tipos de una especie, para las habilidades que atraen un tipo. */
  readonly typesOf?: (speciesId: string) => readonly string[];
  /** La hora de las tablas (`encounters.byTime`). */
  readonly time?: EncounterTime | null;
  /** Sin encuentros al azar en este paso (`encounters.random` apagado o su flag). */
  readonly disabled?: boolean;
  /** Golpe Roca no mira la habilidad para la tasa (WildEncounterCheck con ignoreAbility). */
  readonly ignoreAbility?: boolean;
}

/** Las flags de las flautas del juego -> `EncounterContext.flute`. */
export const fluteOf = (player: PlayerState, flags: { readonly up: string; readonly down: string } | undefined): 'up' | 'down' | null =>
  !flags ? null : player.hasFlag(flags.up) ? 'up' : player.hasFlag(flags.down) ? 'down' : null;

/** El primero del equipo, si no es un huevo. */
export const leadPokemon = (player: PlayerState): PokemonData | null => {
  const lead = player.data.party[0];
  return lead && !lead.isEgg ? lead : null;
};

/** El nivel que mira el Repelente: el primero que no sea huevo, aunque esté debilitado (I_REPEL_INCLUDE_FAINTED). */
export const repelLevel = (player: PlayerState): number | null =>
  player.data.repelStepsLeft > 0 && player.data.lastSpray !== 'lure' ? player.data.party.find((p) => !p.isEgg)?.level ?? null : null;

/** LURE_STEP_COUNT: hay un cebo echado. */
export const lureActive = (player: PlayerState): boolean => player.data.repelStepsLeft > 0 && player.data.lastSpray === 'lure';

const HALVE: ReadonlySet<string> = new Set(['stench', 'white_smoke', 'quick_feet', 'infiltrator']);
const DOUBLE: ReadonlySet<string> = new Set(['illuminate', 'arena_trap', 'no_guard']);
const HALVE_IN_WEATHER: Readonly<Record<string, string>> = { sand_veil: 'sandstorm', snow_cloak: 'snow' };

/** WildEncounterCheck: la tasa con la flauta, el Amuleto y la habilidad del primero. */
export const leadEncounterRate = (rate: number, player: PlayerState, context: EncounterContext): number => {
  let out = rate;
  if (context.flute === 'up') out += Math.floor(out / 2);
  else if (context.flute === 'down') out = Math.floor(out / 2);
  if (context.leadHoldEffect === 'repel') out = Math.floor((out * 2) / 3);
  if (lureActive(player)) out *= 2;
  const ability = context.ignoreAbility ? '' : String(leadPokemon(player)?.abilityId ?? '');
  if (HALVE.has(ability) || (HALVE_IN_WEATHER[ability] !== undefined && HALVE_IN_WEATHER[ability] === context.weather)) out = Math.floor(out / 2);
  else if (DOUBLE.has(ability)) out *= 2;
  return out;
};

/** Habilidades que atraen un tipo la mitad de las veces, en el orden de TryGenerateWildMon. */
const ATTRACTS: readonly (readonly [string, string])[] = [
  ['magnet_pull', 'steel'], ['static', 'electric'], ['lightning_rod', 'electric'], ['flash_fire', 'fire'], ['harvest', 'grass'], ['storm_drain', 'water'],
];

/** TryGetAbilityInfluencedWildMonIndex: en hierba y agua, uno de los de su tipo (si los hay y no lo son todos). */
export const attractedSlot = (player: PlayerState, table: EncounterTable, method: EncounterMethod, context: EncounterContext, random: RandomSource): EncounterTable['slots'][number] | null => {
  if (method !== 'land' && method !== 'water') return null;
  const lead = leadPokemon(player);
  const type = ATTRACTS.find(([ability]) => ability === String(lead?.abilityId))?.[1];
  if (!type || !context.typesOf || random.nextInt(2) !== 0) return null;
  const valid = table.slots.filter((s) => context.typesOf!(String(s.speciesId)).includes(type));
  return valid.length === 0 || valid.length === table.slots.length ? null : valid[random.nextInt(valid.length)] ?? null;
};

/** ChooseWildMonLevel: con Entusiasmo, Espíritu Vital o Presión, la mitad de las veces el nivel más alto. */
export const wildLevel = (player: PlayerState, min: number, max: number, random: RandomSource): number => {
  const low = Math.min(min, max);
  const high = Math.max(min, max);
  let roll = high > low ? random.nextInt(high - low + 1) : 0;
  if (['hustle', 'vital_spirit', 'pressure'].includes(String(leadPokemon(player)?.abilityId))) {
    if (random.nextInt(2) === 0) return high;
    if (roll > 0) roll--;
  }
  return low + roll;
};

/** IsAbilityAllowingEncounter: Vista Lince e Intimidación espantan la mitad de las veces a los de 5 niveles menos. */
export const scaresAway = (player: PlayerState, level: number, random: RandomSource): boolean => {
  const lead = leadPokemon(player);
  return !!lead && ['keen_eye', 'intimidate'].includes(String(lead.abilityId)) && lead.level > 5 && level <= lead.level - 5 && random.nextInt(2) === 0;
};

/** De dónde sale el salvaje (GeneratedMonOrigin). */
export type WildOrigin = 'wild' | 'static' | 'roamer';

/** GetSynchronizedNature (Sincronía, OW_SYNCHRONIZE_NATURE de la 8.ª generación): los salvajes al azar, con su naturaleza. */
export const synchronizedNature = (player: PlayerState, origin: WildOrigin): PokemonData['nature'] | null => {
  const lead = leadPokemon(player);
  return lead && String(lead.abilityId) === 'synchronize' && origin !== 'static' ? lead.nature : null;
};

/** GetSynchronizedGender (Gran Encanto): dos de cada tres veces, del sexo contrario. */
export const synchronizedGender = (player: PlayerState, origin: WildOrigin, random: RandomSource): 'male' | 'female' | null => {
  const lead = leadPokemon(player);
  if (!lead || String(lead.abilityId) !== 'cute_charm' || origin === 'roamer' || random.nextInt(3) === 0) return null;
  return lead.gender === 'female' ? 'male' : 'female';
};

/**
 * SetWildMonHeldItem: el objeto que lleva un salvaje (50 % el corriente, 5 % el raro; con Ojo Compuesto o Afortunado en
 * cabeza, 60 % y 20 %). Si los dos son el mismo, siempre.
 */
export const wildHeldItem = (items: { readonly common?: string; readonly rare?: string } | undefined, player: PlayerState, random: RandomSource): string | null => {
  const roll = random.nextInt(100);
  if (!items) return null;
  if (items.common && items.common === items.rare) return items.common;
  const boosted = ['compound_eyes', 'super_luck'].includes(String(leadPokemon(player)?.abilityId));
  if (roll < (boosted ? 20 : 45)) return null;
  return (roll < (boosted ? 80 : 95) ? items.common : items.rare) ?? null;
};
