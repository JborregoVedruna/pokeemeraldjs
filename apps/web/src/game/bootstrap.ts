import { composeEasyChat } from './ui/EasyChatDialog';
import { VirtualPad, createPhaserGame } from '@pokejs/adapters-phaser';
import {
  InMemoryEventPublisher,
  ItemId,
  MapId,
  SystemClock,
  createGameApplication,
  type GameApplication,
  type IAudioPort,
  type IRendererPort,
  type NewGameInput,
} from '@pokejs/core';
import { createBrowserRandom } from './adapters/BrowserRandom';
import { loadDomainServices } from './adapters/domainServices';
import { FetchDataRepository } from './adapters/FetchDataRepository';
import { openSaveStorage } from './adapters/IndexedDbSaveStorage';
import { bindTouchControls } from './touchControls';
import { GamePanel, getLastSlot, setLastSlot } from './ui/GamePanel';
import { askNewGameProfile, showTitleScreen, type NewGameProfile } from './ui/TitleScreen';

/**
 * Partida nueva: empieza en Littleroot, delante de casa, justo después de
 * conocer al rival (el camión, el reloj y la visita a la casa de al lado ya han
 * pasado). Desde aquí la historia la llevan los scripts del juego: la gemela
 * pide ir a ayudar a Birch, en la Ruta 101 se le rescata y se elige el primer
 * Pokémon. Con chico la casa propia es la de Brendan y el rival es May; con
 * chica, al revés.
 */
const newGameFor = ({ gender, name }: NewGameProfile): NewGameInput => {
  const male = gender === 'male';
  const own = male ? 'BRENDANS' : 'MAYS';
  const rival = male ? 'MAYS' : 'BRENDANS';
  return {
    playerName: name,
    gender,
    mapId: MapId('LittlerootTown'),
    // Delante de la puerta de casa (5,8 la de Brendan; 14,8 la de May).
    position: { x: male ? 5 : 14, y: 9 },
    facing: 'down',
    starter: null,
    vars: {
      VAR_LITTLEROOT_INTRO_STATE: 7,
      VAR_LITTLEROOT_TOWN_STATE: 1,
      VAR_LITTLEROOT_RIVAL_STATE: 3,
      // Ya se ha visitado la casa del rival (la variable lleva el nombre del protagonista).
      [male ? 'VAR_LITTLEROOT_HOUSES_STATE_BRENDAN' : 'VAR_LITTLEROOT_HOUSES_STATE_MAY']: 2,
    },
    extraFlags: [
      'FLAG_HIDE_LITTLEROOT_TOWN_BRENDANS_HOUSE_TRUCK',
      'FLAG_HIDE_LITTLEROOT_TOWN_MAYS_HOUSE_TRUCK',
      'FLAG_HIDE_LITTLEROOT_TOWN_PLAYERS_HOUSE_VIGOROTH_1',
      'FLAG_HIDE_LITTLEROOT_TOWN_PLAYERS_HOUSE_VIGOROTH_2',
      'FLAG_HIDE_LITTLEROOT_TOWN_PLAYERS_BEDROOM_MOM',
      // En casa propia no están la madre ni el hermano del rival…
      `FLAG_HIDE_LITTLEROOT_TOWN_${own}_HOUSE_RIVAL_MOM`,
      `FLAG_HIDE_LITTLEROOT_TOWN_${own}_HOUSE_RIVAL_SIBLING`,
      // …ni en casa del rival la madre del jugador; y la Poké Ball del cuarto del rival ya no está.
      `FLAG_HIDE_LITTLEROOT_TOWN_${rival}_HOUSE_MOM`,
      `FLAG_HIDE_LITTLEROOT_TOWN_${rival}_HOUSE_2F_POKE_BALL`,
      // Huecos de decoración de los dormitorios (vacíos al empezar).
      ...Array.from({ length: 14 }, (_, i) => `FLAG_DECORATION_${i + 1}`),
    ],
    items: [
      { itemId: ItemId('poke_ball'), quantity: 5 },
      { itemId: ItemId('potion'), quantity: 3 },
    ],
  };
};

/**
 * Composition root del navegador: crea los adaptadores concretos, los inyecta en el
 * núcleo y conecta Phaser (canvas) y la UI de Astro (panel, título, mando táctil).
 */
