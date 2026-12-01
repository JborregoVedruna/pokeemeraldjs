import type { RandomSource } from '../../../domain/services/RandomSource';

/** Driven port de aleatoriedad (PRNG con semilla en tests, crypto/Math.random en producción). */
export type IRandomPort = RandomSource;
