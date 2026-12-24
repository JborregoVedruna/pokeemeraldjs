/// <reference types="vite/client" />
import { VirtualPad, createPhaserGame, holdOverworldBlack, openMenu, runOverworldCutscene, setLastSlot, getOptions, setOptions, type GameDefinition, type NewGameProfile } from '@pokejs/adapters-phaser';
import { loadEmeraldGame } from '@pokejs/adapters-phaser/emerald';
import { loadFireRedGame } from '@pokejs/adapters-phaser/firered';
import {
  FEATURES,
  InMemoryEventPublisher,
  MapId,
  SystemClock,
  createGameApplication,
  parseFeatures,
  registerTexts,
  type FeatureConfig,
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
 * Modo desarrollo (PUBLIC_DEV_MODE en apps/web/.env o en el despliegue): ?save=<nombre> carga las partidas de prueba y
 * la consola tiene acceso a la partida (window.pokejs…). Sin la variable, el de Vite (npm run dev).
 */
const DEV_MODE = import.meta.env.PUBLIC_DEV_MODE !== undefined ? import.meta.env.PUBLIC_DEV_MODE === 'true' : import.meta.env.DEV;

/** Desarrollo: ?features=followers.enabled,wild.doubleChance=50 enciende funciones opcionales (pokejsFeatures, el catálogo). */
const devFeatures = (): FeatureConfig => {
  const { features, unknown } = parseFeatures(new URLSearchParams(location.search).get('features') ?? '');
  Object.assign(window, { pokejsFeatures: FEATURES });
  if (unknown.length > 0) console.error(`[pokejs] Funciones opcionales que no se entienden: ${unknown.join(', ')}`);
  return features;
};

/** Desarrollo: ?at=Mapa,x,y[,dirección][&mode=surf] pone la partida de pruebas en ese sitio. */
const placedAt = (save: unknown): unknown => {
  const params = new URLSearchParams(location.search);
  const [mapId, x, y, facing] = (params.get('at') ?? '').split(',');
  if (!mapId) return save;
  const { player, ...rest } = save as { player: Record<string, unknown> };
  return { ...rest, player: { ...player, movementMode: params.get('mode') ?? 'walk', location: { mapId, position: { x: Number(x), y: Number(y) }, facing: facing ?? 'down' } } };
};

/**
 * Partida nueva tal como la crea el original (NewGameInitData + WarpToTruck): 3000 de
 * dinero, mochila vacía y dentro del camión de la mudanza. Desde ahí la historia la
 * llevan los scripts: al bajar del camión se llega a Villa Raíz (casa de Brendan con
 * chico, de May con chica) y empieza la escena con mamá.
 */
const newGameFor = ({ gender, name, rivalName }: NewGameProfile, start: GameDefinition['start']): NewGameInput => ({
  playerName: name,
  gender,
  ...(rivalName ? { rivalName } : {}),
  // Como en el original (WarpToTruck): dentro del camión de la mudanza, en el centro del mapa (5×5).
  mapId: MapId(start?.mapId ?? 'InsideOfTruck'),
  position: start?.position ?? { x: 2, y: 2 },
  facing: start?.facing ?? 'down',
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
  // Desarrollo: ?game=firered juega con lo extraído como Rojo Fuego (npm run data:extract:firered, en public/firered).
  const fireRed = DEV_MODE && new URLSearchParams(location.search).get('game') === 'firered';
  if (fireRed) baseUrl = `${baseUrl}firered/`;
  const events = new InMemoryEventPublisher((event, error) => console.error(`[${event.type}]`, error));
  const pad = new VirtualPad();
  const assetsBase = `${baseUrl}assets`;

  // El bus se crea antes que Phaser para que las escenas lo reciban por el registry;
  // el renderer real se resuelve después, de ahí el proxy perezoso.
  let renderer: IRendererPort | null = null;
  const lazyRenderer: IRendererPort = {
    setMode: (m) => renderer?.setMode(m) ?? Promise.resolve(),
    showMap: (map, p) => renderer?.showMap(map, p) ?? Promise.resolve(),
    battleTransition: (v) => renderer?.battleTransition?.(v) ?? Promise.resolve(),
    battleDemo: (d) => renderer?.battleDemo?.(d) ?? Promise.resolve(),
    showBattle: (s, c) => renderer?.showBattle(s, c) ?? Promise.resolve(),
    updateBattle: (s, c) => renderer?.updateBattle(s, c) ?? Promise.resolve(),
    play: (e) => renderer?.play(e) ?? Promise.resolve(),
    playSequence: (e) => renderer?.playSequence(e) ?? Promise.resolve(),
    battleMessage: (pages) => renderer?.battleMessage(pages) ?? Promise.resolve(),
    battleAsk: (pages) => renderer?.battleAsk(pages) ?? Promise.resolve(false),
    battleChooseFainted: () => renderer?.battleChooseFainted() ?? Promise.resolve(0),
    battleDexPage: (id, n, shiny) => renderer?.battleDexPage?.(id, n, shiny) ?? Promise.resolve(),
    battleAskName: (o) => renderer?.battleAskName?.(o) ?? Promise.resolve(''),
    battleChooseForBox: (party, locked) => renderer?.battleChooseForBox?.(party, locked) ?? Promise.resolve(-1),
    showMultiParties: (own, partner, frames) => renderer?.showMultiParties?.(own, partner, frames) ?? Promise.resolve(),
    chooseMoveToForget: (r) => renderer?.chooseMoveToForget(r) ?? Promise.resolve(4),
    choosePokeblock: (blocks, mode) => renderer?.choosePokeblock?.(blocks, mode) ?? Promise.resolve(-1),
    runBerryBlender: (controller) => renderer?.runBerryBlender?.(controller) ?? Promise.resolve(),
    tossPyramidItems: () => renderer?.tossPyramidItems?.() ?? Promise.resolve(),
    choosePartyMon: () => renderer?.choosePartyMon?.() ?? Promise.resolve(-1),
    showContestPainting: (painting) => renderer?.showContestPainting?.(painting) ?? Promise.resolve(),
    playRayquazaScene: (full) => renderer?.playRayquazaScene?.(full) ?? Promise.resolve(),
    runContest: (controller) => renderer?.runContest?.(controller) ?? Promise.resolve(),
    showContestResults: (controller) => renderer?.showContestResults?.(controller) ?? Promise.resolve(),
    showContestMonPic: (species) => renderer?.showContestMonPic?.(species) ?? Promise.resolve(),
    showExhibit: (v) => renderer?.showExhibit?.(v) ?? Promise.resolve(),
    hideExhibit: () => renderer?.hideExhibit?.() ?? Promise.resolve(),
    hideContestMonPic: () => renderer?.hideContestMonPic?.() ?? Promise.resolve(),
    chooseHalfParty: (max, rules) => renderer?.chooseHalfParty(max, rules) ?? Promise.resolve(null),
    showMapPreview: (v) => renderer?.showMapPreview?.(v) ?? Promise.resolve(),
    playFerry: (v) => renderer?.playFerry?.(v) ?? Promise.resolve(),
    playShipDeparture: (id) => renderer?.playShipDeparture?.(id) ?? Promise.resolve(),
    playMining: (c) => renderer?.playMining?.(c) ?? Promise.resolve(),
    bringPick: (v) => renderer?.bringPick?.(v) ?? Promise.resolve(Array.from({ length: v.pick }, (_, i) => i)),
    factorySelect: (m) => renderer?.factorySelect?.(m) ?? Promise.resolve([0, 1, 2]),
    showDomeTree: (v) => renderer?.showDomeTree?.(v) ?? Promise.resolve(),
    playDomeConfetti: () => renderer?.playDomeConfetti?.() ?? Promise.resolve(),
    setLightRadius: (r) => renderer?.setLightRadius?.(r) ?? Promise.resolve(),
    showMapName: (n, f) => renderer?.showMapName?.(n, f) ?? Promise.resolve(),
    factorySwap: (p, o) => renderer?.factorySwap?.(p, o) ?? Promise.resolve(null),
    readMail: (v) => renderer?.readMail(v) ?? Promise.resolve(),
    shakeCamera: (s) => renderer?.shakeCamera(s) ?? Promise.resolve(),
    startOrbEffect: (o) => renderer?.startOrbEffect?.(o) ?? Promise.resolve(),
    spawnCameraObject: (at) => renderer?.spawnCameraObject?.(at) ?? Promise.resolve(),
    showRecordsBoard: (b) => renderer?.showRecordsBoard?.(b) ?? Promise.resolve(),
    playHealMachine: (n, l, h) => renderer?.playHealMachine?.(n, l, h) ?? Promise.resolve(),
    showHallOfFame: (v, h) => renderer?.showHallOfFame?.(v, h) ?? Promise.resolve(),
    showCredits: (v) => renderer?.showCredits?.(v) ?? Promise.resolve(),
    showHallOfFamePC: (v) => renderer?.showHallOfFamePC?.(v) ?? Promise.resolve(),
    showBraille: (c, o) => renderer?.showBraille?.(c, o) ?? Promise.resolve(),
    closeBraille: () => renderer?.closeBraille?.() ?? Promise.resolve(),
    porthole: (v, s) => renderer?.porthole?.(v, s) ?? Promise.resolve(),
    isWorldFrozen: () => renderer?.isWorldFrozen?.() ?? false,
    blendFlash: (c, t, s) => renderer?.blendFlash?.(c, t, s) ?? Promise.resolve(),
    useItemOnScreen: (id) => renderer?.useItemOnScreen?.(id) ?? Promise.resolve(),
    showDiploma: (v) => renderer?.showDiploma?.(v) ?? Promise.resolve(),
    showTrainerHillRecords: (v) => renderer?.showTrainerHillRecords?.(v) ?? Promise.resolve(),
    saveGame: (write) => renderer?.saveGame?.(write) ?? Promise.resolve(false),
    // DoSoftReset: de vuelta al título (sin la partida de pruebas de ?save=).
    softReset: async () => {
      location.assign(location.pathname);
      await new Promise(() => undefined);
    },
    setTimeTint: (t) => renderer?.setTimeTint?.(t),
    showWhiteoutMessage: (p) => renderer?.showWhiteoutMessage?.(p) ?? Promise.resolve(),
    moveCameraObject: (s) => renderer?.moveCameraObject?.(s) ?? Promise.resolve(),
    removeCameraObject: () => renderer?.removeCameraObject?.() ?? Promise.resolve(),
    fadeOutOrbEffect: () => renderer?.fadeOutOrbEffect?.() ?? Promise.resolve(),
    setObjectFrame: (t, f) => renderer?.setObjectFrame?.(t, f) ?? Promise.resolve(),
    slideObject: (t, to, f) => renderer?.slideObject?.(t, to, f) ?? Promise.resolve(),
    shatterObject: (t, e, b) => renderer?.shatterObject?.(t, e, b) ?? Promise.resolve(),
    setObjectAboveGrass: (t, o) => renderer?.setObjectAboveGrass?.(t, o) ?? Promise.resolve(),
    clearEmergingGrass: () => renderer?.clearEmergingGrass?.() ?? Promise.resolve(),
    descendObject: (t, p) => renderer?.descendObject(t, p) ?? Promise.resolve(),
    playFieldEffect: (n, at, d, o) => renderer?.playFieldEffect(n, at, d, o) ?? Promise.resolve(),
    runMoveRelearner: (v, f) => renderer?.runMoveRelearner(v, f) ?? Promise.resolve(),
    playFallingSprite: (s) => renderer?.playFallingSprite(s) ?? Promise.resolve(),
    playCableCar: (d) => renderer?.playCableCar(d) ?? Promise.resolve(),
    fadeOut: (ms, white) => renderer?.fadeOut(ms, white) ?? Promise.resolve(),
    fadeIn: (ms, white) => renderer?.fadeIn(ms, white) ?? Promise.resolve(),
    showMatchCall: (pages) => renderer?.showMatchCall?.(pages) ?? Promise.resolve(),
    showBardSong: (song) => renderer?.showBardSong?.(song) ?? Promise.resolve(),
    showMessage: (pages, o) => renderer?.showMessage(pages, o) ?? Promise.resolve(true),
    waitForButton: () => renderer?.waitForButton?.() ?? Promise.resolve(),
    closeMessage: () => renderer?.closeMessage() ?? Promise.resolve(),
    choose: (prompt, options, settings) => renderer?.choose(prompt, options, settings) ?? Promise.resolve(0),
    chooseFromList: (r) => renderer?.chooseFromList(r) ?? Promise.resolve(-1),
    chooseQuantity: (r) => renderer?.chooseQuantity(r) ?? Promise.resolve(0),
    runMartBuy: (c) => renderer?.runMartBuy?.(c) ?? Promise.resolve(),
    runMartSell: (c) => renderer?.runMartSell?.(c) ?? Promise.resolve(),
    runPokemonStorage: (c) => renderer?.runPokemonStorage?.(c) ?? Promise.resolve(),
    runDecorationMenu: (c) => renderer?.runDecorationMenu(c) ?? Promise.resolve(),
    pickDecorationSpot: (r) => renderer?.pickDecorationSpot(r) ?? Promise.resolve(null),
    endDecorationSpot: () => renderer?.endDecorationSpot() ?? Promise.resolve(),
    showRotatingGates: (g) => renderer?.showRotatingGates(g) ?? Promise.resolve(),
    rotateGate: (i, r, f) => renderer?.rotateGate(i, r, f) ?? Promise.resolve(),
    showTextWindow: (r, l) => renderer?.showTextWindow(r, l) ?? Promise.resolve(),
    closeTextWindow: () => renderer?.closeTextWindow() ?? Promise.resolve(),
    chooseBagItem: (m) => renderer?.chooseBagItem(m) ?? Promise.resolve(null),
    chooseFlyDestination: (r) => renderer?.chooseFlyDestination?.(r) ?? Promise.resolve(-1),
    showMoney: (a) => renderer?.showMoney(a) ?? Promise.resolve(),
    showBattlePoints: (p) => renderer?.showBattlePoints?.(p) ?? Promise.resolve(),
    closeBattlePoints: () => renderer?.closeBattlePoints?.() ?? Promise.resolve(),
    setCameraPanning: (x, y) => renderer?.setCameraPanning?.(x, y) ?? Promise.resolve(),
    showCoins: (a) => renderer?.showCoins(a) ?? Promise.resolve(),
    showDexNavSearch: (v) => renderer?.showDexNavSearch?.(v) ?? Promise.resolve(),
    showBerryPowder: (a) => renderer?.showBerryPowder(a) ?? Promise.resolve(),
    askText: (prompt, o) => renderer?.askText(prompt, o) ?? Promise.resolve(o.initial),
    showFieldMoveMon: (m, o) => renderer?.showFieldMoveMon(m, o) ?? Promise.resolve(),
    playWarpEffect: (e, p) => renderer?.playWarpEffect?.(e, p) ?? Promise.resolve(),
    playEvolution: (v) => renderer?.playEvolution(v) ?? Promise.resolve(true),
    closeEvolution: () => renderer?.closeEvolution?.() ?? Promise.resolve(),
    playTrade: (v) => renderer?.playTrade(v) ?? Promise.resolve(),
    playSlotMachine: (g, v) => renderer?.playSlotMachine(g, v) ?? Promise.resolve(),
    playRoulette: (g, v) => renderer?.playRoulette(g, v) ?? Promise.resolve(),
    playFishing: (p, t) => renderer?.playFishing(p, t) ?? Promise.resolve(p.bite ? 'hooked' : 'no_nibble'),
    composeEasyChat: (r) => renderer?.composeEasyChat(r) ?? Promise.resolve(null),
    chooseStarter: (s) => renderer?.chooseStarter?.(s) ?? Promise.resolve(0),
    playEggHatch: (s, shiny, p, g) => renderer?.playEggHatch?.(s, shiny, p, g) ?? Promise.resolve(),
    moveObject: (t, steps) => renderer?.moveObject(t, steps) ?? Promise.resolve(),
    setObjectVisible: (t, v, e) => renderer?.setObjectVisible(t, v, e) ?? Promise.resolve(),
    setObjectPosition: (t, p, f) => renderer?.setObjectPosition(t, p, f) ?? Promise.resolve(),
    faceObject: (t, d) => renderer?.faceObject(t, d) ?? Promise.resolve(),
    delay: (ms) => renderer?.delay(ms) ?? Promise.resolve(),
    setMetatiles: (c) => renderer?.setMetatiles(c) ?? Promise.resolve(),
    setFlashLevel: (l, a) => renderer?.setFlashLevel(l, a) ?? Promise.resolve(),
    setWeather: (w) => renderer?.setWeather(w) ?? Promise.resolve(),
    showRegionMap: (v, fly) => renderer?.showRegionMap(v, fly) ?? Promise.resolve(-1),
    playRockClimb: (step) => renderer?.playRockClimb?.(step) ?? Promise.resolve(),
    playPlayerPose: () => renderer?.playPlayerPose?.() ?? Promise.resolve(),
    showDowsing: (v) => renderer?.showDowsing?.(v) ?? Promise.resolve(),
    showItemDescription: (v) => renderer?.showItemDescription?.(v) ?? Promise.resolve(),
    updateBerryTree: (t, tree) => renderer?.updateBerryTree(t, tree) ?? Promise.resolve(),
    openPokenav: () => renderer?.openPokenav() ?? Promise.resolve(),
  };
  const audioProxy: { current: IAudioPort | null } = { current: null };

  const data = new FetchDataRepository(`${baseUrl}data/`, DEV_MODE ? devFeatures() : {});
  const random = createBrowserRandom();
  const [{ services, catalog }, storage, strings] = await Promise.all([
    loadDomainServices(data, random),
    openSaveStorage(),
    data.getStrings().catch(() => ({})),
  ]);
  // Textos del original (strings-en.json) para todo el juego; los del motor ya vienen en core-en.json y ui-en.json.
  registerTexts('en', strings);
  const app = createGameApplication(
    {
      renderer: lazyRenderer,
      audio: {
        playMusic: (t, o) => audioProxy.current?.playMusic(t, o),
        stopMusic: (ms) => audioProxy.current?.stopMusic(ms),
        playSfx: (s) => audioProxy.current?.playSfx(s),
        fadeOutUnless: (t, ms) => audioProxy.current?.fadeOutUnless?.(t, ms),
        fadeMusic: (d, ms) => audioProxy.current?.fadeMusic?.(d, ms) ?? Promise.resolve(),
        waitMusicEnd: () => audioProxy.current?.waitMusicEnd?.() ?? Promise.resolve(),
        playSound: (s, o) => audioProxy.current?.playSound(s, o),
        stopSound: (s) => audioProxy.current?.stopSound?.(s),
        playFanfare: (t) => audioProxy.current?.playFanfare(t) ?? Promise.resolve(),
        playCry: (s, o) => audioProxy.current?.playCry(s, o) ?? Promise.resolve(),
        stopCry: () => audioProxy.current?.stopCry?.(),
        cryWave: (s) => audioProxy.current?.cryWave?.(s) ?? Promise.resolve(null),
        setMusicLevel: (l) => audioProxy.current?.setMusicLevel?.(l),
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

  if (DEV_MODE) {
    // Acceso de depuración desde la consola del navegador.
    Object.assign(window, { pokejs: app, pokejsPad: pad });
    events.subscribeAll((e) => console.debug('[evento]', e.type, e));
  }

  // Lo propio de Pokémon Esmeralda (título, presentación de Birch, inicial, camión): el proyecto de ejemplo del motor.
  const game = await (fireRed ? loadFireRedGame : loadEmeraldGame)(`${baseUrl}data/`);
  const phaser = await createPhaserGame({ parent: root, assetsBaseUrl: assetsBase, commandBus: app.commands, catalog, pad, app, game });
  renderer = phaser.renderer;
  // En desarrollo, las opciones también desde la consola (p. ej. AUDIO desactivado mientras se prueba).
  if (DEV_MODE) Object.assign(window, { pokejsGame: phaser.game, pokejsOptions: { get: getOptions, set: setOptions } });
  audioProxy.current = phaser.audio;
  bindTouchControls(document, pad);

  // Desarrollo: ?save=<nombre> carga una de las partidas de packages/adapters-phaser/saves y se salta el título.
  if (DEV_MODE) {
    const devSave = new URLSearchParams(location.search).get('save');
    const files = import.meta.glob('../../../../packages/adapters-phaser/saves/*.json', { import: 'default' });
    Object.assign(window, { pokejsSaves: Object.keys(files).map((f) => f.replace(/^.*\/(.*)\.json$/, '$1')) });
    const loader = devSave ? Object.entries(files).find(([f]) => f.endsWith(`/${devSave}.json`))?.[1] : undefined;
    if (devSave && !loader) console.error(`[pokejs] No existe la partida de pruebas "${devSave}". Hay: ${Object.keys(files).join(', ')}`);
    if (loader) {
      const imported = await app.commands.dispatch({ type: 'game.import_save', slot: 'pruebas', data: placedAt(await loader()) });
      const loaded = imported.ok ? await app.commands.dispatch({ type: 'game.load', slot: 'pruebas' }) : imported;
      if (loaded.ok) return app;
      console.error('[pokejs] No se pudo cargar la partida de pruebas:', loaded.error.message);
    }
  }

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
  // El mapa de la partida nueva no debe verse hasta que empiece lo de `afterNewGame` (negro desde el final de la presentación).
  holdOverworldBlack(phaser.game);
  const started = await app.commands.dispatch({ type: 'game.new', options: newGameFor(profile, game.start) });
  if (!started.ok) console.error('[pokejs] No se pudo empezar la partida:', started.error.message);
  // Lo que el juego haga al empezar (en Esmeralda, el camión); sin nada, se muestra el mapa.
  await (game.afterNewGame ? game.afterNewGame(phaser.game) : runOverworldCutscene(phaser.game, async () => undefined));

  return app;
};
