import { feature, type FeatureConfig } from '../config/Features';

/** Las generaciones con sus propias horas, cosechas y formas de secarse la tierra. */
export const BERRY_GENERATIONS = ['gen3', 'gen4', 'gen5', 'gen6xy', 'gen6oras', 'gen7'] as const;
export type BerryGeneration = (typeof BERRY_GENERATIONS)[number];

/** Cómo crecen las bayas en este juego (OW_BERRY_*). */
export interface BerryRules {
  readonly mutations: boolean;
  /** Probabilidad (%) de mutar por cada baya plantada al lado. */
  readonly mutationChance: number;
  /** La tierra se seca y hay que volver a regarla. `alwaysWaterable`: se puede regar siempre, y seca pierde cosecha. */
  readonly moisture: boolean;
  readonly alwaysWaterable: boolean;
  readonly drainRate: 'gen4' | 'gen6xy' | 'gen6oras';
  readonly mulch: boolean;
  readonly weeds: boolean;
  readonly pests: boolean;
  readonly sixStages: boolean;
  /** Con bayas, el árbol espera a que se recojan. */
  readonly immortal: boolean;
  readonly growthRate: BerryGeneration;
  readonly yieldRate: BerryGeneration;
  readonly colors: 'gen6xy' | 'gen6oras';
}

/** Las reglas que ha elegido el juego. */
export const berryRules = (from: { readonly features?: FeatureConfig } | null | undefined): BerryRules => ({
  mutations: feature(from, 'berries.mutations'),
  mutationChance: feature(from, 'berries.mutationChance'),
  moisture: feature(from, 'berries.moisture'),
  alwaysWaterable: feature(from, 'berries.alwaysWaterable'),
  drainRate: feature(from, 'berries.drainRate'),
  mulch: feature(from, 'berries.mulch'),
  weeds: feature(from, 'berries.weeds'),
  pests: feature(from, 'berries.pests'),
  sixStages: feature(from, 'berries.sixStages'),
  immortal: feature(from, 'berries.immortal'),
  growthRate: feature(from, 'berries.growthRate'),
  yieldRate: feature(from, 'berries.yieldRate'),
  colors: feature(from, 'berries.colors'),
});

/** Las de siempre, sin ninguna función opcional. */
export const CLASSIC_BERRY_RULES: BerryRules = berryRules(null);
