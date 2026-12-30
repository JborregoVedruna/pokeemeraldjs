import type { ScratchCardsView } from '../overworld/ScratchCardsScreen';
import type { NightLight, ScratchCard, TilePuzzleGame, TilePuzzleRules, MachineClip, MachineRide, CameraSpot, MapDescent, MapStage, MessageOptions, BringPickView, MiningController, SpeechInk, LineSlotsGame, PhotoAlbumController, SealCaseController, AreaBoardController, AreaObjectsController, MapMachine, FlipCardsGame, Film } from '@pokejs/core';
import type { DexNavSearchView, DiplomaView, DressUpController, FashionPhoto } from '@pokejs/core';
import { playBattleTransition } from '../battle/BattleTransitions';
import { EvolutionScene, openEvolution } from '../scenes/EvolutionScene';
import type { BattleCatalog, DoorLook, DoorView, WarpEffect, TradeView, EvolutionView, BattleTransitionView, DemoBattleStep, BardPerformance } from '@pokejs/core';
import type { ArcadeBoard, AthleticsScreen, HallBoard, DomeTreeView, PokemonData } from '@pokejs/core';
import type { TrainerHillRecordsView } from '../menus/TrainerHillRecordsScreen';
import type { BallMachine, BerryBlenderController, CreditsView, HallOfFamePcView, HallOfFameView, ContestController, ContestPainting, DecorationController, DecorationSpotRequest, RotatingGateView, EasyChatRequest, ForgetMoveRequest, MoveRelearnerChoice, MoveRelearnerView, MailView, FlyMapRequest, MartBuyController, MartSellController, StorageController, NamingRequest, StarterOption, FishingPlan, FishingResult, GameCornerView, RouletteGame, SlotMachineGame } from '@pokejs/core';
import Phaser from 'phaser';
import type {
  ListRequest,
  QuantityRequest,
  RegionMapView,
  BattleState,
  BattleViewContext,
  Direction,
  DomainEvent,
  IRendererPort,
  RecapScreen,
  MapObjectEvent,
  MetatileChange,
  MovementStep,
  PlayerState,
  PresenterTarget,
  RenderMode,
  TilePositionData,
  WorldMap,
} from '@pokejs/core';
import { enterHelp } from '../help/enterHelp';
import type { GameDefinition } from '../game/GameDefinition';
import { QUIET_WEATHER, REGISTRY_KEYS, SCENE_KEYS, type SceneKey } from '../constants';
import { BattleScene } from '../scenes/BattleScene';
import { isEventPlayable } from '../scenes/EventPlayable';
import { OverworldScene } from '../scenes/OverworldScene';
import { RecapScene, type RecapSceneData } from '../overworld/RecapScene';
import { chooseMoveToForget, choosePokeblock, openMenu, readMail, runMoveRelearner, type MenuScene } from '../scenes/MenuScene';

const MODE_SCENE: Readonly<Record<RenderMode, SceneKey>> = {
  boot: SCENE_KEYS.boot,
  overworld: SCENE_KEYS.overworld,
  battle: SCENE_KEYS.battle,
  menu: SCENE_KEYS.menu,
};

/** Implementa IRendererPort delegando en la escena activa. */
export class PhaserRenderer implements IRendererPort {
  /** Escena base (boot/overworld/battle); el menú se superpone sin detenerla. */
  private active: SceneKey = SCENE_KEYS.boot;
  private overlay: SceneKey | null = null;

  constructor(private readonly game: Phaser.Game) {}

  /** Cambia de escena: el mapa, el combate o los menús. */
  async setMode(mode: RenderMode): Promise<void> {
    const manager = this.game.scene;
    const next = MODE_SCENE[mode];
    if (mode === 'menu') {
      if (this.overlay === next) return;
      manager.run(next);
      this.overlay = next;
      await this.waitForCreate(next);
      return;
    }
    if (this.overlay) {
      manager.stop(this.overlay);
      this.overlay = null;
    }
    if (next === this.active) return;
    // Un combate que ha lanzado una pantalla la tapa mientras dura.
    if (this.active === SCENE_KEYS.battle) this.menu()?.underBattle(false);
    manager.stop(this.active);
    manager.start(next);
    this.active = next;
    await this.waitForCreate(next);
    if (next === SCENE_KEYS.battle) this.menu()?.underBattle(true);
    this.transition?.destroy();
    this.transition = null;
    this.leaveHelp();
  }

  /** El menú, si está abierto. */
  private menu(): MenuScene | null {
    const scene = this.game.scene.getScene(SCENE_KEYS.menu);
    return scene?.scene.isActive() ? (scene as MenuScene) : null;
  }

  /** Lo que dejó pintado la última transición, hasta que se cambia de escena. */
  private transition: { destroy(): void } | null = null;
  /** Vuelve a dejar abrir la ayuda, que durante la transición no se puede. */
  private leaveHelp: () => void = () => undefined;

  /** Dibuja un mapa con el jugador en él. */
  async showMap(map: WorldMap, player: PlayerState): Promise<void> {
    await this.setMode('overworld');
    await this.sceneAs(OverworldScene, SCENE_KEYS.overworld)?.showMap(map, player);
  }

  /** La animación que lleva al combate, sobre lo que se vea: el mapa o la pantalla que lo ha lanzado. */
  async battleTransition(view: BattleTransitionView): Promise<void> {
    const menu = this.menu();
    const scene = menu?.cameras.main.visible ? menu : this.game.scene.getScene(this.active);
    if (!scene?.scene.isActive()) return;
    this.leaveHelp = enterHelp(scene, { place: () => null });
    this.transition = await playBattleTransition(scene, view);
  }

