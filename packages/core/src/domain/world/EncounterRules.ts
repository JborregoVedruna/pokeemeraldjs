import { feature, featureOn } from '../config/Features';
import type { GameConfig } from '../config/GameConfig';
import type { PlayerState } from '../player/PlayerState';
import type { RandomSource } from '../services/RandomSource';
import { lureActive } from './LeadPokemon';
import type { TimeOfDay } from './TimeOfDay';
import { todaysSwarm, type SwarmPlace } from './Swarms';
import type { EncounterTable } from './WorldMap';

/** A qué hora se miran las tablas (GetTimeOfDayForEncounters): la de ahora y la que vale donde esa no tiene (o ninguna). */
export interface EncounterTime {
  readonly now: TimeOfDay;
  readonly fallback: TimeOfDay | null;
  /** Dónde hay hoy una aparición masiva. */
  readonly swarm?: SwarmPlace | null;
}

/** La hora de los encuentros, si el juego los cambia con ella; con quien juega, también la aparición masiva de hoy. */
export const encounterTime = (config: GameConfig, now: TimeOfDay, player?: PlayerState): EncounterTime | null =>
  feature(config, 'encounters.byTime') ? { now, fallback: feature(config, 'encounters.byTimeStrict') ? null : feature(config, 'encounters.byTimeFallback'), ...(config.swarms && player ? { swarm: todaysSwarm(config.swarms, player) } : {}) } : null;

/**
 * Las tablas que valen ahora, una por método. Las que no dicen hora son las de `fallback` (sin horas, las únicas), así que
 * un mapa con una sola tabla la tiene a todas horas.
 */
export const tablesAt = (tables: readonly EncounterTable[], time: EncounterTime | null): readonly EncounterTable[] => {
  if (!tables.some((t) => t.time)) return tables;
  return [...new Set(tables.map((t) => t.method))].flatMap((method) => {
    const mine = tables.filter((t) => t.method === method);
    const untimed = mine.find((t) => !t.time);
    if (!time) return untimed ? [untimed] : mine.slice(0, 1);
    const at = (when: TimeOfDay | null): EncounterTable | undefined => (when ? mine.find((t) => t.time === when) : undefined);
    const table = at(time.now) ?? (time.fallback ? at(time.fallback) ?? untimed : undefined);
    return table ? [table] : [];
  });
};

/** TryDoDoubleWildBattle: ¿salen dos salvajes? `partner`: el acompañante lucha con el jugador y pide dos. */
export const doubleWild = (config: GameConfig, player: PlayerState, random: RandomSource, partner: boolean): boolean => {
  if (config.safari && player.hasFlag(config.safari.flag)) return false;
  if (feature(config, 'wild.doubleNeedsTwo') && player.data.party.filter((m) => !m.isEgg && m.currentHp > 0).length < 2) return false;
  if (partner && feature(config, 'followerNpc.wildVersusTwo')) return true;
  if (featureOn(config, 'wild.forceDoubleFlag', player)) return true;
  const chance = feature(config, 'wild.doubleChance');
  return chance > 0 && random.nextInt(100) < chance;
};

/** Lo que decide si un Pokémon del jugador (salvaje o regalado) es variocolor: cuántas veces más se tira, o fijo. */
export type ShinyOdds = { readonly rerolls: number } | { readonly forced: boolean };

/** FISHING_CHAIN_SHINY_STREAK_MAX. */
const CHAIN_MAX = 20;

/** ComputePlayerShinyOdds: las flags del juego, el Amuleto Iris, el cebo y las cadenas. */
export const shinyOdds = (
  config: GameConfig, player: PlayerState,
  context: { readonly inPyramid?: boolean; /** Pescados seguidos, si sale de una caña. */ readonly fishingChain?: number; /** Las que da quien lo busca (el DexNav). */ readonly extraRolls?: number } = {},
): ShinyOdds => {
  if (featureOn(config, 'shiny.neverFlag', player)) return { forced: false };
  if (featureOn(config, 'shiny.alwaysFlag', player)) return { forced: true };
  if (feature(config, 'shiny.onlyObtainable') && (context.inPyramid || featureOn(config, 'wild.noCatchingFlag', player))) return { forced: false };
  if (feature(config, 'shiny.needsPokeballs') && player.inventory.pocket('poke_balls').length === 0 && !!config.flags.pokedex && player.hasFlag(config.flags.pokedex)) return { forced: false };
  const charm = config.shinyCharm && player.inventory.quantityOf(config.shinyCharm.item as never) > 0 ? config.shinyCharm.rolls : 0;
  const chain = feature(config, 'fishing.chain') && context.fishingChain ? 2 * Math.min(context.fishingChain, CHAIN_MAX) : 0;
  return { rerolls: charm + (lureActive(player) ? 1 : 0) + chain + (context.extraRolls ?? 0) };
};
