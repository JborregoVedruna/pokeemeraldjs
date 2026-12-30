import type { PokemonType } from '../pokemon/PokemonType';
import { PERMANENT } from './BattleOpening';
import type { BattlerRef, BattleState, SideId } from './BattleTypes';

/** El menú de información del combate (config/battle_info.h). */
export interface BattleInfoConfig {
  readonly enabled: boolean;
  /** Enseña la duración alargada por un objeto también cuando la ha puesto el rival. */
  readonly accurateDuration: boolean;
  /** Los nombres de los entrenadores: nunca, solo por cable o siempre. */
  readonly trainerNames: 'never' | 'link' | 'always';
}

/** Un efecto activo: su id (textos `battle_info.<id>.name` y `.description`) y lo que le queda, si se sabe. */
export interface BattleInfoEffect {
  readonly id: string;
  readonly remaining?: number;
  readonly total?: number;
}

/** Turnos que dura lo que dura siempre lo mismo (constants/battle.h y config/battle.h). */
const BASE_TURNS = 5;
const TURNS = {
  fairyLock: 2, tailwind: 4, yawn: 2, healBlock: 5, magnetRise: 5, bide: 2, futureAttack: 3, throatChop: 2, laserFocus: 2,
  slowStart: 5, syrupBomb: 3, embargo: 5, telekinesis: 3, pledge: 4, wish: 2, perish: 3, stockpile: 3, disable: 4, uproar: 3, encore: 3,
} as const;

const WEATHERS: Readonly<Record<string, string>> = {
  rain: 'rain', heavy_rain: 'heavy_rain', sun: 'harsh_sunlight', harsh_sun: 'extremely_harsh_sunlight', sandstorm: 'sandstorm',
  hail: 'snow', snow: 'snow', fog: 'fog', strong_winds: 'strong_winds',
};
const SEMI: Readonly<Record<string, string>> = {
  STATE_UNDERGROUND: 'underground', STATE_UNDERWATER: 'submerged', STATE_ON_AIR: 'sky_high', STATE_PHANTOM_FORCE: 'concealed',
  STATE_SKY_DROP_ATTACKER: 'sky_high', STATE_SKY_DROP_TARGET: 'sky_high',
};
const NON_TYPES: Readonly<Record<string, string>> = { fire: 'g_max_wildfire', rock: 'g_max_volcalith', grass: 'g_max_vine_lash', water: 'g_max_cannonade' };

/** Dónde apunta el motor cuántos turnos iba a durar algo y quién lo puso (BattleDraft.recordDuration). */
export const durationKeys = (what: string): { readonly total: string; readonly side: string } => ({ total: `total:${what}`, side: `setBy:${what}` });

/**
 * SetRemainingDuration: un objeto alarga lo que ha puesto el rival, pero eso no se sabe hasta que pasa de los 5 turnos: se
 * enseña lo que quedaría sin él y, al llegar a ese punto, lo de verdad.
 */
const hideExtension = (remaining: number, total: number): { readonly remaining: number; readonly total: number } => {
  const extra = total - BASE_TURNS;
  if (extra <= 0) return { remaining, total: BASE_TURNS };
  if (remaining <= extra) return { remaining, total };
  return { remaining: remaining - extra, total: BASE_TURNS };
};

/**
 * Detail_BuildActiveEffectsForBattler (battle_info.c): todo lo que afecta a un combatiente, en el orden del original.
 * `speciesTypes`, los tipos de su especie (para saber si le han añadido un tercero).
 */