  /** Un paso de un combate que solo se mira. */
  async battleDemo(step: DemoBattleStep): Promise<void> {
    await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.battleDemo(step);
  }

  /** Espera a que quien mira un combate lo deje con B. */
  async demoStopped(): Promise<void> {
    await this.waitForCreate(SCENE_KEYS.battle);
    await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.demoStopped();
  }

  /** Abre la escena del combate con ese estado. */
  async showBattle(state: BattleState, context: BattleViewContext): Promise<void> {
    await this.setMode('battle');
    await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.showBattle(state, context);
  }

  /** Pone al día el combate dibujado. */
  async updateBattle(state: BattleState, context: BattleViewContext): Promise<void> {
    this.sceneAs(BattleScene, SCENE_KEYS.battle)?.updateBattle(state, context);
  }

  /** Enseña un suceso en la escena que toque y espera a que acabe. */
  async play(event: DomainEvent): Promise<void> {
    const scene = this.game.scene.getScene(this.overlay ?? this.active);
    if (isEventPlayable(scene)) await scene.playEvent(event);
  }

  /** Enseña varios sucesos, uno tras otro. */
  async playSequence(events: readonly DomainEvent[]): Promise<void> {
    for (const e of events) await this.play(e);
  }

  /** Dice un texto en el combate. */
  async battleMessage(pages: readonly string[]): Promise<void> {
    await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.battleMessage(pages);
  }

  /** Pide uno debilitado para revivirlo; −1 si se cancela. */
  async battleChooseFainted(): Promise<number> {
    return (await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.chooseFainted()) ?? 0;
  }

  /** La página de la Pokédex tras capturar una especie nueva. */
  async battleDexPage(speciesId: string, number: string, shiny: boolean): Promise<void> {
    await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.battleDexPage(speciesId, number, shiny);
  }

  /** Pide el mote del recién capturado. */
  async battleAskName(options: Parameters<BattleScene['battleAskName']>[0]): Promise<string> {
    return (await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.battleAskName(options)) ?? '';
  }

  /** Pide a quién mandar a la caja para hacerle sitio al capturado; `locked`: los que no pueden ir. */
  async battleChooseForBox(party: readonly PokemonData[], locked: readonly number[]): Promise<number> {
    return (await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.battleChooseForBox(party, locked)) ?? -1;
  }

  /** Enseña un momento los equipos del jugador y de su compañero. */
  showMultiParties(own: readonly PokemonData[], partner: readonly PokemonData[], frames: number): Promise<void> {
    return openMenu(this.game, { kind: 'multiParties', own, partner, frames });
  }

  /** Hace una pregunta de SÍ o NO en el combate. */
  async battleAsk(pages: readonly string[]): Promise<boolean> {
    return (await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.battleAsk(pages)) ?? false;
  }

  /** La ficha para olvidar un movimiento (dentro del menú abierto o como menú nuevo). */
  runMoveRelearner(view: MoveRelearnerView, onChoose: MoveRelearnerChoice): Promise<void> {
    return runMoveRelearner(this.game, view, onChoose);
  }

  /** Pide qué movimiento olvidar, en la ficha; el número del nuevo o −1 si ninguno. */
  chooseMoveToForget(request: ForgetMoveRequest): Promise<number> {
    const choose = (): Promise<number> => chooseMoveToForget(this.game, request);
    return this.evolution()?.aside(choose) ?? choose();
  }

  /** La mochila de la Pirámide, para tirar lo que sobra. */
  tossPyramidItems(): Promise<void> {
    return openMenu(this.game, { kind: 'pyramidToss' });
  }

  /** Pide uno del equipo; −1 si se cancela. */
  choosePartyMon(): Promise<number> {
    return openMenu(this.game, { kind: 'choosePartyMon' });
  }

  /** Una escena de la historia de las del juego (`GameDefinition.scenes`). */
  async playStoryScene(view: { readonly id: string; readonly variant: number }): Promise<void> {
    await openMenu(this.game, { kind: 'storyScene', ...view });
  }

  /** showcontestpainting. */
  async showContestPainting(painting: ContestPainting): Promise<void> {
    await openMenu(this.game, { kind: 'contestPainting', painting });
  }

  /** startcontest y showcontestresults. */
  async runContest(controller: ContestController): Promise<void> {
    await openMenu(this.game, { kind: 'contest', controller });
  }
  /** Los resultados de un concurso. */
  async showContestResults(controller: ContestController): Promise<void> {
    await openMenu(this.game, { kind: 'contestResults', controller });
  }
  /** ScriptMenu_ShowPokemonPic y ShowContestEntryMonPic: el Pokémon en una ventana sobre el mapa. */
  async showMonPic(view: { readonly species: string; readonly left: number; readonly top: number }): Promise<void> {
    const catalog = this.game.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog | undefined;
    const sprite = catalog?.species.get(view.species as never)?.sprites.front;
    if (sprite) await this.overworld()?.showFramedPicture({ sprite, left: view.left, top: view.top });
  }
  /** Enseña enmarcado uno de los dibujos del juego (`GameDefinition.exhibits`). */
  async showExhibit(view: { readonly id: string; readonly left: number; readonly top: number }): Promise<void> {
    const game = this.game.registry.get(REGISTRY_KEYS.game) as GameDefinition | undefined;
    const sprite = game?.exhibits?.[view.id];
    // Un juego que no pasa sus dibujos enseña solo el texto.
    if (sprite) await this.overworld()?.showFramedPicture({ sprite, left: view.left, top: view.top });
  }
  /** Quita el dibujo enmarcado. */
  async hideExhibit(): Promise<void> {
    await this.overworld()?.hideFramedPicture();
  }
  /** Quita el Pokémon de la ventana. */
  async hideMonPic(): Promise<void> {
    await this.overworld()?.hideFramedPicture();
  }

