/// <reference types="vite/client" />
import { FEATURES, parseFeatures, type FeatureConfig, type GameApplication } from '@pokejs/pokeengine';
import { VirtualPad, getOptions, runGame, setOptions, type RunningGame } from '@pokejs/pokeengine';
import { loadEmeraldGame } from '@pokejs/pokeemerald';
import { loadFireRedGame } from '@pokejs/pokefirered';
import { loadHeartGoldGame } from '@pokejs/pokeheartgold';
import { DEV_MODE } from './devMode';
import { gameLink, type WebGame } from './games';
import { bindTouchControls } from './touchControls';

/** Cómo se carga cada juego de la portada. */
const LOADERS = { emerald: loadEmeraldGame, firered: loadFireRedGame, heartgold: loadHeartGoldGame } as const;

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
 * Desarrollo: la partida de prueba de ?save=<nombre> (packages/<juego>/saves), si se pide y existe. En los demás juegos valen también
 * las de Esmeralda, con `at` para ponerlas en uno de sus mapas.
 */
const devSave = async (params: URLSearchParams, game: WebGame['id']): Promise<unknown> => {
  const files = {
    ...import.meta.glob('../../../../packages/pokeemerald/saves/*.json', { import: 'default' }),
    ...(game === 'firered' ? import.meta.glob('../../../../packages/pokefirered/saves/*.json', { import: 'default' }) : {}),
    ...(game === 'heartgold' ? import.meta.glob('../../../../packages/pokeheartgold/saves/*.json', { import: 'default' }) : {}),
  };
  const nameOf = (file: string): string => file.replace(/^.*\/(.*)\.json$/, '$1');
  const own = Object.keys(files).filter((f) => f.includes(`/poke${game}/`));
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
 * Pone en marcha el juego elegido, con sus botones táctiles. Todo lo demás lo hace el motor (`runGame`).
 * @param root El elemento donde va la pantalla.
 * @param baseUrl La raíz de la web, con barra final.
 * @param game El juego elegido.
 */
export const bootstrap = async (root: HTMLElement, baseUrl: string, game: WebGame): Promise<GameApplication> => {
  const params = new URLSearchParams(DEV_MODE ? location.search : '');
  const pad = new VirtualPad();
  bindTouchControls(document, pad);
  const save = DEV_MODE ? await devSave(params, game.id) : undefined;
  const { app } = await runGame({
    parent: root,
    baseUrl: `${baseUrl}${game.path}`,
    game: LOADERS[game.id],
    pad,
    // Al volver a empezar se sigue en el mismo juego (y sin la partida de pruebas).
    onReset: () => location.assign(`${location.pathname}${gameLink(game.id)}`),
    ...(DEV_MODE ? { features: devFeatures(params), onReady: exposeToConsole } : {}),
    ...(save !== undefined ? { save } : {}),
  });
  return app;
};
