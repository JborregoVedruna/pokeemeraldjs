import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'data-pipeline',
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // Las que dibujan mapas enteros tardan segundos en una máquina ocupada (la de GitHub).
    testTimeout: 60_000,
  },
});