  /** DoBerryBlending: la licuadora como menú encima del mapa. */
  async runBerryBlender(controller: BerryBlenderController): Promise<void> {
    await openMenu(this.game, { kind: 'berryBlender', controller });
  }

  /** OpenPokeblockCaseOnFeeder: el estuche en modo comedero. */
  choosePokeblock(_pokeblocks?: readonly unknown[], mode: 'feeder' | 'lady' = 'feeder'): Promise<number> {
    return choosePokeblock(this.game, mode);
  }

  /** El cuadro del torneo del Domo. */
  showDomeTree(view: DomeTreeView): Promise<void> {
    return openMenu(this.game, { kind: 'domeTree', view });
  }

  /** Destella la pantalla de ese color unas cuantas veces. */
  async blendFlash(color: number, times: number, step: number): Promise<void> {
    await this.overworld()?.blendFlash(color, times, step);
  }

  /** El radio de luz en un sitio oscuro (la Pirámide). */
  async setLightRadius(radius: number): Promise<void> {
    await this.overworld()?.setLightRadius(radius);
  }

  /** Saca el cartel con el nombre del sitio y, si se da, el piso. */
  async showMapName(name: string, floor?: number): Promise<void> {
    await this.overworld()?.showMapName(name, floor);
  }

  /** DoDomeConfetti. */
  async playDomeConfetti(): Promise<void> {
    await this.overworld()?.playDomeConfetti();
  }

  /** Enseña la foto de un sitio al entrar en él. */
  async showMapPreview(view: { readonly image: string; readonly name: string | null; readonly style: 'fade_in' | 'cave' | 'basic'; readonly frames: number; readonly fade?: { readonly in: number; readonly out: number } }): Promise<void> {
    await this.overworld()?.showMapPreview(view);
  }

  /** La travesía en barco, hacia el este o hacia el oeste. */
  async playFerry(view: { readonly eastbound: boolean; readonly sound: string }): Promise<void> {
    await this.overworld()?.playFerry(view);
  }

  /** Un barco del mapa que zarpa. */
  async playShipDeparture(localId: number): Promise<void> {
    await this.overworld()?.playShipDeparture(localId);
  }

  /** El minijuego de minería (mining_minigame.c). */
  playMining(controller: MiningController): Promise<void> {
    return openMenu(this.game, { kind: 'mining', controller });
  }

  /** Elegir equipo antes de combatir (bxpy_interface.c). */
  bringPick(view: BringPickView): Promise<number[]> {
    return openMenu(this.game, { kind: 'bringPick', view });
  }

  /** BattleHallApp: la casilla de la tabla de tipos de la Mansión. */
  chooseHallCell(board: HallBoard): Promise<number> {
    return openMenu(this.game, { kind: 'hallBoard', board });
  }

  /** Una pantalla de las competiciones de Pokémon. */
  athletics(screen: AthleticsScreen): Promise<readonly number[] | null> {
    return openMenu(this.game, { kind: 'athletics', screen });
  }

  /** BattleArcadeGameBoard: la casilla en la que se para la ruleta. */
  spinArcadeBoard(board: ArcadeBoard): Promise<number> {
    return openMenu(this.game, { kind: 'arcadeBoard', board });
  }

  /** DoBattleFactorySelectScreen. */
  factorySelect(mons: readonly PokemonData[]): Promise<number[]> {
    return openMenu(this.game, { kind: 'factorySelect', mons });
  }

  /** DoBattleFactorySwapScreen. */
  factorySwap(party: readonly PokemonData[], opponent: readonly PokemonData[]): Promise<{ player: number; enemy: number } | null> {
    return openMenu(this.game, { kind: 'factorySwap', party, enemies: opponent });
  }

  /** Elegir la mitad del equipo (combates con pareja). */
  chooseHalfParty(max: number, rules?: { readonly eligible?: readonly number[]; readonly min?: number; readonly distinct?: boolean }): Promise<number[] | null> {
    return openMenu(this.game, { kind: 'chooseHalfParty', max, ...(rules ? { rules } : {}) });
  }

  /** special SaveGame: el diálogo de guardar; true si se guardó. */
  saveGame(write: (slot: string) => Promise<boolean>): Promise<boolean> {
    return openMenu(this.game, { kind: 'saveGame', write });
  }

  /** Leer una carta. */
  readMail(view: MailView): Promise<void> {
    return readMail(this.game, view);
  }

  /** El viaje en teleférico, de subida o de bajada. */
  async playCableCar(down: boolean): Promise<void> {
    await this.overworld()?.playCableCar(down);
  }

  /** El Salón de la Fama al ganar la Liga; guarda la partida por el camino. */
  async showHallOfFame(view: HallOfFameView, hooks: { save(): Promise<void> }): Promise<void> {
    await openMenu(this.game, { kind: 'hallOfFame', view, save: () => hooks.save() });
  }

