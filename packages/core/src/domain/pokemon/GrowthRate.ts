/** GROWTH_* de pokeemerald. Las fórmulas de experiencia se implementan en la FASE 3. */
export const GROWTH_RATES = ['medium_fast', 'erratic', 'fluctuating', 'medium_slow', 'fast', 'slow'] as const;
export type GrowthRate = (typeof GROWTH_RATES)[number];

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 100;