export const bootstrap = async (root: HTMLElement, baseUrl: string): Promise<GameApplication> => {
  const events = new InMemoryEventPublisher((event, error) => console.error(`[${event.type}]`, error));
  const pad = new VirtualPad();
  const assetsBase = `${baseUrl}assets`;

  // El bus se crea antes que Phaser para que las escenas lo reciban por el registry;
  // el renderer real se resuelve después, de ahí el proxy perezoso.
  let renderer: IRendererPort | null = null;
  const lazyRenderer: IRendererPort = {
    setMode: (m) => renderer?.setMode(m) ?? Promise.resolve(),
    showMap: (map, p) => renderer?.showMap(map, p) ?? Promise.resolve(),
    showBattle: (s, c) => renderer?.showBattle(s, c) ?? Promise.resolve(),
    updateBattle: (s, c) => renderer?.updateBattle(s, c) ?? Promise.resolve(),
    play: (e) => renderer?.play(e) ?? Promise.resolve(),
    playSequence: (e) => renderer?.playSequence(e) ?? Promise.resolve(),
    fadeOut: (ms) => renderer?.fadeOut(ms) ?? Promise.resolve(),
    fadeIn: (ms) => renderer?.fadeIn(ms) ?? Promise.resolve(),
    showMessage: (pages, o) => renderer?.showMessage(pages, o) ?? Promise.resolve(true),
    closeMessage: () => renderer?.closeMessage() ?? Promise.resolve(),
    choose: (prompt, options, settings) => renderer?.choose(prompt, options, settings) ?? Promise.resolve(0),
    chooseFromList: (r) => renderer?.chooseFromList(r) ?? Promise.resolve(-1),
    chooseQuantity: (r) => renderer?.chooseQuantity(r) ?? Promise.resolve(0),
    showMoney: (a) => renderer?.showMoney(a) ?? Promise.resolve(),
    showCoins: (a) => renderer?.showCoins(a) ?? Promise.resolve(),
    askText: (prompt, o) => renderer?.askText(prompt, o) ?? Promise.resolve(o.initial),
    showFieldMoveMon: (s) => renderer?.showFieldMoveMon(s) ?? Promise.resolve(),
    playEvolution: (f, t, c) => renderer?.playEvolution(f, t, c) ?? Promise.resolve(true),
    playTrade: (s, r) => renderer?.playTrade(s, r) ?? Promise.resolve(),
    playFishing: (p, t) => renderer?.playFishing(p, t) ?? Promise.resolve(p.bite ? 'hooked' : 'no_nibble'),
    // El editor de frases (Easy Chat) es una ventana de la página.
    composeEasyChat: (r) => composeEasyChat(r),
    moveObject: (t, steps) => renderer?.moveObject(t, steps) ?? Promise.resolve(),
    setObjectVisible: (t, v, e) => renderer?.setObjectVisible(t, v, e) ?? Promise.resolve(),
    setObjectPosition: (t, p, f) => renderer?.setObjectPosition(t, p, f) ?? Promise.resolve(),
    faceObject: (t, d) => renderer?.faceObject(t, d) ?? Promise.resolve(),
    delay: (ms) => renderer?.delay(ms) ?? Promise.resolve(),
    setMetatiles: (c) => renderer?.setMetatiles(c) ?? Promise.resolve(),
    setFlashLevel: (l, a) => renderer?.setFlashLevel(l, a) ?? Promise.resolve(),
    setWeather: (w) => renderer?.setWeather(w) ?? Promise.resolve(),
    showRegionMap: (v) => renderer?.showRegionMap(v) ?? Promise.resolve(),
    updateBerryTree: (t, tree) => renderer?.updateBerryTree(t, tree) ?? Promise.resolve(),
    // El POKéNAV es parte de la UI externa (panel): lo abre el panel, no Phaser.
    openPokenav: () => panelRef.current?.openPokenav() ?? Promise.resolve(),
  };
  const panelRef: { current: GamePanel | null } = { current: null };
  const audioProxy: { current: IAudioPort | null } = { current: null };

  const data = new FetchDataRepository(`${baseUrl}data/`);
  const random = createBrowserRandom();
  const [{ services, catalog }, storage] = await Promise.all([loadDomainServices(data, random), openSaveStorage()]);
  const app = createGameApplication(
    {
      renderer: lazyRenderer,
      audio: {
        playMusic: (t, o) => audioProxy.current?.playMusic(t, o),
        stopMusic: (ms) => audioProxy.current?.stopMusic(ms),
        playSfx: (s) => audioProxy.current?.playSfx(s),
        playSound: (s) => audioProxy.current?.playSound(s),
        playFanfare: (t) => audioProxy.current?.playFanfare(t) ?? Promise.resolve(),
        playCry: (s) => audioProxy.current?.playCry(s) ?? Promise.resolve(),
        setVolume: (c, v) => audioProxy.current?.setVolume(c, v),
      },
      data,
      storage,
      events,
      random,
      clock: new SystemClock(),
    },
    services,
  );

  if (import.meta.env.DEV) {
    // Acceso de depuración desde la consola del navegador.
    Object.assign(window, { pokejs: app, pokejsPad: pad });
    events.subscribeAll((e) => console.debug('[evento]', e.type, e));
  }

  const phaser = await createPhaserGame({ parent: root, assetsBaseUrl: assetsBase, commandBus: app.commands, catalog, pad });
  renderer = phaser.renderer;
  if (import.meta.env.DEV) Object.assign(window, { pokejsGame: phaser.game });
  audioProxy.current = phaser.audio;
  bindTouchControls(document, pad);

  const startNewGame = async () => {
    const profile = await askNewGameProfile(pad);
    const started = await app.commands.dispatch({ type: 'game.new', options: newGameFor(profile) });
    if (!started.ok) console.error('[pokejs] No se pudo empezar la partida:', started.error.message);
  };
  const panel = new GamePanel(app, catalog, assetsBase, () => void startNewGame());
  panelRef.current = panel;

  // Pantalla de inicio: continuar (última ranura usada primero) o partida nueva.
  const choice = await showTitleScreen(await app.queries.listSaves(), getLastSlot(), pad);
  if (choice.kind === 'continue') {
    const loaded = await app.commands.dispatch({ type: 'game.load', slot: choice.slot });
    if (loaded.ok) setLastSlot(choice.slot);
    else await startNewGame();
  } else {
    await startNewGame();
  }
  await panel.refreshSaves();

  return app;
};