  /** Enseña un cartel en braille. */
  showBraille(codes: readonly number[], options: { readonly wait: boolean; readonly dialog?: boolean }): Promise<void> {
    return this.overworld()?.showBraille(codes, options) ?? Promise.resolve();
  }

  /** Pone o quita la flecha del cartel en braille. */
  brailleCursor(at: { readonly x: number; readonly y: number } | null): void { this.overworld()?.brailleCursor(at); }

  /** Pone en marcha un ciclo de casillas del mapa. */
  playTileCycle(cycle: string, map: string, state: () => 'run' | 'wait' | 'settle', fresh: boolean): void { this.overworld()?.playTileCycle(cycle, map, state, fresh); }

  /** La vista por el ojo de buey del barco, paso a paso. */
  porthole(view: { readonly ship: string; readonly facing: 'left' | 'right'; readonly screen: readonly [number, number] }, step: () => Promise<boolean>): Promise<void> {
    return this.overworld()?.porthole(view, step) ?? Promise.resolve();
  }

  /** Cierra el cartel en braille. */
  closeBraille(): Promise<void> {
    return this.overworld()?.closeBraille() ?? Promise.resolve();
  }

  /** ¿Está parado el mapa por un menú o un texto? */
  isWorldFrozen(): boolean {
    return this.overworld()?.isFrozen() ?? false;
  }

  /** Usa el objeto de SELECT que necesita su propia pantalla. */
  async useItemOnScreen(itemId: string): Promise<void> {
    await openMenu(this.game, { kind: 'registeredItem', itemId });
  }

  /** El diploma de la Pokédex completa. */
  async showDiploma(view: DiplomaView): Promise<void> {
    await openMenu(this.game, { kind: 'diploma', view });
  }

  /** El tablero de récords de la Colina Entrenador. */
  async showTrainerHillRecords(view: TrainerHillRecordsView): Promise<void> {
    await openMenu(this.game, { kind: 'trainerHillRecords', view });
  }

  /** El Salón de la Fama visto desde el PC. */
  async showHallOfFamePC(view: HallOfFamePcView): Promise<void> {
    await openMenu(this.game, { kind: 'hallOfFamePC', view });
  }

  /** Los créditos. */
  async showCredits(view: CreditsView): Promise<void> {
    await openMenu(this.game, { kind: 'credits', view });
  }

  /** Suelta unas partículas sobre el mapa. */
  playParticles(group: string, emitter: string, mirrored: boolean): Promise<void> {
    return this.overworld()?.particles.play(group, emitter, mirrored) ?? Promise.resolve();
  }

  /** Espera a que acaben las que hay sobre el mapa. */
  waitParticles(): Promise<void> {
    return this.overworld()?.particles.finished() ?? Promise.resolve();
  }

  /** Quita las de un grupo. */
  clearParticles(group: string): Promise<void> {
    return this.overworld()?.particles.clear(group) ?? Promise.resolve();
  }

  /** Un tablero de récords en el mapa. */
  showRecordsBoard(board: Parameters<NonNullable<IRendererPort['showRecordsBoard']>>[0]): Promise<void> {
    return this.overworld()?.showRecordsBoard(board) ?? Promise.resolve();
  }

  /** La máquina del Centro Pokémon, con esas bolas. */
  playHealMachine(count: number, machine: BallMachine, hooks: { ball(): void; fanfare(): void }): Promise<void> {
    return this.overworld()?.playHealMachine(count, machine, hooks) ?? Promise.resolve();
  }

  /** Tiñe el mapa según la hora; `null`, sin tinte. */
  setTimeTint(tint: readonly [number, number, number] | null): void {
    this.overworld()?.setTimeTint(tint);
  }

  /** Enciende estas luces del mapa y apaga las demás. */
  setNightLights(lights: readonly NightLight[]): void {
    void this.overworld()?.nightLights.show(lights);
  }

  /** El texto en negro tras perder. */
  async showWhiteoutMessage(pages: readonly string[]): Promise<void> {
    await this.overworld()?.showWhiteoutMessage(pages);
  }

  /** Suelta la cámara del jugador para moverla sola. */
  async spawnCameraObject(at: { readonly x: number; readonly y: number }, exact?: boolean): Promise<void> {
    await this.overworld()?.spawnCameraObject(at, exact);
  }

  /** Mueve la cámara suelta. */
  async moveCameraObject(steps: readonly MovementStep[]): Promise<void> {
    await this.overworld()?.moveCameraObject(steps);
  }

  /** Devuelve la cámara al jugador. */
  async removeCameraObject(): Promise<void> {
    await this.overworld()?.removeCameraObject();
  }

  /** El círculo de luz de un orbe que se abre. */
  async startOrbEffect(orb: Parameters<OverworldScene['startOrbEffect']>[0]): Promise<void> {
    await this.overworld()?.startOrbEffect(orb);
  }

  /** Apaga la luz del orbe. */
  async fadeOutOrbEffect(): Promise<void> {
    await this.overworld()?.fadeOutOrbEffect();
  }

  /** Hace temblar la cámara. */
  async shakeCamera(shake: Parameters<OverworldScene['shakeCamera']>[0]): Promise<void> {
    await this.overworld()?.shakeCamera(shake);
  }

  /** Un efecto del mapa (polvo, hierba, corte…) en una casilla. */
  async playFieldEffect(name: string, at: { readonly x: number; readonly y: number }, delayFrames: number, options?: { readonly flipX?: boolean; /** Píxeles por debajo del centro de la casilla. */ readonly dy?: number }): Promise<void> {
    await this.overworld()?.playFieldEffect(name, at, delayFrames, options);
  }

