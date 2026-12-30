import { fieldGen, type FieldRuled } from '../config/FieldRules';

export const STAT_NAMES = ['hp', 'attack', 'defense', 'speed', 'spAttack', 'spDefense'] as const;
export type StatName = (typeof STAT_NAMES)[number];

/** Stats sobre los que pueden actuar las naturalezas (todos menos PS). */
export type NonHpStat = Exclude<StatName, 'hp'>;

/** Stats modificables por etapas en combate (incluye precisión y evasión). */
export type BattleStat = NonHpStat | 'accuracy' | 'evasion';

export type StatBlock = Readonly<Record<StatName, number>>;
export type BaseStats = StatBlock;
export type IndividualValues = StatBlock;
export type EffortValues = StatBlock;

export type StatStages = Readonly<Record<BattleStat, number>>;

export const MAX_IV = 31;
export const MAX_EV_PER_STAT = 252;
/** El tope de cada característica hasta la 5.ª generación: lo que cabe en un byte. */
export const OLD_EV_PER_STAT = 255;
export const MAX_EV_TOTAL = 510;
export const MIN_STAGE = -6;
export const MAX_STAGE = 6;

/** Las seis características con el mismo valor. */
export const statBlock = (value: number): StatBlock => ({
  hp: value, attack: value, defense: value, speed: value, spAttack: value, spDefense: value,
});

export const NEUTRAL_STAGES: StatStages = {
  attack: 0, defense: 0, speed: 0, spAttack: 0, spDefense: 0, accuracy: 0, evasion: 0,
};

/** Deja un nivel de característica entre −6 y +6. */
export const clampStage = (value: number): number => Math.max(MIN_STAGE, Math.min(MAX_STAGE, value));

/** ¿Son IV posibles, enteros de 0 a 31? */
export const isValidIvs = (ivs: IndividualValues): boolean =>
  STAT_NAMES.every((s) => Number.isInteger(ivs[s]) && ivs[s] >= 0 && ivs[s] <= MAX_IV);

/** MAX_PER_STAT_EVS: cuántos EV caben en una característica con las reglas del juego. */
export const evsPerStat = (rules?: FieldRuled): number => (fieldGen(rules, 'evCap') >= 6 ? MAX_EV_PER_STAT : OLD_EV_PER_STAT);

/** ¿Son EV posibles, sin pasar del tope de cada una (el de cualquier generación) ni del total? */
export const isValidEvs = (evs: EffortValues): boolean => {
  const total = STAT_NAMES.reduce((acc, s) => acc + evs[s], 0);
  return total <= MAX_EV_TOTAL && STAT_NAMES.every((s) => evs[s] >= 0 && evs[s] <= OLD_EV_PER_STAT);
};
