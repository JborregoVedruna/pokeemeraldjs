import { defineConfig } from 'vitest/config';

/** `npm test` en la raíz ejecuta los tests de todos los paquetes con Vitest. */
export default defineConfig({
  test: {
    projects: ['packages/core', 'packages/data-pipeline', 'packages/adapters-phaser', 'apps/web'],
  },
});
