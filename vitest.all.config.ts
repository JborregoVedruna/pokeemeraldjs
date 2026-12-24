import { defineConfig } from 'vitest/config';

/**
 * Todos los tests, también los que juegan en un Chromium de verdad (`npm run test:browser`; la primera vez, `npx playwright install chromium`),
 * y lo que cubren entre todos (`npm run test:coverage`).
 */
export default defineConfig({
  test: {
    projects: ['packages/core', 'packages/data-pipeline', 'packages/pokeengine', 'apps/web', 'apps/web/vitest.browser.config.ts'],
    coverage: {
      provider: 'v8',
      // Todo el código, también lo que ningún test toca. No se excluye nada para que salga mejor.
      include: ['packages/*/src/**/*.ts', 'packages/pokeengine/files/*.mjs', 'apps/web/src/**/*.ts'],
      exclude: ['**/*.d.ts'],
      reporter: ['text-summary', 'json-summary', 'json'],
      reportsDirectory: 'coverage',
      // Lo medido hasta ahora: no puede bajar. La meta es 100 (CLAUDE.md); al subir, se sube aquí.
      thresholds: { lines: 43, statements: 43, functions: 83, branches: 78 },
    },
  },
});
