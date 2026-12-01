import type { RandomSource } from '../services/RandomSource';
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
}

/** Resultado del minijuego: enganchado, se escapó (no se pulsó a tiempo) o ni un mordisco. */
export type FishingResult = 'hooked' | 'got_away' | 'no_nibble';

/** CanFish (item_use.c): mirando a agua navegable (no una cascada) y sin bucear. */
export const canFish = (player: PlayerState, map: WorldMap): boolean => {
  if (player.data.movementMode === 'underwater') return false;
  const front = player.position.step(player.facing);
  if (!map.contains(front)) return false;
  const tile = map.tileAt(front);
  if (tile.behavior === 'waterfall') return false;
  return isSurfable(tile.behavior) && tile.collision !== Collision.Blocked;
};

/** ¿Tiene el mapa Pokémon que pescar con esta caña? (DoesCurrentMapHaveFishingMons) */
export const hasFishingMons = (map: WorldMap, rod: FishingRod): boolean =>
  (map.encounterTable(ROD_ENCOUNTER_METHOD[rod])?.slots.length ?? 0) > 0;

const MIN_ROUNDS_EXTRA: Readonly<Record<FishingRod, number>> = { old: 1, good: 3, super: 6 };
/** moreDotsChance de Fishing_CheckMoreDots: probabilidad de otra ronda tras la 1.ª y la 2.ª. */
const MORE_DOTS_CHANCE: Readonly<Record<FishingRod, readonly [number, number]>> = { old: [0, 0], good: [40, 10], super: [70, 30] };

/** Probabilidad de que piquen (CalculateFishingBiteOdds). */
export const biteOdds = (rod: FishingRod, rules: FishingRules, sticky: boolean): number =>
  Math.min(100, rules.biteOdds[rod] * (sticky && rules.stickyMode === 'double' ? 2 : 1));

/**
 * Decide la partida (Fishing_GetRodOut, InitDots, CheckForBite y CheckMoreDots):
 * rondas mínimas al azar, puntos por ronda y si pica. Si no pica, una sola ronda.
 */
export const planFishing = (
  rod: FishingRod,
  rules: FishingRules,
  random: RandomSource,
  options: { readonly hasMons: boolean; readonly stickyLead: boolean },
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
    bite = gen3Sticky || random.range(1, 100) <= biteOdds(rod, rules, options.stickyLead);
  }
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
