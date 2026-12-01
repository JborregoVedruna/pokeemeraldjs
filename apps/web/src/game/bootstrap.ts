import { VirtualPad, createPhaserGame, openMenu, playTruckIntro, setLastSlot } from '@pokejs/adapters-phaser';
import {
  InMemoryEventPublisher,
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

/**
 * Partida nueva tal como la crea el original (NewGameInitData + WarpToTruck): 3000 de
 * dinero, mochila vacía y dentro del camión de la mudanza. Desde ahí la historia la
 * llevan los scripts: al bajar del camión se llega a Villa Raíz (casa de Brendan con
 * chico, de May con chica) y empieza la escena con mamá.
 */
const newGameFor = ({ gender, name }: { readonly gender: 'male' | 'female'; readonly name: string }): NewGameInput => ({
  playerName: name,
  gender,
  // Como en el original (WarpToTruck): dentro del camión de la mudanza, en el centro del mapa (5×5).
  mapId: MapId('InsideOfTruck'),
  position: { x: 2, y: 2 },
  facing: 'down',
  starter: null,
  money: 3000,
  // Huecos de decoración de los dormitorios (vacíos al empezar).
  extraFlags: Array.from({ length: 14 }, (_, i) => `FLAG_DECORATION_${i + 1}`),
});

/**
 * Composition root del navegador: crea los adaptadores concretos, los inyecta en el
 * núcleo y conecta Phaser (el juego entero, menús incluidos) y el mando táctil.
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
    showBerryPowder: (a) => renderer?.showBerryPowder(a) ?? Promise.resolve(),
    askText: (prompt, o) => renderer?.askText(prompt, o) ?? Promise.resolve(o.initial),
    showFieldMoveMon: (s) => renderer?.showFieldMoveMon(s) ?? Promise.resolve(),
    playEvolution: (f, t, c) => renderer?.playEvolution(f, t, c) ?? Promise.resolve(true),
    playTrade: (s, r) => renderer?.playTrade(s, r) ?? Promise.resolve(),
    playSlotMachine: (g, v) => renderer?.playSlotMachine(g, v) ?? Promise.resolve(),
    playRoulette: (g, v) => renderer?.playRoulette(g, v) ?? Promise.resolve(),
    playFishing: (p, t) => renderer?.playFishing(p, t) ?? Promise.resolve(p.bite ? 'hooked' : 'no_nibble'),
    composeEasyChat: (r) => renderer?.composeEasyChat(r) ?? Promise.resolve(null),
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
    openPokenav: () => renderer?.openPokenav() ?? Promise.resolve(),
  };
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

  const phaser = await createPhaserGame({ parent: root, assetsBaseUrl: assetsBase, commandBus: app.commands, catalog, pad, app });
  renderer = phaser.renderer;
  if (import.meta.env.DEV) Object.assign(window, { pokejsGame: phaser.game });
  audioProxy.current = phaser.audio;
  bindTouchControls(document, pad);

  // Pantalla de título (dentro del canvas): continuar o partida nueva con la presentación.
  const choice = await openMenu(phaser.game, { kind: 'title' });
  if (choice.kind === 'continue') {
    const loaded = await app.commands.dispatch({ type: 'game.load', slot: choice.slot });
    if (loaded.ok) {
      setLastSlot(choice.slot);
      return app;
    }
    console.error('[pokejs] No se pudo cargar la partida:', loaded.error.message);
  }
  const profile = await openMenu(phaser.game, { kind: 'newgame' });
  const started = await app.commands.dispatch({ type: 'game.new', options: newGameFor(profile) });
  if (!started.ok) console.error('[pokejs] No se pudo empezar la partida:', started.error.message);
  // El camión arranca, frena y abre la puerta (ExecuteTruckSequence).
  const intro = await app.queries.intro().catch(() => null);
  if (started.ok && intro) await playTruckIntro(phaser.game, intro.truck);

  return app;
};