  /** Pone a un personaje en un fotograma concreto. */
  async setObjectFrame(target: number, frame: number): Promise<void> {
    await this.overworld()?.setObjectFrame(target, frame);
  }

  /** Desliza a un personaje sin que ande. */
  async slideObject(target: number, to: TilePositionData, frames: number): Promise<void> {
    await this.overworld()?.slideObject(target, to, frames);
  }

  /** Rompe en trozos un objeto del mapa. */
  async shatterObject(...args: Parameters<OverworldScene['shatterObject']>): Promise<void> {
    await this.overworld()?.shatterObject(...args);
  }

  /** Deja a un personaje por encima de la hierba. */
  async setObjectAboveGrass(...args: Parameters<OverworldScene['setObjectAboveGrass']>): Promise<void> {
    await this.overworld()?.setObjectAboveGrass(...args);
  }

  /** Quita la hierba que tapaba a los que salen de ella. */
  async clearEmergingGrass(): Promise<void> {
    await this.overworld()?.clearEmergingGrass();
  }

  /** Baja a un personaje desde arriba de la pantalla. */
  async descendObject(target: number, pixelsPerFrame: number): Promise<void> {
    await this.overworld()?.descendObject(target, pixelsPerFrame);
  }

  /** Algo que cae sobre el mapa. */
  async playFallingSprite(sprite: Parameters<OverworldScene['playFallingSprite']>[0]): Promise<void> {
    await this.overworld()?.playFallingSprite(sprite);
  }

  // ---------------------------------------- presentador de scripts (en el mapa)

  /** La canción del bardo, sílaba a sílaba. */
  async showBardSong(song: BardPerformance): Promise<void> {
    await this.overworld()?.showBardSong(song);
  }

  /** Una llamada por el PokéNav. */
  async showMatchCall(pages: readonly string[]): Promise<void> {
    await this.overworld()?.showMatchCall(pages);
  }

  /** De qué color se escribe lo siguiente que se diga; `null`, el de siempre. */
  setSpeechInk(ink: SpeechInk | null): void {
    this.overworld()?.setSpeechInk(ink);
  }

  /** Dice un texto; con pregunta, devuelve lo elegido. */
  showMessage(pages: readonly string[], options: MessageOptions): Promise<boolean> {
    const evolution = this.evolution();
    if (evolution) return evolution.say(pages, options.ask === 'yesno', options.waitForButton === true);
    return this.overworld()?.showMessage(pages, options) ?? Promise.resolve(true);
  }

  /** Espera a que se pulse A o B. */
  waitForButton(): Promise<void> {
    return this.overworld()?.waitForButton() ?? Promise.resolve();
  }

  /** Cierra el cuadro de texto. */
  async closeMessage(): Promise<void> {
    await this.overworld()?.closeMessage();
  }

  /** Pide una opción de un menú; −1 si se cancela. */
  choose(prompt: string, options: readonly string[], settings?: Parameters<OverworldScene['choose']>[2]): Promise<number> {
    return this.overworld()?.choose(prompt, options, settings) ?? Promise.resolve(0);
  }

  /** Pide una línea de una lista larga; −1 si se cancela. */
  chooseFromList(request: ListRequest): Promise<number> {
    return this.overworld()?.chooseFromList(request) ?? Promise.resolve(-1);
  }

  /** Pide una cantidad; 0 si se cancela. */
  chooseQuantity(request: QuantityRequest): Promise<number> {
    return this.overworld()?.chooseQuantity(request) ?? Promise.resolve(0);
  }

  /** Enseña las fichas del Casino; `null`, las quita. */
  async showCoins(amount: number | null): Promise<void> {
    await this.overworld()?.showCoins(amount);
  }

  /** La ventana de la búsqueda del DexNav; `null`, la quita. */
  async showDexNavSearch(view: DexNavSearchView | null): Promise<void> {
    await this.overworld()?.showDexNavSearch(view);
  }

  /** Enseña el polvo de bayas; `null`, lo quita. */
  async showBerryPowder(amount: number | null): Promise<void> {
    await this.overworld()?.showBerryPowder(amount);
  }

  /** Enseña los ahorros; `null`, los quita. */
  async showSavings(view: { readonly saved: number; readonly held: number } | null): Promise<void> {
    await this.overworld()?.showSavings(view);
  }

  /** Pide una cantidad grande; 0 si se cancela. */
  async chooseAmount(max: number): Promise<number> {
    return (await this.overworld()?.chooseAmount(max)) ?? 0;
  }

  /** Enseña los Puntos de Batalla. */
  async showBattlePoints(points: number): Promise<void> {
    await this.overworld()?.showBattlePoints(points);
  }

  /** Quita los Puntos de Batalla. */
  async closeBattlePoints(): Promise<void> {
    await this.overworld()?.closeBattlePoints();
  }

  /** Aparta la cámara esos píxeles. */
  async setCameraPanning(x: number, y: number): Promise<void> {
    await this.overworld()?.setCameraPanning(x, y);
  }

  /** Enseña el dinero; `null`, lo quita. */
  async showMoney(amount: number | null): Promise<void> {
    await this.overworld()?.showMoney(amount);
  }

  /** Cambia el dibujo de un árbol de bayas. */
  async updateBerryTree(target: number, tree: { readonly item: string; readonly stage: number } | null): Promise<void> {
    await this.overworld()?.updateBerryTree(target, tree);
  }

