import { SeededRandom } from '@pokejs/core';

/** PRNG del juego sembrado con entropía del navegador. */
export const createBrowserRandom = (): SeededRandom => {
  const seed = new Uint32Array(1);
  crypto.getRandomValues(seed);
  return new SeededRandom(seed[0] ?? Date.now());
};