export const battleInfoEffects = (state: BattleState, ref: BattlerRef, config: BattleInfoConfig, speciesTypes: readonly PokemonType[]): readonly BattleInfoEffect[] => {
  const effects: BattleInfoEffect[] = [];
  const active = state.sides[ref.side].active[ref.slot];
  const mon = state.sides[ref.side].party.find((p) => p.uid === active?.pokemonUid);
  if (!active || !mon) return effects;
  const vol = active.vol ?? {};
  const num = (key: string): number => (typeof vol[key] === 'number' ? (vol[key] as number) : vol[key] !== undefined ? 1 : 0);
  const field = (key: string): number => (typeof state.field?.[key] === 'number' ? (state.field[key] as number) : 0);
  const flag = (id: string, on: unknown): void => {
    if (on) effects.push({ id });
  };
  const timer = (id: string, remaining: number, total: number): void => {
    // Lo que el combate trae puesto para siempre sale sin cuenta.
    if (remaining >= PERMANENT) flag(id, true);
    else if (remaining > 0) effects.push({ id, remaining, total });
  };
  /** Lo que un objeto puede alargar: el clima, el campo y las pantallas. */
  const extendable = (id: string, remaining: number, what: string, setter: SideId): void => {
    const total = Math.max(field(durationKeys(what).total), BASE_TURNS);
    const shown = setter === 'player' || config.accurateDuration ? { remaining, total } : hideExtension(remaining, total);
    timer(id, shown.remaining, shown.total);
  };
  const setterOf = (what: string): SideId => (state.field?.[durationKeys(what).side] === 'player' ? 'player' : 'opponent');

  const weather = WEATHERS[state.weather.weather];
  if (weather) {
    if (state.weather.turnsLeft !== null && state.weather.turnsLeft > 0) extendable(weather, state.weather.turnsLeft, 'weather', setterOf('weather'));
    else flag(weather, true);
  }
  const terrain = state.field?.['terrain'];
  if (typeof terrain === 'string' && terrain) {
    const left = field('terrainTurns');
    // Los campos del mapa no se acaban (PERMANENT_TERRAIN).
    if (left > 0 && left <= 8) extendable(`${terrain}_terrain`, left, 'terrain', setterOf('terrain'));
    else flag(`${terrain}_terrain`, true);
  }
  for (const [id, key] of [['trick_room', 'trickRoom'], ['magic_room', 'magicRoom'], ['wonder_room', 'wonderRoom'], ['gravity', 'gravity'], ['mud_sport', 'mudSport'], ['water_sport', 'waterSport']] as const) timer(id, field(key), BASE_TURNS);
  timer('fairy_lock', field('fairyLock'), TURNS.fairyLock);

  const c = state.sides[ref.side].conditions;
  for (const [id, left, what] of [['light_screen', c.lightScreenTurns, 'lightScreen'], ['reflect', c.reflectTurns, 'reflect'], ['aurora_veil', c.auroraVeilTurns ?? 0, 'auroraVeil']] as const)
    extendable(id, left, `${what}:${ref.side}`, ref.side);
  timer('mist', c.mistTurns, BASE_TURNS);
  timer('safeguard', c.safeguardTurns, BASE_TURNS);
  timer('lucky_chant', field(`luckyChant:${ref.side}`), BASE_TURNS);
  timer('tailwind', c.tailwindTurns, TURNS.tailwind);
  for (const [id, key] of [['rainbow', 'rainbow'], ['swamp', 'swamp'], ['sea_of_fire', 'seaOfFire']] as const) timer(id, field(`${key}:${ref.side}`), TURNS.pledge);
  flag('stealth_rock', c.stealthRock);
  timer('spikes', c.spikesLayers, c.spikesLayers);
  timer('toxic_spikes', c.toxicSpikesLayers, c.toxicSpikesLayers);
  flag('sticky_web', c.stickyWeb);
  flag('g_max_steelsurge', c.steelsurge);
  if (field(`nonTypes:${ref.side}`) > 0) flag(NON_TYPES[String(state.field?.[`nonTypes:${ref.side}:type`] ?? '')] ?? 'g_max_vine_lash', true);

  const hidden = SEMI[String(vol['semi'] ?? '')];
  if (hidden) flag(hidden, true);
  flag('infatuation', num('infatuatedWith'));
  flag('nightmare', num('nightmare'));
  flag('torment', num('torment'));
  flag('grudge', num('grudge'));
  flag('lock_on', num('lockOn'));
  flag('ingrain', num('ingrain'));
  flag('aqua_ring', num('aquaRing'));
  flag('curse', num('cursed'));
  flag('destiny_bond', num('destinyBond'));
  flag('autotomize', num('weightCut'));
  flag('tar_shot', num('tarShot'));
  flag('octolock', num('octolock'));
  flag('wide_open', num('glaiveRush'));
  flag('atk_def_swapped', num('powerTrick'));
  flag('smack_down', num('smackedDown'));
  flag('salt_cure', num('saltCure'));
  flag('taunt', num('taunt'));
  flag('charge', num('charged'));
  flag('bound', num('wrapTurns'));
  const rampaging = num('lockTurns') > 0;
  const uproar = rampaging && vol['lockMove'] === 'uproar';
  flag('rampaging', rampaging && !uproar);
  flag('confusion', num('confusion'));
  flag('cant_escape', num('trappedBy') || num('noRetreat'));
  flag('critical_hit_boost', active.volatiles.includes('focus_energy') || num('bonusCrit') || num('dragonCheer'));
  flag('identified', num('foresight'));
  flag('no_ability', vol['ability'] === 'none');
  flag('imprison', num('imprison'));
  flag('leech_seed', num('leechSeedBy') || active.volatiles.includes('leech_seed'));
  flag('minimized', num('minimized'));
  flag('recharging', active.volatiles.includes('recharging'));
  flag('flash_fire', num('flashFire'));
  flag('charging', num('charging'));
  flag('micle_berry', num('micle'));
  timer('drowsy', num('yawn'), TURNS.yawn);
  timer('healing_prevented', num('healBlock'), TURNS.healBlock);
  timer('magnet_rise', num('magnetRise'), TURNS.magnetRise);
  timer('embargo', num('embargo'), TURNS.embargo);
  timer('telekinesis', num('telekinesis'), TURNS.telekinesis);
  timer('bide', num('bide'), TURNS.bide);
  timer('future_attack', field(`future:${ref.side}:${ref.slot}`), TURNS.futureAttack);
  timer('throat_chop', num('throatChop'), TURNS.throatChop);
  timer('laser_focus', num('laserFocus'), TURNS.laserFocus);
  timer('slow_start', num('slowStart'), TURNS.slowStart);
  timer('syrupy', num('syrupBomb'), TURNS.syrupBomb);
  timer('wish', field(`wish:${ref.side}:${ref.slot}`), TURNS.wish);
  timer('perishing', num('perish'), TURNS.perish);
  timer('stockpiling', num('stockpile'), TURNS.stockpile);
  const types = typeof vol['types'] === 'string' ? vol['types'].split(',') : [];
  const third = types.length > speciesTypes.length && speciesTypes.every((t, i) => types[i] === t) ? types[types.length - 1] : undefined;
  flag('trick_or_treat', third === 'ghost');
  flag('forests_curse', third === 'grass');
  timer('move_disabled', num('disable'), TURNS.disable);
  if (uproar) timer('uproar', num('lockTurns'), TURNS.uproar);
  timer('encore', num('encore'), TURNS.encore);
  return effects;
};

/** Los tipos que tiene ahora un combatiente (GetBattlerTypes sin la Teracristalización). */
export const battlerTypes = (state: BattleState, ref: BattlerRef, speciesTypes: readonly PokemonType[]): readonly PokemonType[] => {
  const changed = state.sides[ref.side].active[ref.slot]?.vol?.['types'];
  return typeof changed === 'string' && changed ? (changed.split(',') as PokemonType[]) : speciesTypes;
};
