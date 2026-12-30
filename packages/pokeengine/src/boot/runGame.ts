import {
  InMemoryEventPublisher, MapId, SystemClock, createGameApplication, registerTexts,
  type FeatureConfig, type GameApplication, type IAudioPort, type IRendererPort, type NewGameInput,
} from '@pokejs/core';
import type Phaser from 'phaser';
import { createPhaserGame } from '../createPhaserGame';
import type { GameDefinition, NewGameStart } from '../game/GameDefinition';
import { VirtualPad } from '../input/VirtualPad';
import type { NewGameProfile } from '../menus/TitleScreen';
import { getActiveEvents, SAVE_SLOT, useSettingsOf } from '../menus/settings';
import { adoptOldSave } from './singleSave';
import { openMenu } from '../scenes/MenuScene';
import { holdOverworldBlack, runOverworldCutscene } from '../scenes/OverworldScene';
import { audioProxy } from './audioProxy';
import { createBrowserRandom } from './BrowserRandom';
import { loadDomainServices } from './domainServices';
import { FetchDataRepository } from './FetchDataRepository';
import { openSaveStorage } from './IndexedDbSaveStorage';
import { rendererProxy } from './rendererProxy';

/** Lo que hace falta para poner en marcha un juego. */
export interface RunGameOptions {
  /** El elemento de la página donde va la pantalla. */
  readonly parent: HTMLElement;
  /** De dónde se sirven los ficheros: sus datos, en `<baseUrl>data/`, y sus gráficos y sonidos, en `<baseUrl>assets/`. */
  readonly baseUrl: string;
  /** Lo propio del juego, o cómo cargarlo de sus datos. */
  readonly game: GameDefinition | ((dataBaseUrl: string) => Promise<GameDefinition>);
  /** El mando virtual que pulsan los botones de quien lo sirve (los táctiles). Por defecto, uno que nadie pulsa. */
  readonly pad?: VirtualPad;
  /** Funciones opcionales que se cambian sobre las del juego (para probar). */
  readonly features?: FeatureConfig;
  /** Una partida que se carga saltándose el título (para probar). */
  readonly save?: unknown;
  /** Volver al título (DoSoftReset). Por defecto, recargar la página sin sus parámetros. */
  readonly onReset?: () => void;
  /** Se llama en cuanto hay partida y pantalla, antes del título. */
  readonly onReady?: (handle: RunningGame) => void;
}

/** Un juego en marcha. */
export interface RunningGame {
  readonly app: GameApplication;
  readonly phaser: Phaser.Game;
  readonly pad: VirtualPad;
}

/** La ranura en la que se mete la partida de `RunGameOptions.save`. */
const TRIAL_SLOT = 'pruebas';

/**
 * Los datos con los que se crea la partida nueva.
 * @param profile Lo que ha elegido el jugador en la presentación.
 * @param start Dónde y con qué empieza, según el juego.
 */
export const newGameInput = ({ gender, name, rivalName }: NewGameProfile, start: NewGameStart): NewGameInput => ({
  playerName: name,
  gender,
  ...(rivalName ? { rivalName } : {}),
  mapId: MapId(start.mapId),
  position: start.position,
  facing: start.facing,
  starter: null,
  money: start.money ?? 0,
  extraFlags: [...(start.flags ?? [])],
});

/**
 * Pone en marcha un juego hecho con el motor: carga sus datos, conecta el núcleo con Phaser, enseña el título y empieza o continúa
 * la partida. No sabe quién lo sirve: solo necesita un elemento de la página y la dirección de los ficheros.
 * @returns El juego en marcha, cuando ya se está jugando.
 */
export const runGame = async (options: RunGameOptions): Promise<RunningGame> => {
  const { parent, baseUrl, pad = new VirtualPad() } = options;
  const onReset = options.onReset ?? (() => location.assign(location.pathname));
  const events = new InMemoryEventPublisher((event, error) => console.error(`[${event.type}]`, error));
  // El núcleo se crea antes que Phaser, para que las escenas reciban su bus: de ahí los intermediarios.
  let renderer: IRendererPort | null = null;
  let audio: IAudioPort | null = null;
  const data = new FetchDataRepository(`${baseUrl}data/`, options.features ?? {});
  const random = createBrowserRandom();
  const game = typeof options.game === 'function' ? await options.game(`${baseUrl}data/`) : options.game;
  useSettingsOf(game.saves);
  const [{ services, catalog }, storage, strings] = await Promise.all([loadDomainServices(data, random, game.battleAi), openSaveStorage(game.saves), data.getStrings().catch(() => ({}))]);
  // Los textos del juego (strings-en.json); los del motor ya vienen en core-en.json, ui-en.json y battle-en.json.
  registerTexts('en', strings);
  const app = createGameApplication(
    { renderer: rendererProxy(() => renderer, onReset), audio: audioProxy(() => audio), data, storage, events, random, clock: new SystemClock() },
    services,
  );
  const phaser = await createPhaserGame({ parent, assetsBaseUrl: `${baseUrl}assets`, commandBus: app.commands, catalog, pad, app, game });
  renderer = phaser.renderer;
  audio = phaser.audio;
  const running: RunningGame = { app, phaser: phaser.game, pad };
  options.onReady?.(running);
  if (options.save !== undefined && (await loadTrial(app, options.save))) return running;
  await playFromTitle(running, game);
  return running;
};

/** Carga la partida de prueba; `false` si no vale. */
const loadTrial = async (app: GameApplication, save: unknown): Promise<boolean> => {
  const imported = await app.commands.dispatch({ type: 'game.import_save', slot: TRIAL_SLOT, data: save });
  const loaded = imported.ok ? await app.commands.dispatch({ type: 'game.load', slot: TRIAL_SLOT }) : imported;
  if (!loaded.ok) console.error('[pokejs] No se pudo cargar la partida de pruebas:', loaded.error.message);
  return loaded.ok;
};

/** El título y, según lo que se elija, la partida guardada o la nueva con su presentación. */
const playFromTitle = async ({ app, phaser }: RunningGame, game: GameDefinition): Promise<void> => {
  await adoptOldSave(app, [TRIAL_SLOT]);
  const choice = await openMenu(phaser, { kind: 'title' });
  // Los eventos encendidos en el menú principal pasan en la partida en la que se entra.
  await app.commands.dispatch({ type: 'events.activate', ids: getActiveEvents() });
  if (choice.kind === 'continue') {
    const loaded = await app.commands.dispatch({ type: 'game.load', slot: SAVE_SLOT });
    if (loaded.ok) return;
    console.error('[pokejs] No se pudo cargar la partida:', loaded.error.message);
  }
  if (!game.start) throw new Error('El juego no dice dónde empieza la partida nueva (GameDefinition.start)');
  const profile = await openMenu(phaser, { kind: 'newgame' });
  // El mapa no debe verse hasta que empiece lo de `afterNewGame` (negro desde el final de la presentación).
  holdOverworldBlack(phaser);
  const started = await app.commands.dispatch({ type: 'game.new', options: newGameInput(profile, game.start) });
  if (!started.ok) console.error('[pokejs] No se pudo empezar la partida:', started.error.message);
  await (game.afterNewGame ? game.afterNewGame(phaser) : runOverworldCutscene(phaser, async () => undefined));
};
