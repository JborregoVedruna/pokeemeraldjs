import type { RandomSource } from '../services/RandomSource';
import { feature } from '../config/Features';
import type { GameConfig } from '../config/GameConfig';
import type { EncounterTime } from './EncounterRules';
import type { TimeOfDay } from './TimeOfDay';
import type { PlayerState } from '../player/PlayerState';
import { Collision, isSurfable } from './TileBehavior';
import type { EncounterMethod, WorldMap } from './WorldMap';

/** Cañas (OLD_ROD, GOOD_ROD, SUPER_ROD). */
export type FishingRod = 'old' | 'good' | 'super';

export const ROD_ENCOUNTER_METHOD: Readonly<Record<FishingRod, EncounterMethod>> = {
  old: 'fishing_old',
  good: 'fishing_good',
  super: 'fishing_super',
};

/** Reglas de la pesca del juego (include/config/fishing.h y fishing.c). */
export interface FishingRules {
  /** Probabilidad (%) de que piquen al primer intento con cada caña. */
  readonly biteOdds: Readonly<Record<FishingRod, number>>;
  /** Habilidades del primero del equipo que ayudan a que piquen (Ventosas, Viscosidad). */
  readonly stickyAbilities: readonly string[];
  /** 'gen3': un 85 % extra antes de tirar; 'double': duplica la probabilidad. */
  readonly stickyMode: 'gen3' | 'double';
  /** Fotogramas (60 por segundo) para pulsar A tras "¡Ha picado!". */
  readonly reelFrames: Readonly<Record<FishingRod, number>>;
  /** Textos: ha picado, ¡enganchado!, ni un mordisco, se ha escapado. */
  readonly texts: { readonly bite: string; readonly hooked: string; readonly noNibble: string; readonly gotAway: string };
}

/**
 * Una partida de pesca ya decidida (Task_Fishing): cuántos puntos se ven en cada
 * ronda y si pica. La primera ronda decide si pica; las siguientes (que piden
 * pulsar A a tiempo otra vez) se juegan siempre con el Pokémon enganchado.
 */
export interface FishingPlan {
  readonly rod: FishingRod;
  /** Puntos de cada ronda (de 1 a 10; la primera, de 4 a 10). */
  readonly dots: readonly number[];
  readonly bite: boolean;
  /** Fotogramas para pulsar A en cada ronda. */
  readonly reelFrames: number;
  /** Sin minijuego (hasta la 2.ª generación): cuando pica, se espera a que se pulse A. */
  readonly simple?: true;
}

/** Resultado del minijuego: enganchado, se escapó (no se pulsó a tiempo) o ni un mordisco. */
export type FishingResult = 'hooked' | 'got_away' | 'no_nibble';

/** CanFish (item_use.c): mirando a agua navegable (no una cascada) y sin bucear. */
export const canFish = (player: PlayerState, map: WorldMap): boolean => {
  if (player.data.movementMode === 'underwater') return false;
  const front = player.position.step(player.facing);
  if (!map.contains(front)) return false;
  const tile = map.tileAt(front);
  if (tile.behavior === 'waterfall' || tile.behavior === 'whirlpool') return false;
  return isSurfable(tile.behavior) && tile.collision !== Collision.Blocked;
};

/** ¿Tiene el mapa Pokémon que pescar con esta caña? (DoesCurrentMapHaveFishingMons) */
export const hasFishingMons = (map: WorldMap, rod: FishingRod, time: EncounterTime | null = null): boolean =>
  (map.encounterTable(ROD_ENCOUNTER_METHOD[rod], time)?.slots.length ?? 0) > 0;

const MIN_ROUNDS_EXTRA: Readonly<Record<FishingRod, number>> = { old: 1, good: 3, super: 6 };
/** moreDotsChance de Fishing_CheckMoreDots: probabilidad de otra ronda tras la 1.ª y la 2.ª. */
const MORE_DOTS_CHANCE: Readonly<Record<FishingRod, readonly [number, number]>> = { old: [0, 0], good: [40, 10], super: [70, 30] };

