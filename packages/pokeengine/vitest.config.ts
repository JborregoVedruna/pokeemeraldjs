import { defineProject } from 'vitest/config';

/** Tests de las piezas puras del adaptador (sin Phaser ni DOM). */
export default defineProject({
  test: {
    name: 'pokeengine',
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // Los que recorren todo el código fuente tardan, y más midiendo la cobertura.
    testTimeout: 60_000,
  },
});
