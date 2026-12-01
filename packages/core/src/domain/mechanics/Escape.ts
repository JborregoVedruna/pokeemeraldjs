import type { RandomSource } from '../services/RandomSource';

/**
 * Huida de combates salvajes (generación 3+):
 * si tu Velocidad ≥ la del rival, huyes siempre; si no,
 * F = ⌊Vel·128 / VelRival⌋ + 30·intentos y huyes si F > aleatorio(0-255).
 */
export const tryEscape = (
  speed: number,
  opponentSpeed: number,
  previousAttempts: number,
  random: RandomSource,
  options: { readonly isGhost?: boolean; readonly hasRunAway?: boolean } = {},
): boolean => {
  if (options.isGhost || options.hasRunAway) return true;
  if (speed >= opponentSpeed) return true;
  const odds = Math.floor((speed * 128) / Math.max(1, opponentSpeed)) + 30 * (previousAttempts + 1);
  return odds > random.nextInt(256);
};
