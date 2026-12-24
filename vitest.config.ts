import { defineConfig } from 'vitest/config';

/** `npm test` en la raíz ejecuta los tests de todos los paquetes con Vitest; `npm run test:coverage` mide además cuánto cubren. */
export default defineConfig({
  test: {
    projects: ['packages/core', 'packages/data-pipeline', 'packages/pokeengine', 'apps/web'],
    coverage: {
      provider: 'v8',
      // Todo el código, también lo que ningún test toca. No se excluye nada para que salga mejor.
      include: ['packages/*/src/**/*.ts', 'packages/pokeengine/files/*.mjs', 'apps/web/src/**/*.ts'],
      exclude: ['**/*.d.ts'],
      reporter: ['text-summary', 'json-summary'],
      reportsDirectory: 'coverage',
      // Lo medido hasta ahora: no puede bajar. La meta es 100 (CLAUDE.md); al subir, se sube aquí.
      thresholds: { lines: 43, statements: 43, functions: 83, branches: 78 },
    },
  },
});
