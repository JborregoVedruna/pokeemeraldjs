import type { Weather } from '../battle/Weather';
import type { ItemId } from '../items/Item';
import { calculateStats } from '../mechanics/StatCalculator';
import type { AbilityId } from './Ability';
import type { PokemonData } from './PokemonInstance';
import type { SpeciesId, Species } from './Species';

/**
 * Cambios de forma de pokeemerald-expansion leídos de `Species.formChanges`
 * (src/data/pokemon/form_change_tables.h) y la letra de Unown (GET_UNOWN_LETTER).
 */

/** Climas de combate que cubre cada máscara B_WEATHER_* de las tablas de cambio de forma. */
const WEATHER_MASKS: Readonly<Record<string, readonly Weather[]>> = {
  B_WEATHER_NONE: ['none'],
  B_WEATHER_SUN: ['sun', 'harsh_sun'],
  B_WEATHER_SUN_PRIMAL: ['harsh_sun'],
  B_WEATHER_RAIN: ['rain', 'heavy_rain'],
  B_WEATHER_RAIN_PRIMAL: ['heavy_rain'],
  B_WEATHER_SANDSTORM: ['sandstorm'],
  B_WEATHER_HAIL: ['hail'],
  B_WEATHER_SNOW: ['snow'],
  B_WEATHER_ICY_ANY: ['hail', 'snow'],
  B_WEATHER_FOG: ['fog'],
  B_WEATHER_STRONG_WINDS: ['strong_winds'],
};

/** ¿El clima entra en la máscara? Admite `A | B` y la negación `~A` / `~(A | B)`. */
export const weatherMatches = (mask: string, weather: Weather): boolean => {
  const text = mask.trim();
  if (text.startsWith('~')) return !weatherMatches(text.slice(1), weather);
  const inner = text.replace(/^\((.*)\)$/s, '$1');
  return inner.split('|').some((term) => (WEATHER_MASKS[term.trim()] ?? []).includes(weather));
};

const constId = (constant: string, prefix: string): string => constant.replace(new RegExp(`^${prefix}`), '').toLowerCase();

/**
 * FORM_CHANGE_BATTLE_WEATHER (Predicción de Castform, Don Floral de Cherrim): la forma que toca con
 * este clima, o null si la especie no cambia con el clima o no tiene la habilidad que lo exige.
 */
export const battleWeatherForm = (species: Species, weather: Weather, abilityId: AbilityId | string): SpeciesId | null => {
  for (const change of species.formChanges ?? []) {
    if (change.method !== 'battle_weather') continue;
    const [mask = '', ability] = change.args ?? [];
    if (ability && constId(ability, 'ABILITY_') !== abilityId) continue;
    if (weatherMatches(mask, weather)) return change.into;
  }
  return null;
};

/** Forma a la que vuelve al retirarse, debilitarse o acabar el combate (FORM_CHANGE_BATTLE_SWITCH_OUT, FAINT, END_BATTLE). */
export const revertedForm = (species: Species, moment: 'battle_switch_out' | 'faint' | 'end_battle'): SpeciesId | null =>
  (species.formChanges ?? []).find((c) => c.method === moment && c.into !== species.id)?.into ?? null;

/**
 * FORM_CHANGE_ITEM_USE: forma en la que cambia al usar el objeto desde la MOCHILA (el Meteorito con Deoxys).
 * Solo los cambios que no piden más condiciones que el propio objeto.
 */
export const itemUseForm = (species: Species, itemId: ItemId | string): SpeciesId | null => {
  const constant = `ITEM_${String(itemId).toUpperCase()}`;
  return (species.formChanges ?? []).find((c) => c.method === 'item_use' && c.args?.length === 1 && c.args[0] === constant)?.into ?? null;
};

/** ¿Algún Pokémon de la especie cambia de forma con este objeto? */
export const changesFormWithItem = (species: Species, itemId: ItemId | string): boolean => itemUseForm(species, itemId) !== null;

/**
 * El Pokémon con la forma nueva: misma naturaleza, IV, EV y nivel, con las estadísticas de la forma
 * (los PS que le faltaban se conservan) y la habilidad que ocupa el mismo hueco en la forma nueva.
 */
export const withForm = (mon: PokemonData, from: Species, to: Species): PokemonData => {
  const stats = calculateStats(to.baseStats, mon.ivs, mon.evs, mon.level, mon.nature, to.id === 'shedinja');
  const missing = mon.stats.hp - mon.currentHp;
  const slot = from.abilities.indexOf(mon.abilityId);
  const abilityId =
    slot >= 0 ? to.abilities[slot] ?? to.abilities[0] ?? mon.abilityId
      : mon.abilityId === from.hiddenAbility ? to.hiddenAbility ?? mon.abilityId
        : mon.abilityId;
  return { ...mon, speciesId: to.id, stats, abilityId, currentHp: mon.currentHp <= 0 ? 0 : Math.max(1, stats.hp - missing) };
};

/** Formas de Unown (NUM_UNOWN_FORMS): A-Z, ! y ?. */
export const UNOWN_FORMS = 28;

/** GET_UNOWN_LETTER (include/pokemon.h): la letra sale de 2 bits de cada byte de la personalidad. */
export const unownLetter = (personality: number): number =>
  ((((personality & 0x03000000) >>> 18) | ((personality & 0x00030000) >>> 12) | ((personality & 0x00000300) >>> 6) | (personality & 0x00000003)) >>> 0) %
  UNOWN_FORMS;

/**
 * Especie con la que se dibuja un Pokémon (GetUnownSpeciesId): Unown sigue siendo Unown, pero su
 * aspecto es el de su letra; el resto se dibuja como su especie.
 */
/** Los sprites con los que se dibuja un Pokémon: los de hembra si los tiene y lo es (P_GENDER_DIFFERENCES). */
export const monSprites = (species: Species, mon: { readonly gender?: string }): Species['sprites'] =>
  mon.gender === 'female' && species.sprites.female ? { ...species.sprites, ...species.sprites.female } : species.sprites;

export const appearanceSpeciesId = (species: Species | undefined, speciesId: string, personality: number): string => {
  if (!species || species.id !== 'unown') return speciesId;
  const letter = unownLetter(personality);
  return letter === 0 ? speciesId : (species.forms?.[letter - 1] as string | undefined) ?? speciesId;
};

