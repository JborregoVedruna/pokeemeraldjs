// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { gameFiles } from '@pokejs/pokeengine/files';

/** @param {string} name La carpeta `public` de un juego. */
const publicOf = (name) => fileURLToPath(new URL(`../../packages/${name}/public`, import.meta.url));

// En GitHub Pages la pipeline rellena estas variables a partir del repositorio
// (p. ej. site = https://usuario.github.io, base = /pokejs). En local quedan vacías.
const site = process.env.ASTRO_SITE || undefined;
// Siempre con barra final: el juego construye las rutas como `${BASE_URL}data/…`.
const base = (process.env.ASTRO_BASE || '/').replace(/\/?$/, '/');

// https://astro.build/config
export default defineConfig({
  site,
  base,
  // Sin la barra de herramientas de desarrollo de Astro: se veía abajo, sobre la pantalla del juego
  // (sobre todo con la pantalla en negro).
  devToolbar: { enabled: false },
  // Los datos y gráficos de cada juego, sobre los comunes del motor. Rojo Fuego, con ?game=firered, y HeartGold, con ?game=heartgold.
  integrations: [gameFiles([{ path: '', dir: publicOf('pokeemerald') }, { path: 'firered/', dir: publicOf('pokefirered') }, { path: 'heartgold/', dir: publicOf('pokeheartgold') }])],
  vite: {
    plugins: [tailwindcss()],
  },
});
