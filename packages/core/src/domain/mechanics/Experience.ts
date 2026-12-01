import type { GrowthRate } from '../pokemon/GrowthRate';
import { MAX_LEVEL, MIN_LEVEL } from '../pokemon/GrowthRate';
import { MAX_EV_PER_STAT, MAX_EV_TOTAL, STAT_NAMES, type EffortValues } from '../pokemon/Stats';

/** Experiencia total necesaria para alcanzar `level` (tablas de experience_tables.h). */
export const expForLevel = (rate: GrowthRate, level: number): number => {
  const n = Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, level));
  if (n === 1) return 0;
  const n3 = n ** 3;
  switch (rate) {
    case 'medium_fast':
      return n3;
    case 'fast':
      return Math.floor((4 * n3) / 5);
    case 'slow':
      return Math.floor((5 * n3) / 4);
    case 'medium_slow':
      return Math.floor((6 * n3) / 5) - 15 * n * n + 100 * n - 140;
    case 'erratic':
      if (n <= 50) return Math.floor((n3 * (100 - n)) / 50);
      if (n <= 68) return Math.floor((n3 * (150 - n)) / 100);
      if (n <= 98) return Math.floor((n3 * Math.floor((1911 - 10 * n) / 3)) / 500);
      return Math.floor((n3 * (160 - n)) / 100);
    case 'fluctuating':
      if (n <= 15) return Math.floor((n3 * (Math.floor((n + 1) / 3) + 24)) / 50);
      if (n <= 36) return Math.floor((n3 * (n + 14)) / 50);
      return Math.floor((n3 * (Math.floor(n / 2) + 32)) / 50);
  }
};

/** Nivel correspondiente a una cantidad de experiencia. */
export const levelForExp = (rate: GrowthRate, exp: number): number => {
  let level = MIN_LEVEL;
  while (level < MAX_LEVEL && exp >= expForLevel(rate, level + 1)) level++;
  return level;
};

export interface ExpGainInput {
  readonly baseExpYield: number;
  readonly defeatedLevel: number;
  readonly receiverLevel: number;
  /** Multiplicadores adicionales (huevo suerte, intercambiado...): ×1.5 cada uno. */
  readonly boosts?: number;
}

/**
 * Experiencia escalada (generación 5 y 7+, configuración por defecto de expansion):
 *   base  = ⌊rendimiento · Nrival / 5⌋
 *   final = ⌊base · ((2·Nrival + 10) / (Nrival + Npropio + 10))^2.5⌋ + 1
 */
export const experienceGain = ({ baseExpYield, defeatedLevel, receiverLevel, boosts = 0 }: ExpGainInput): number => {
  let value = Math.floor((baseExpYield * defeatedLevel) / 5);
  for (let i = 0; i < boosts; i++) value = Math.floor((value * 150) / 100);
  const scale = ((2 * defeatedLevel + 10) / (defeatedLevel + receiverLevel + 10)) ** 2.5;
  return Math.floor(value * scale) + 1;
};

/** Suma los EV de rendimiento respetando los topes (252 por stat, 510 en total). */
export const addEffortValues = (current: EffortValues, gain: EffortValues): EffortValues => {
  let total = STAT_NAMES.reduce((acc, s) => acc + current[s], 0);
  const next = { ...current } as Record<keyof EffortValues, number>;
  for (const stat of STAT_NAMES) {
    const room = Math.min(MAX_EV_PER_STAT - next[stat], MAX_EV_TOTAL - total);
    const add = Math.max(0, Math.min(gain[stat], room));
    next[stat] += add;
    total += add;
  }
  return next;
};
