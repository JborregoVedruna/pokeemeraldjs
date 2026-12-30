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
  /** Los ×4915/4096 (sin evolucionar pasado su nivel, mucho afecto). */
  readonly smallBoosts?: number;
  /** No ha luchado: la mitad (Repartir Experiencia). */
  readonly shared?: boolean;
  /** Escalada por la diferencia de nivel (5.ª, 7.ª y siguientes); si no, entre 7 y sin escalar. */
  readonly scaled?: boolean;
  /** Contra un entrenador, cuando aún daba ×1,5. */
  readonly trainer?: boolean;
  /** Hasta la 5.ª generación: entre cuántos se reparte (los que han luchado y los que llevan Repartir Experiencia). */
  readonly split?: { readonly fought: number; readonly sharers: number; readonly holds: boolean };
  /** El tope de nivel, antes de los multiplicadores. */
  readonly cap?: (exp: number) => number;
}

/**
 * Experiencia escalada (generación 5 y 7+, configuración por defecto de expansion):
 *   base  = ⌊rendimiento · Nrival / 5⌋
 *   final = ⌊base · ((2·Nrival + 10) / (Nrival + Npropio + 10))^2.5⌋ + 1
 */
export const experienceGain = ({ baseExpYield, defeatedLevel, receiverLevel, boosts = 0, smallBoosts = 0, shared = false, scaled = true, trainer = false, split, cap }: ExpGainInput): number => {
  let value = Math.floor((baseExpYield * defeatedLevel) / (scaled ? 5 : 7));
  if (trainer) value = Math.floor((value * 150) / 100);
  if (split) {
    const pool = split.sharers > 0 ? Math.floor(value / 2) : value;
    value = (split.fought > 0 ? Math.max(1, Math.floor(pool / split.fought)) : 0) + (split.holds ? Math.max(1, Math.floor(Math.floor(value / 2) / split.sharers)) : 0);
  } else if (shared) value = Math.max(1, Math.floor(value / 2));
  if (cap) value = cap(value);
  for (let i = 0; i < boosts; i++) value = Math.floor((value * 150) / 100);
  for (let i = 0; i < smallBoosts; i++) value = Math.floor((value * 4915) / 4096);
  if (!scaled) return value;
  const scale = ((2 * defeatedLevel + 10) / (defeatedLevel + receiverLevel + 10)) ** 2.5;
  return Math.floor(value * scale) + 1;
};

/** MonGainEVs: lo que suma de verdad, con los Recios (en su característica), el Pokérus (el doble) y el Brazal Firme (el doble). */
export const effortGain = (yielded: EffortValues, item: { readonly holdEffect?: string; readonly holdStat?: keyof EffortValues; readonly holdParam?: number } | undefined, pokerus: boolean): EffortValues =>
  Object.fromEntries(STAT_NAMES.map((stat) => {
    const bonus = item?.holdEffect === 'power_item' && item.holdStat === stat ? item.holdParam ?? 0 : 0;
    return [stat, (yielded[stat] + bonus) * (pokerus ? 2 : 1) * (item?.holdEffect === 'macho_brace' ? 2 : 1)];
  })) as unknown as EffortValues;

/** Suma los EV de rendimiento respetando los topes (252 por stat y, en total, 510 o el tope del juego). */
export const addEffortValues = (current: EffortValues, gain: EffortValues, max: number = MAX_EV_TOTAL, perStat: number = MAX_EV_PER_STAT): EffortValues => {
  let total = STAT_NAMES.reduce((acc, s) => acc + current[s], 0);
  const next = { ...current } as Record<keyof EffortValues, number>;
  for (const stat of STAT_NAMES) {
    const room = Math.min(perStat - next[stat], max - total);
    const add = Math.max(0, Math.min(gain[stat], room));
    next[stat] += add;
    total += add;
  }
  return next;
};
