import type { BattlerRef } from '../../../battle/BattleTypes';
import type { Move } from '../../../pokemon/Move';
import type { PokemonType } from '../../../pokemon/PokemonType';
import { trait, type AiMind } from './AiMind';

/**
 * battle_ai_field_statuses.c: a quién le viene bien cada clima y cada campo (FIELD_EFFECT_POSITIVE = 1, NEUTRAL = 0,
 * NEGATIVE = -1).
 */
const LIGHT_MOVES = ['solar_beam', 'morning_sun', 'synthesis', 'moonlight', 'growth'];
const WEATHER_ABILITIES: Readonly<Record<string, readonly string[]>> = {
  sun: ['chlorophyll', 'flower_gift', 'forecast', 'harvest', 'leaf_guard', 'orichalcum_pulse', 'protosynthesis', 'solar_power'],
  rain: ['dry_skin', 'forecast', 'hydration', 'rain_dish', 'swift_swim'],
  sandstorm: ['sand_force', 'sand_rush', 'sand_veil'],
  hail: ['ice_body', 'ice_face', 'snow_cloak', 'slush_rush'],
  snow: ['ice_body', 'ice_face', 'snow_cloak', 'slush_rush'],
};
const TERRAIN_ABILITIES: Readonly<Record<string, readonly string[]>> = {
  electric: ['hadron_engine', 'quark_drive', 'surge_surfer'], grassy: ['grass_pelt'], misty: [], psychic: [],
};

/** Cuánto le conviene ese campo a un combatiente (battle_ai_field_statuses.c): positivo, le viene bien. */
const terrainBenefit = (mind: AiMind, ref: BattlerRef, what: string): number => {
  const ability = mind.ability(ref);
  const grounded = mind.grounded(ref);
  const boosts = (r: BattlerRef): boolean => mind.any(r, (m) => m.effect.kind === 'terrain_boost' && m.effect.params?.['terrain'] === what);
  if (TERRAIN_ABILITIES[what]!.includes(ability) || boosts(ref)) return 1;
  const sleeps = mind.mon(ref).status.kind === 'sleep' || mind.view.num(ref, 'yawn') > 0 || mind.foes.some((f) => mind.hasStatusMove(f, 'sleep'));
  if ((what === 'electric' || what === 'misty') && mind.foes.some((f) => mind.hasEffect(f, 'rest') && mind.grounded(f))) return 1;
  if (grounded) {
    if (what === 'electric' && (sleeps || mind.hasDamagingType(ref, 'electric'))) return 1;
    if (what === 'grassy' && (mind.hasDamagingType(ref, 'grass') || mind.foes.some((f) => mind.hasEffect(f, 'earthquake', 'magnitude')))) return 1;
    if (what === 'misty' && (sleeps || mind.foes.some((f) => mind.hasDamagingType(f, 'dragon')))) return 1;
    if (what === 'psychic' && (mind.hasDamagingType(ref, 'psychic') || mind.foes.some((f) => ['gale_wings', 'triage', 'prankster'].includes(mind.ability(f))))) return 1;
  }
  if (what === 'psychic' && ['gale_wings', 'triage', 'prankster'].includes(ability)) return -1;
  return mind.foes.some(boosts) ? -1 : 0;
};

/** Cuánto le conviene ese clima a un combatiente (battle_ai_field_statuses.c): positivo, le viene bien. */
const weatherBenefit = (mind: AiMind, ref: BattlerRef, what: string): number => {
  const ability = mind.ability(ref);
  const umbrella = mind.item(ref) === 'utility_umbrella';
  const foe = mind.foes[0];
  const light = mind.hasEffect(ref, ...LIGHT_MOVES);
  const likes = WEATHER_ABILITIES[what]?.includes(ability) === true || mind.hasEffect(ref, 'weather_ball');
  switch (what) {
    case 'sun':
      if (umbrella) return ability === 'protosynthesis' ? 1 : 0;
      if (likes || light || mind.hasDamagingType(ref, 'fire') || mind.hasEffect(ref, 'hydro_steam')) return 1;
      return mind.any(ref, (m) => trait(m, 'accuracy50InSun')) || mind.hasDamagingType(ref, 'water') || ability === 'dry_skin' ? -1 : 0;
    case 'rain':
      if (umbrella) return 0;
      if (likes || mind.hasDamagingType(ref, 'water') || mind.any(ref, (m) => trait(m, 'alwaysHitsInRain') || m.id === 'electro_shot')) return 1;
      return light || mind.hasDamagingType(ref, 'fire') || (foe && mind.any(foe, (m) => trait(m, 'alwaysHitsInRain'))) ? -1 : 0;
    case 'sandstorm': {
      const immune = (r: BattlerRef): boolean => mind.item(r) === 'safety_goggles' || mind.types(r).some((t: PokemonType) => ['rock', 'ground', 'steel'].includes(t));
      if (likes || mind.types(ref).includes('rock')) return 1;
      if (!immune(ref)) return -1;
      return foe && !immune(foe) && !WEATHER_ABILITIES['sandstorm']!.includes(mind.ability(foe)) ? 1 : 0;
    }
    case 'hail':
    case 'snow':
      if (likes || mind.types(ref).includes('ice') || mind.any(ref, (m) => trait(m, 'alwaysHitsInHailSnow')) || mind.sideHasEffect(ref, 'aurora_veil')) return 1;
      if (what === 'hail' && mind.item(ref) !== 'safety_goggles') return -1;
      return light || (foe && mind.any(foe, (m) => trait(m, 'alwaysHitsInHailSnow'))) ? -1 : 0;
    default:
      return 0;
  }
};

/** Lo que gana el lado de la IA con ese clima o campo: basta con que le venga bien a uno de los dos. */
export const fieldBenefit = (mind: AiMind, what: string): number => {
  const terrain = what in TERRAIN_ABILITIES;
  if (!terrain && ['harsh_sun', 'heavy_rain', 'strong_winds'].includes(mind.view.weather.weather)) return 0;
  const results = [mind.me, ...(mind.ally ? [mind.ally] : [])].map((r) => (terrain ? terrainBenefit : weatherBenefit)(mind, r, what));
  return results.includes(1) ? 1 : results.includes(-1) ? -1 : 0;
};

/** CalcWeatherScore. `veil`: si además podría poner Velo Aurora. */
export const weatherScore = (mind: AiMind, move: Move, foe: BattlerRef, veil: boolean): number => {
  const what = String(move.effect.params?.['weatherType'] ?? '');
  if (mind.view.weather.weather === what || fieldBenefit(mind, what) <= 0) return 0;
  const rock: Readonly<Record<string, string>> = { rain: 'damp_rock', sun: 'heat_rock', sandstorm: 'smooth_rock', hail: 'icy_rock', snow: 'icy_rock' };
  let score = 2;
  if (mind.sideHasEffect(mind.me, 'weather_ball')) score += 1;
  if (mind.item(mind.me) === rock[what]) score += 1;
  if ((what === 'hail' || what === 'snow') && mind.sideHasEffect(mind.me, 'aurora_veil') && veil) score += 3;
  if (what === 'sun') {
    if (mind.foes.some((f) => mind.hasDamagingType(f, 'water'))) score += 1;
    if (mind.foes.some((f) => mind.any(f, (m) => trait(m, 'accuracy50InSun')))) score += 1;
  } else {
    if (mind.hasEffect(foe, 'morning_sun', 'synthesis', 'moonlight', ...(what === 'rain' ? ['solar_beam'] : []))) score += 1;
    if (what === 'rain' && mind.foes.some((f) => mind.hasDamagingType(f, 'fire'))) score += 1;
  }
  return score;
};
