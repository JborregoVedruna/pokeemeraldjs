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
  /** Master Ball u otra captura garantizada. */
  readonly guaranteed?: boolean;
}

export interface CaptureResult {
  readonly success: boolean;
  /** Sacudidas antes de liberarse (0-3); 4 = capturado. */
  readonly shakes: number;
  readonly odds: number;
}

/**
 * Probabilidad de captura (generación 6+ con el bono por nivel bajo de la 9.ª):
 *   a = ⌊(3·PSmax − 2·PS) · ratio / (3·PSmax)⌋ · ball · bonos
 *   b = 1048560 / ⌊√√(16711680 / a)⌋  y cuatro comprobaciones de sacudida < b.
 */
export const captureOdds = (input: CaptureInput): number => {
  let odds = Math.floor(((input.maxHp * 3 - input.currentHp * 2) * input.catchRate) / (input.maxHp * 3));
  odds = Math.floor(odds * input.ballMultiplier);
  if (input.level <= 13) odds = Math.floor((odds * (36 - input.level * 2)) / 10);
  const kind = input.status.kind;
  if (kind === 'sleep' || kind === 'freeze') odds = Math.floor((odds * 25) / 10);
  else if (kind === 'poison' || kind === 'toxic' || kind === 'burn' || kind === 'paralysis' || kind === 'frostbite') odds = Math.floor((odds * 15) / 10);
  return Math.max(1, odds);
};

export const attemptCapture = (input: CaptureInput, random: RandomSource): CaptureResult => {
  if (input.guaranteed) return { success: true, shakes: 4, odds: 255 };
  const odds = captureOdds(input);
  if (odds > 254) return { success: true, shakes: 4, odds };
  const shakeOdds = Math.floor(1048560 / Math.floor(Math.sqrt(Math.sqrt(Math.floor(16711680 / odds)))));
  let shakes = 0;
  while (shakes < 4 && random.nextInt(65536) < shakeOdds) shakes++;
  return { success: shakes === 4, shakes, odds };
};
