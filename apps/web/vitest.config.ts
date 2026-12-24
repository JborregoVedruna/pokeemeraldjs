import { defineProject } from 'vitest/config';

/** Pruebas de extremo a extremo: el juego con sus datos de verdad y las partidas de `pokeemerald/saves`, sin navegador. */
export default defineProject({
  test: {
    name: 'e2e',
    include: ['test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 120_000,
    hookTimeout: 60_000,
  },
});
