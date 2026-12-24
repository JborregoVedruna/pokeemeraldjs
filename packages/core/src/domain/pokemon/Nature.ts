import type { NonHpStat } from './Stats';

/** Orden de NATURE_* en pokeemerald (el índice = personality % 25). */
export const NATURES = [
  'hardy', 'lonely', 'brave', 'adamant', 'naughty',
  'bold', 'docile', 'relaxed', 'impish', 'lax',
  'timid', 'hasty', 'serious', 'jolly', 'naive',
  'modest', 'mild', 'quiet', 'bashful', 'rash',
  'calm', 'gentle', 'sassy', 'careful', 'quirky',
] as const;
export type Nature = (typeof NATURES)[number];

/** Orden de stats usado por la matriz de naturalezas del juego original. */
const NATURE_STAT_ORDER: readonly NonHpStat[] = ['attack', 'defense', 'speed', 'spAttack', 'spDefense'];

export interface NatureEffect {
  readonly increased: NonHpStat | null;
  readonly decreased: NonHpStat | null;
}

/** Las naturalezas siguen una matriz 5x5: fila = stat que sube, columna = stat que baja. */
export const natureEffect = (nature: Nature): NatureEffect => {
  const index = NATURES.indexOf(nature);
  const up = Math.floor(index / 5);
  const down = index % 5;
  if (up === down) return { increased: null, decreased: null };
  return { increased: NATURE_STAT_ORDER[up] ?? null, decreased: NATURE_STAT_ORDER[down] ?? null };
};

/** Multiplicador de naturaleza (1.1 / 0.9 / 1). */
export const natureMultiplier = (nature: Nature, stat: NonHpStat): number => {
  const { increased, decreased } = natureEffect(nature);
  if (stat === increased) return 1.1;
  if (stat === decreased) return 0.9;
  return 1;
};

/** La naturaleza que le toca por su personalidad (GetNatureFromPersonality). */
export const natureFromPersonality = (personality: number): Nature =>
  NATURES[(personality >>> 0) % NATURES.length] as Nature;
