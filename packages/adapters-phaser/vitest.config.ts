import { defineProject } from 'vitest/config';

/** Tests de las piezas puras del adaptador (sin Phaser ni DOM). */
export default defineProject({
  test: {
    name: 'adapters-phaser',
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
