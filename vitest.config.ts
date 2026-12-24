import { defineConfig } from 'vitest/config';

/** `npm test`: los tests que no necesitan navegador, de todos los paquetes. Son los que se pasan antes de publicar. */
export default defineConfig({
  test: {
    projects: ['packages/core', 'packages/data-pipeline', 'packages/pokeengine', 'apps/web'],
  },
});