  /** El mapa de la región; con destinos, para volar. Devuelve el elegido o −1. */
  async showRegionMap(view: RegionMapView, fly?: FlyMapRequest['destinations']): Promise<number> {
    return this.overworld()?.showRegionMap(view, fly) ?? -1;
  }

  /** El jugador embiste un árbol y caen hojas. */
  async playTreeShake(...args: Parameters<OverworldScene['playTreeShake']>): Promise<void> {
    await this.overworld()?.playTreeShake(...args);
  }

  /** Un paso de Treparrocas. */
  async playRockClimb(step: Parameters<OverworldScene['playRockClimb']>[0]): Promise<void> {
    await this.overworld()?.playRockClimb(step);
  }
  /** El gesto del jugador al usar un movimiento fuera de combate. */
  async playPlayerPose(): Promise<void> {
    await this.overworld()?.playPlayerPose();
  }
  /** La señal del Buscaobjetos. */
  async showDowsing(view: Parameters<OverworldScene['showDowsing']>[0]): Promise<void> {
    await this.overworld()?.showDowsing(view);
  }
  /** La descripción de un objeto recién conseguido. */
  async showItemDescription(view: Parameters<OverworldScene['showItemDescription']>[0]): Promise<void> {
    await this.overworld()?.showItemDescription(view);
  }

  /** El POKéNAV es UI externa (panel web): aquí no hay nada que mostrar. */
  async openPokenav(): Promise<void> {
    await openMenu(this.game, { kind: 'pokenav' });
  }

  /** Pide un texto con el teclado de nombres. */
  askText(prompt: string, options: { readonly initial: string; readonly maxLength: number; readonly naming?: NamingRequest }): Promise<string> {
    return this.overworld()?.askText(prompt, options) ?? Promise.resolve(options.initial);
  }

  /** Mueve al jugador o a un personaje y espera a que acabe. */
  async moveObject(target: PresenterTarget, steps: readonly MovementStep[]): Promise<void> {
    await this.overworld()?.moveObject(target, steps);
  }

  /** Enseña o esconde a un personaje. */
  async setObjectVisible(target: number, visible: boolean, event: MapObjectEvent | null): Promise<void> {
    await this.overworld()?.setObjectVisible(target, visible, event);
  }

  /** Pone a un personaje en otra casilla sin que ande. */
  async setObjectPosition(target: PresenterTarget, position: TilePositionData, facing: Direction): Promise<void> {
    await this.overworld()?.setObjectPosition(target, position, facing);
  }

  /** Gira a un personaje. */
  async faceObject(target: PresenterTarget, direction: Direction): Promise<void> {
    await this.overworld()?.faceObject(target, direction);
  }

  /** Cambia el clima del mapa. */
  async setWeather(weather: string): Promise<void> {
    await this.overworld()?.setWeather(weather);
  }

  /** Cambia lo oscuro que está el mapa, poco a poco si se pide. */
  async setFlashLevel(level: number, animate: boolean): Promise<void> {
    await this.overworld()?.setFlashLevel(level, animate);
  }

  /** Abre o cierra una puerta del mapa. */
  async drawDoor(door: DoorView, look: DoorLook): Promise<void> {
    await this.overworld()?.drawDoor(door, look);
  }

  /** Cambia casillas del mapa. */
  async setMetatiles(changes: readonly (MetatileChange & { readonly above: boolean })[]): Promise<void> {
    await this.overworld()?.setMetatiles(changes);
  }

  /** Sistema de frases: pantalla del menú dentro del canvas. */
  /** Elección del inicial: la mochila del profesor (pantalla de menú). */
  /** Pantalla de compra del original, sobre el mapa. */
  async runMartBuy(controller: MartBuyController): Promise<void> {
    await openMenu(this.game, { kind: 'martBuy', controller });
  }

  /** Mapa de Vuelo del original. */
  chooseFlyDestination(request: FlyMapRequest): Promise<number> {
    return this.overworld()?.chooseFlyDestination(request) ?? Promise.resolve(-1);
  }

  /** Pantalla del PC de Pokémon del original. */
  async runPokemonStorage(controller: StorageController): Promise<void> {
    await openMenu(this.game, { kind: 'storage', controller });
  }

  /** El PC de adornos (decoration.c). */
  async runDecorationMenu(controller: DecorationController): Promise<void> {
    await openMenu(this.game, { kind: 'decoration', controller });
  }

  /** Elegir sitio para un adorno en el mapa. */
  pickDecorationSpot(request: DecorationSpotRequest): Promise<TilePositionData | null> {
    return this.overworld()?.pickDecorationSpot(request) ?? Promise.resolve(null);
  }

  /** Quita el cursor de colocar adornos. */
  async endDecorationSpot(): Promise<void> {
    await this.overworld()?.endDecorationSpot();
  }

  /** Una ventana con texto fijo en el mapa. */
  async showTextWindow(rect: { readonly left: number; readonly top: number; readonly width: number; readonly height: number }, lines: readonly { readonly text: string; readonly y: number; readonly x?: number; readonly align?: 'left' | 'right' }[]): Promise<void> {
    await this.overworld()?.showTextWindow(rect, lines);
  }

  /** La mochila del original en modo dama de Lilycove. */
  async chooseBagItem(mode: 'favor_lady' | 'quiz_lady' | 'apprentice'): Promise<string | null> {
    return (await openMenu(this.game, { kind: 'ladyBag', mode })) as string | null;
  }

