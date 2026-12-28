/// <reference types="vite/client" />
import { FEATURES, parseFeatures, type FeatureConfig, type GameApplication } from '@pokejs/pokeengine';
import { VirtualPad, getOptions, runGame, setOptions, type RunningGame } from '@pokejs/pokeengine';
import { loadEmeraldGame } from '@pokejs/pokeemerald';
import { loadFireRedGame } from '@pokejs/pokefirered';
import { bindTouchControls } from './touchControls';

/**
 * Modo desarrollo (PUBLIC_DEV_MODE en apps/web/.env o en el despliegue): ?save=<nombre> carga las partidas de prueba y
 * la consola tiene acceso a la partida (window.pokejs…). Sin la variable, el de Vite (npm run dev).
 */
const DEV_MODE = import.meta.env.PUBLIC_DEV_MODE !== undefined ? import.meta.env.PUBLIC_DEV_MODE === 'true' : import.meta.env.DEV;

/** Desarrollo: ?features=followers.enabled,wild.doubleChance=50 enciende funciones opcionales (pokejsFeatures, el catálogo). */
const devFeatures = (params: URLSearchParams): FeatureConfig => {
  const { features, unknown } = parseFeatures(params.get('features') ?? '');
  Object.assign(window, { pokejsFeatures: FEATURES });
  if (unknown.length > 0) console.error(`[pokejs] Funciones opcionales que no se entienden: ${unknown.join(', ')}`);
  return features;
};

/** Desarrollo: ?at=Mapa,x,y[,dirección][&mode=surf] pone la partida de pruebas en ese sitio. */
const placedAt = (save: unknown, params: URLSearchParams): unknown => {
  const [mapId, x, y, facing] = (params.get('at') ?? '').split(',');
  if (!mapId) return save;
  const { player, ...rest } = save as { player: Record<string, unknown> };
  return { ...rest, player: { ...player, movementMode: params.get('mode') ?? 'walk', location: { mapId, position: { x: Number(x), y: Number(y) }, facing: facing ?? 'down' } } };
};

/**
 * Desarrollo: la partida de prueba de ?save=<nombre> (packages/<juego>/saves), si se pide y existe. En Rojo Fuego valen también las de
 * Esmeralda, con `at` para ponerlas en Kanto.
 */
const devSave = async (params: URLSearchParams, fireRed: boolean): Promise<unknown> => {
  const files = {
    ...import.meta.glob('../../../../packages/pokeemerald/saves/*.json', { import: 'default' }),
    ...(fireRed ? import.meta.glob('../../../../packages/pokefirered/saves/*.json', { import: 'default' }) : {}),
  };
  const nameOf = (file: string): string => file.replace(/^.*\/(.*)\.json$/, '$1');
  const own = Object.keys(files).filter((f) => f.includes('/pokefirered/') === fireRed);
  Object.assign(window, { pokejsSaves: own.map(nameOf) });
  const name = params.get('save');
  if (!name) return undefined;
  const file = [...own, ...Object.keys(files)].find((f) => nameOf(f) === name);
  if (file) return placedAt(await files[file]!(), params);
  console.error(`[pokejs] No existe la partida de pruebas "${name}". Hay: ${own.map(nameOf).join(', ')}`);
  return undefined;
};

/** Desarrollo: la partida, el mando y las opciones, a mano desde la consola del navegador. */
const exposeToConsole = ({ app, phaser, pad }: RunningGame): void => {
  Object.assign(window, { pokejs: app, pokejsPad: pad, pokejsGame: phaser, pokejsOptions: { get: getOptions, set: setOptions } });
  app.events.subscribeAll((e) => console.debug('[evento]', e.type, e));
};

/**
 * Lo único que hace la web: elegir el juego y servirlo, con sus botones táctiles. Todo lo demás lo hace el motor (`runGame`).
 * @param root El elemento donde va la pantalla.
 * @param baseUrl La raíz de la web, con barra final.
 */
export const bootstrap = async (root: HTMLElement, baseUrl: string): Promise<GameApplication> => {
  const params = new URLSearchParams(DEV_MODE ? location.search : '');
  // ?game=firered, también en la web publicada: Rojo Fuego.
  const fireRed = new URLSearchParams(location.search).get('game') === 'firered';
  const pad = new VirtualPad();
  bindTouchControls(document, pad);
  const save = DEV_MODE ? await devSave(params, fireRed) : undefined;
  const { app } = await runGame({
    parent: root,
    baseUrl: fireRed ? `${baseUrl}firered/` : baseUrl,
    game: fireRed ? loadFireRedGame : loadEmeraldGame,
    pad,
    // Al volver a empezar se sigue en el mismo juego (y sin la partida de pruebas).
    onReset: () => location.assign(fireRed ? `${location.pathname}?game=firered` : location.pathname),
    ...(DEV_MODE ? { features: devFeatures(params), onReady: exposeToConsole } : {}),
    ...(save !== undefined ? { save } : {}),
  });
  return app;
};
