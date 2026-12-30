import { fileURLToPath } from 'node:url';
import { defineProject } from 'vitest/config';
import { serveGames } from '../../packages/pokeengine/files/layers.mjs';

/** La carpeta `public` de un juego. */
const publicOf = (name: string): string => fileURLToPath(new URL(`../../packages/${name}/public`, import.meta.url));

/** Pruebas en un Chromium de verdad (Playwright): las pantallas, el sonido y el guardado, con los datos del juego. */
export default defineProject({
  root: fileURLToPath(new URL('.', import.meta.url)),
  // Los datos y gráficos de los juegos, servidos como en la web.
  plugins: [{ name: 'pokejs-games', configureServer: (server) => serveGames(server, [{ path: '', dir: publicOf('pokeemerald') }, { path: 'firered/', dir: publicOf('pokefirered') }, { path: 'heartgold/', dir: publicOf('pokeheartgold') }]) }],
  publicDir: false,
  server: { fs: { allow: ['../..'] } },
  optimizeDeps: { include: ['phaser'] },
  test: {
    // El micrófono es el de mentira de Chromium, que da un pitido por segundo, y se da permiso solo.
    name: 'browser',
    include: ['test-browser/**/*.test.ts'],
    testTimeout: 300_000,
    hookTimeout: 120_000,
    browser: { enabled: true, provider: 'playwright', headless: true, screenshotFailures: false, viewport: { width: 960, height: 640 }, instances: [{ browser: 'chromium', launch: { args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } }] },
  },
});
