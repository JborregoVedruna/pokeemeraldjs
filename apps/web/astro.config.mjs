// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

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
  vite: {
    plugins: [tailwindcss()],
  },
});