  /** Cierra la ventana de texto fijo. */
  async closeTextWindow(): Promise<void> {
    await this.overworld()?.closeTextWindow();
  }

  /** Dibuja las puertas giratorias del mapa. */
  async showRotatingGates(gates: readonly RotatingGateView[]): Promise<void> {
    await this.overworld()?.showRotatingGates(gates);
  }

  /** Gira una de las puertas. */
  async rotateGate(index: number, rotation: 'clockwise' | 'anticlockwise', fast: boolean): Promise<void> {
    await this.overworld()?.rotateGate(index, rotation, fast);
  }

  /** Mochila en modo venta. */
  async runMartSell(controller: MartSellController): Promise<void> {
    await openMenu(this.game, { kind: 'martSell', controller });
  }

  /** La pantalla de elegir el inicial. */
  chooseStarter(starters: readonly StarterOption[]): Promise<number> {
    return openMenu(this.game, { kind: 'starter', starters });
  }

  /** El editor de frases del chat fácil; `null` si se cancela. */
  async composeEasyChat(request: EasyChatRequest): Promise<readonly number[] | null> {
    return openMenu(this.game, { kind: 'easychat', request });
  }


  /** La pesca, con sus tirones; devuelve cómo ha acabado. */
  async playFishing(plan: FishingPlan, texts: { readonly bite: string }): Promise<FishingResult> {
    return (await this.overworld()?.playFishing(plan, texts)) ?? (plan.bite ? 'hooked' : 'no_nibble');
  }

  /** Las tragaperras. */
  async playSlotMachine(game: SlotMachineGame, view: GameCornerView): Promise<void> {
    await this.overworld()?.playSlotMachine(game, view);
  }

  /** La tragaperras de líneas. */
  async playLineSlots(game: LineSlotsGame, view: GameCornerView): Promise<void> {
    await this.overworld()?.playLineSlots(game, view);
  }

  /** Una escena de cine en 3D. */
  async playFilm(film: Film): Promise<void> {
    await this.overworld()?.playFilm(film);
  }

  /** Una máquina del mapa hace un viaje con el jugador encima. */
  async rideMachine(index: number, ride: MachineRide): Promise<void> {
    await this.overworld()?.machineLayer().ride(index, ride);
  }

  /** Pone una máquina del mapa en uno de sus sitios. */
  async setMachine(index: number, place: number, clip?: MachineClip): Promise<void> {
    await this.overworld()?.machineLayer().set(index, place, clip);
  }

  /** Un efecto encima del mapa. */
  async showMapEffect(stage: MapStage, index: number, object?: number): Promise<void> {
    await this.overworld()?.mapEffects(stage).show(index, object);
  }

  /** Quita un efecto de encima del mapa. */
  async hideMapEffect(stage: MapStage, index: number): Promise<void> {
    this.overworld()?.mapEffects(stage).hideLike(index);
  }

  /** La cámara, a mirar a otro sitio o de vuelta al jugador. */
  async panCamera(spot: CameraSpot | null): Promise<void> {
    await this.overworld()?.panCamera(spot);
  }

  /** Alguien baja del cielo. */
  async flyDown(descent: MapDescent): Promise<void> {
    await this.overworld()?.flyDown(descent);
  }

  /** El jugador, con el traje que lleve ahora. */
  async refreshPlayer(): Promise<void> {
    await this.overworld()?.refreshPlayer();
  }

  /** Una foto, al hacerla o al mirarla. */
  async showPhoto(view: { readonly shutter?: string; readonly caption?: string; readonly many?: boolean }): Promise<number> {
    return (await this.overworld()?.showPhoto(view)) ?? 0;
  }

  /** Las cápsulas de las Poké Balls. */
  async openSealCase(box: SealCaseController, at: number): Promise<{ readonly capsule: number } | null> {
    return (await this.overworld()?.openSealCase(box, at)) ?? null;
  }

  /** Viste a un Pokémon. */
  async openDressUp(box: DressUpController): Promise<FashionPhoto | null> {
    return (await this.overworld()?.openDressUp(box)) ?? null;
  }

  /** La foto de un Pokémon vestido. */
  async showFashionPhoto(photo: FashionPhoto, view: { readonly picture: string; readonly title: string }): Promise<void> {
    await this.overworld()?.showFashionPhoto(photo, view);
  }

  /** El tablero de las zonas del Safari. */
  async openAreaBoard(board: AreaBoardController): Promise<void> {
    await this.overworld()?.openAreaBoard(board);
  }

  /** Los objetos que se pueden poner en la zona. */
  async openAreaObjects(list: AreaObjectsController): Promise<number | null> {
    return (await this.overworld()?.openAreaObjects(list)) ?? null;
  }

  /** Vuelve a poner lo que hay suelto por el mapa. */
  async refreshMachines(machines: readonly MapMachine[]): Promise<void> {
    await this.overworld()?.refreshMachines(machines);
  }

  /** El álbum de fotos. */
  async openPhotoAlbum(album: PhotoAlbumController, at: number): Promise<number | null> {
    return (await this.overworld()?.openPhotoAlbum(album, at)) ?? null;
  }