/** Probabilidad de que piquen (CalculateFishingBiteOdds). */
export const biteOdds = (rod: FishingRod, rules: FishingRules, sticky: boolean, bonus = 0): number =>
  Math.min(100, (rules.biteOdds[rod] + bonus) * (sticky && rules.stickyMode === 'double' ? 2 : 1));

/** sFriendshipHookChanceBoostArray: lo que suma la amistad del que va con el jugador. */
const FRIENDSHIP_BONUS = [[250, 50], [200, 40], [150, 30], [100, 20], [0, 0]] as const;
/** FISHING_PROXIMITY_BOOST (por cada casilla) y FISHING_TIME_OF_DAY_BOOST. */
const NEARBY_BONUS = 20;
const TIME_BONUS = 20;

/** CalculateFishing*Boost: lo que suman la amistad del primero, las orillas pegadas al corcho y la hora. */
export const fishingBonus = (config: GameConfig, player: PlayerState, map: WorldMap, time: TimeOfDay): number => {
  let bonus = 0;
  const lead = player.data.party.find((m) => !m.isEgg && m.currentHp > 0);
  if (feature(config, 'fishing.followerBoost') && lead) bonus += FRIENDSHIP_BONUS.find(([from]) => lead.friendship >= from)?.[1] ?? 0;
  if (feature(config, 'fishing.proximity')) {
    const bobber = player.position.step(player.facing);
    // GetCollisionAtCoords: cuentan las casillas por las que no se puede navegar, menos la del que pesca.
    const shores = (['down', 'up', 'left', 'right'] as const).map((d) => bobber.step(d)).filter((at) => !at.equals(player.position) && !(map.contains(at) && isSurfable(map.tileAt(at).behavior) && map.tileAt(at).collision === Collision.Passable));
    bonus += shores.length * NEARBY_BONUS;
  }
  if (feature(config, 'fishing.timeOfDayBoost') && (time === 'morning' || time === 'evening')) bonus += TIME_BONUS;
  return bonus;
};

/**
 * Decide la partida (Fishing_GetRodOut, InitDots, CheckForBite y CheckMoreDots):
 * rondas mínimas al azar, puntos por ronda y si pica. Si no pica, una sola ronda.
 */
export const planFishing = (
  rod: FishingRod,
  rules: FishingRules,
  random: RandomSource,
  options: { readonly hasMons: boolean; readonly stickyLead: boolean; readonly bonus?: number; readonly simple?: boolean },
): FishingPlan => {
  const minRounds = 1 + random.nextInt(MIN_ROUNDS_EXTRA[rod]);
  const dotsFor = (round: number): number => {
    const r = random.nextInt(10);
    return Math.min(10, round === 0 ? r + 4 : r + 1);
  };
  const dots = [dotsFor(0)];
  let bite = options.hasMons;
  if (bite) {
    const gen3Sticky = options.stickyLead && rules.stickyMode === 'gen3' && random.nextInt(100) < 85;
    bite = gen3Sticky || random.range(1, 100) <= biteOdds(rod, rules, options.stickyLead, options.bonus ?? 0);
  }
  if (options.simple) return { rod, dots, bite, reelFrames: Number.MAX_SAFE_INTEGER, simple: true };
  if (bite) {
    // Tras cada A a tiempo: otra ronda si aún no se llega al mínimo o, en las dos primeras, al azar.
    for (let rounds = 1; ; rounds++) {
      const another = rounds < minRounds || (rounds < 2 && (MORE_DOTS_CHANCE[rod][rounds] ?? 0) > random.nextInt(100));
      if (!another) break;
      dots.push(dotsFor(rounds));
    }
  }
  return { rod, dots, bite, reelFrames: rules.reelFrames[rod] };
};
