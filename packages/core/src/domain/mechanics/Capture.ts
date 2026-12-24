import { gen } from '../config/BattleRules';
import { type FeatureConfig } from '../config/Features';
import type { MajorStatus } from '../pokemon/StatusCondition';
import type { RandomSource } from '../services/RandomSource';

export interface CaptureInput {
  readonly maxHp: number;
  readonly currentHp: number;
  readonly level: number;
  readonly catchRate: number;
  readonly status: MajorStatus;
  /** Multiplicador de la Ball (Poké Ball 1, Super Ball 1.5, Ultra Ball 2…). */
  readonly ballMultiplier: number;
  /** Bola Peso: se suma al ratio de captura. */
  readonly flatBonus?: number;
  /** Medallas que tiene el jugador (sin poner, no se mira): a los de más nivel del que obedecen cuesta más capturarlos. */
  readonly badges?: number;
  /** Para elegir la generación de cada regla (`gen`). */
  readonly rules?: { readonly features?: FeatureConfig };
  /** Master Ball u otra captura garantizada. */
  readonly guaranteed?: boolean;
  /** Captura crítica: especies capturadas, tamaño de la Pokédex y si lleva el Amuleto Captura; `owned`, si ya la tiene. */
  readonly critical?: { readonly caught: number; readonly dexSize: number; readonly charm: boolean; readonly owned: boolean };
}

export interface CaptureResult {
  readonly success: boolean;
  /** Sacudidas antes de liberarse (0-3); 4 = capturado. */
  readonly shakes: number;
  readonly odds: number;
  /** Captura crítica (B_CRITICAL_CAPTURE): la bola se agita una sola vez. */
  readonly critical: boolean;
}

/** Nivel al que obedecen con cada número de medallas (sBadgeLevel). */
const BADGE_LEVEL = [25, 30, 35, 40, 45, 50, 55, 60, 100] as const;
const BADGES = 8;

/**
 * Probabilidad de captura (generación 6+ con el bono por nivel bajo de la 9.ª):
 *   a = ⌊(3·PSmax − 2·PS) · ratio / (3·PSmax)⌋ · ball · bonos
 *   b = 1048560 / ⌊√√(16711680 / a)⌋  y cuatro comprobaciones de sacudida < b.
 */
export const captureOdds = (input: CaptureInput): number => {
  const bonus = input.flatBonus ?? 0;
  let rate = input.catchRate + bonus;
  if (rate <= 0) rate += bonus;
  let odds = Math.floor(((input.maxHp * 3 - input.currentHp * 2) * Math.max(0, rate)) / (input.maxHp * 3));
  odds = Math.floor(odds * input.ballMultiplier);
  // B_MISSING_BADGE_CATCH_MALUS (9.ª generación): ×0,8 por cada medalla que falta para que obedezca.
  if (gen(input.rules, 'missingBadgeCatchMalus') >= 9) for (let i = input.badges ?? BADGES; i < BADGES && input.level > (BADGE_LEVEL[i] ?? 100); i++) odds = Math.floor((odds * 4) / 5);
  const low = gen(input.rules, 'lowLevelCatchBonus');
  if (low >= 9 && input.level <= 13) odds = Math.floor((odds * (36 - input.level * 2)) / 10);
  else if (low === 8 && input.level <= 20) odds = Math.floor((odds * (30 - input.level)) / 10);
  const kind = input.status.kind;
  if (kind === 'sleep' || kind === 'freeze') odds = Math.floor((odds * (gen(input.rules, 'incapacitatedCatchBonus') >= 5 ? 25 : 20)) / 10);
  else if (kind === 'poison' || kind === 'toxic' || kind === 'burn' || kind === 'paralysis' || kind === 'frostbite') odds = Math.floor((odds * 15) / 10);
  return Math.max(1, odds);
};

/** CriticalCapture: cuantas más especies capturadas, más fácil (en tramos de la Pokédex). */
const isCritical = (odds: number, info: NonNullable<CaptureInput['critical']>, random: RandomSource): boolean => {
  const tier = [[600, 250], [450, 200], [300, 150], [150, 100], [30, 50]].find(([of]) => info.caught > Math.floor((info.dexSize * of!) / 650))?.[1];
  if (!tier) return false;
  const boosted = Math.min(255, Math.floor((odds * tier * (info.charm ? 2 : 1)) / 100));
  return random.nextInt(256) < Math.floor(boosted / 6);
};

/** SetBallThrowShakes: cuántas veces se agita la bola y si se queda dentro. */
export const attemptCapture = (input: CaptureInput, random: RandomSource): CaptureResult => {
  // FinalizeCapture: si ya se tenía la especie, la captura se ve como crítica (B_CRITICAL_CAPTURE_IF_OWNED).
  const caught = (odds: number, critical: boolean): CaptureResult => ({ success: true, shakes: 4, odds, critical: critical || (gen(input.rules, 'criticalCaptureIfOwned') >= 9 && (input.critical?.owned ?? false)) });
  if (input.guaranteed) return caught(255, false);
  const odds = captureOdds(input);
  const critical = input.critical ? isCritical(odds, input.critical, random) : false;
  if (odds > 254) return caught(odds, critical);
  const shakeOdds = Math.floor(1048560 / Math.floor(Math.sqrt(Math.sqrt(Math.floor(16711680 / odds)))));
  const needed = critical ? 1 : 4;
  let shakes = 0;
  while (shakes < needed && random.nextInt(65536) < shakeOdds) shakes++;
  return shakes === needed ? caught(odds, critical) : { success: false, shakes, odds, critical };
};
