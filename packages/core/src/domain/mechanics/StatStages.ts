/** Multiplicadores por etapa (-6…+6): stats normales y precisión/evasión. */
const STAT_RATIOS: readonly (readonly [number, number])[] = [
  [10, 40], [10, 35], [10, 30], [10, 25], [10, 20], [10, 15], [10, 10],
  [15, 10], [20, 10], [25, 10], [30, 10], [35, 10], [40, 10],
];
const ACCURACY_RATIOS: readonly (readonly [number, number])[] = [
  [33, 100], [36, 100], [43, 100], [50, 100], [60, 100], [75, 100], [1, 1],
  [133, 100], [166, 100], [2, 1], [233, 100], [133, 50], [3, 1],
];

/** El multiplicador de un nivel de característica como fracción (de −6 a +6). */
const ratio = (table: typeof STAT_RATIOS, stage: number): readonly [number, number] =>
  table[Math.max(-6, Math.min(6, stage)) + 6] ?? [1, 1];

/** Stat con su etapa aplicada (división entera, como en el original). */
export const applyStatStage = (value: number, stage: number): number => {
  const [num, den] = ratio(STAT_RATIOS, stage);
  return Math.floor((value * num) / den);
};

/** Precisión final en % tras etapas de precisión del atacante y evasión del defensor. */
export const applyAccuracyStage = (accuracy: number, accuracyStage: number, evasionStage: number): number => {
  const [num, den] = ratio(ACCURACY_RATIOS, accuracyStage - evasionStage);
  return Math.floor((accuracy * num) / den);
};
