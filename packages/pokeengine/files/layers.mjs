// @ts-check
/**
 * Los ficheros con los que se juega, por capas: los comunes son del motor (`pokeengine/public`) y cada juego pone los suyos en su
 * `public`. Donde los dos tienen el mismo, vale el del juego, salvo el catálogo de Pokémon, que es siempre el del motor.
 */
import { createReadStream, cpSync, existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Los ficheros comunes. */
export const ENGINE_PUBLIC = fileURLToPath(new URL('../public', import.meta.url));

/**
 * El catálogo: los Pokémon, sus estadísticas, tipos, movimientos y habilidades son los de verdad. Un juego usa los que quiera, pero
 * no puede cambiarlos ni inventar otros.
 */
export const CATALOG = ['species', 'moves', 'abilities', 'type_chart', 'battle_generations'].map((name) => `data/${name}.json`);

/**
 * Comprueba que un juego no trae su propio catálogo. Falla si lo trae.
 * @param {string} game La carpeta `public` del juego.
 */
export const checkGame = (game) => {
  const own = CATALOG.filter((file) => existsSync(join(game, file)));
  if (own.length > 0) throw new Error(`${game}: el catálogo de Pokémon es del motor y un juego no puede traer el suyo (${own.join(', ')})`);
};

/**
 * El fichero que se sirve con esa ruta, o `null` si no lo tiene nadie.
 * @param {string} game La carpeta `public` del juego.
 * @param {string} path La ruta que pide el juego (`data/species.json`).
 * @param {string} [engine] La carpeta `public` del motor.
 * @returns {string | null}
 */
export const layeredFile = (game, path, engine = ENGINE_PUBLIC) => {
  const roots = CATALOG.includes(path) ? [engine] : [game, engine];
  for (const root of roots) {
    const file = resolve(root, path);
    if (file.startsWith(resolve(root) + sep) && existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
};

/** El tipo de cada clase de fichero que usa el juego. */
const TYPES = /** @type {Record<string, string>} */ ({
  '.json': 'application/json', '.png': 'image/png', '.wav': 'audio/wav', '.js': 'text/javascript', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml',
});

/** @typedef {{ path: string, dir: string, devOnly?: boolean }} Game */

/**
 * Sirve los ficheros de cada juego en un servidor de Vite.
 * @param {import('vite').ViteDevServer} server
 * @param {Game[]} games
 */
export const serveGames = (server, games) => {
  for (const { dir } of games) checkGame(dir);
  // Las rutas más largas, antes: la raíz las cogería todas.
  const byPath = [...games].sort((a, b) => b.path.length - a.path.length);
  const base = server.config.base;
  server.middlewares.use((req, res, next) => {
    let url = decodeURIComponent((req.url ?? '').split('?')[0] ?? '');
    if (url.startsWith(base)) url = url.slice(base.length);
    url = url.replace(/^\//, '');
    const game = byPath.find(({ path }) => url.startsWith(path));
    const file = game && layeredFile(game.dir, url.slice(game.path.length));
    if (!file) return next();
    const { mtimeMs, size } = statSync(file);
    const etag = `"${size}-${mtimeMs}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-cache');
    if (req.headers['if-none-match'] === etag) {
      res.statusCode = 304;
      return res.end();
    }
    res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
    res.setHeader('Content-Length', size);
    createReadStream(file).pipe(res);
  });
};

/**
 * Una integración de Astro que sirve los ficheros de cada juego mientras se desarrolla y los copia al compilar.
 * @param {Game[]} games Cada juego: bajo qué ruta va (`''`, la raíz), su carpeta `public`
 *   y si solo es para desarrollo (no se publica).
 * @returns {import('astro').AstroIntegration}
 */
export const gameFiles = (games) => ({
  name: 'pokejs-game-files',
  hooks: {
    'astro:server:setup': ({ server }) => serveGames(server, games),
    'astro:build:done': ({ dir }) => {
      for (const game of games) {
        checkGame(game.dir);
        if (game.devOnly) continue;
        const out = join(fileURLToPath(dir), game.path);
        cpSync(ENGINE_PUBLIC, out, { recursive: true });
        cpSync(game.dir, out, { recursive: true });
      }
    },
  },
});