  /** El juego de levantar cartas. */
  async playFlipCards(game: FlipCardsGame, view: GameCornerView): Promise<void> {
    await this.overworld()?.playFlipCards(game, view);
  }
  /** Las tarjetas de rascar. */
  async playScratchCards(cards: readonly ScratchCard[], view: ScratchCardsView): Promise<void> {
    await this.overworld()?.playScratchCards(cards, view);
  }
  /** El puzle de piezas. Devuelve si se ha resuelto. */
  async playTilePuzzle(game: TilePuzzleGame, view: { readonly index: number; readonly sounds: TilePuzzleRules['sounds'] }): Promise<boolean> {
    return (await this.overworld()?.playTilePuzzle(game, view)) ?? false;
  }
  /** Un cartel dibujado, hasta que se pulsa un botón. */
  async showPlaque(picture: string): Promise<void> {
    await this.overworld()?.showPlaque(picture);
  }

  /** La ruleta. */
  async playRoulette(game: RouletteGame, view: GameCornerView): Promise<void> {
    await this.overworld()?.playRoulette(game, view);
  }

  /** La escena de un intercambio. */
  async playTrade(view: TradeView): Promise<void> {
    await openMenu(this.game, { kind: 'trade', view });
  }

  /** La escena de una evolución. Devuelve si no se ha parado. */
  playEvolution(view: EvolutionView): Promise<boolean> {
    return openEvolution(this.game, view);
  }

  /** Cierra la escena de la evolución. */
  async closeEvolution(): Promise<void> {
    await this.evolution()?.close();
  }

  /** La escena de evolución, si está abierta: los mensajes y las preguntas salen en ella. */
  private evolution(): EvolutionScene | null {
    return this.game.scene.isActive(SCENE_KEYS.evolution) ? this.sceneAs(EvolutionScene, SCENE_KEYS.evolution) : null;
  }

  /** La escena de un huevo que se abre. */
  async playEggHatch(speciesId: string, shiny: boolean, personality: number, gender?: string): Promise<void> {
    await this.overworld()?.playEggHatch(speciesId, shiny, personality, gender);
  }

  /** La franja con el Pokémon que usa un movimiento fuera de combate. */
  async showFieldMoveMon(mon: PokemonData, options: { readonly pose: boolean }): Promise<void> {
    await this.overworld()?.showFieldMoveMon(mon, options);
  }

  /** La animación con la que se sale de un mapa o se llega a él. */
  async playWarpEffect(effect: WarpEffect, phase: 'out' | 'in'): Promise<void> {
    await this.overworld()?.playWarpEffect(effect, phase);
  }

  /** Espera ese tiempo. */
  delay(ms: number): Promise<void> {
    return this.overworld()?.delay(ms) ?? new Promise((resolve) => setTimeout(resolve, ms));
  }

  /** La escena del mapa, solo si es la activa (los scripts no se dibujan en combate). */
  private overworld(): OverworldScene | null {
    return this.active === SCENE_KEYS.overworld ? this.sceneAs(OverworldScene, SCENE_KEYS.overworld) : null;
  }

  /** La pantalla del resumen de la aventura, encima del mapa. */
  openRecap(): RecapScreen | null {
    const world = this.overworld();
    if (!world) return null;
    const manager = this.game.scene;
    const scene = (manager.getScene(SCENE_KEYS.recap) ?? manager.add(SCENE_KEYS.recap, RecapScene, false)) as RecapScene;
    const data: RecapSceneData = { world, announce: () => world.announceMap() };
    manager.start(SCENE_KEYS.recap, data);
    manager.bringToTop(SCENE_KEYS.recap);
    return scene;
  }

  /** Funde a negro o a blanco. */
  fadeOut(durationMs: number, white = false): Promise<void> {
    return this.fade('out', durationMs, white);
  }

  /** Vuelve desde negro o desde blanco. */
  fadeIn(durationMs: number, white = false): Promise<void> {
    return this.fade('in', durationMs, white);
  }

  /** El fundido de la cámara, en un sentido o en el otro. */
  private fade(direction: 'in' | 'out', durationMs: number, white = false): Promise<void> {
    const c = white ? 255 : 0;
    const camera = this.game.scene.getScene(this.active)?.cameras.main;
    if (!camera) return Promise.resolve();
    this.game.events.emit(QUIET_WEATHER, direction === 'out');
    // Lo que haya encima del mapa se funde con él.
    const above = this.game.scene.isActive(SCENE_KEYS.recap) ? this.game.scene.getScene(SCENE_KEYS.recap)?.cameras.main : undefined;
    if (direction === 'out') above?.fadeOut(durationMs, c, c, c);
    else above?.fadeIn(durationMs, c, c, c);
    return new Promise((resolve) => {
      if (direction === 'out') {
        camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => resolve());
        camera.fadeOut(durationMs, c, c, c);
      } else {
        camera.once(Phaser.Cameras.Scene2D.Events.FADE_IN_COMPLETE, () => resolve());
        camera.fadeIn(durationMs, c, c, c);
      }
    });
  }

  /** La escena con esa clave, si es de esa clase y está abierta. */
  private sceneAs<T extends Phaser.Scene>(ctor: new (...args: never[]) => T, key: SceneKey): T | null {
    const scene = this.game.scene.getScene(key);
    return scene instanceof ctor ? scene : null;
  }

  /** Espera a que una escena acabe de montarse. */
  private waitForCreate(key: SceneKey): Promise<void> {
    const scene = this.game.scene.getScene(key);
    if (!scene || scene.sys.isActive()) return Promise.resolve();
    return new Promise((resolve) => scene.events.once(Phaser.Scenes.Events.CREATE, () => resolve()));
  }
}
