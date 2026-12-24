import type { MessageOptions, BringPickView, MiningController } from '@pokejs/core';
import type { DexNavSearchView } from '@pokejs/core';
import { playBattleTransition } from '../battle/BattleTransitions';
import { EvolutionScene, openEvolution } from '../scenes/EvolutionScene';
import type { WarpEffect, TradeView, EvolutionView, BattleTransitionView, DemoBattleStep, BardPerformance } from '@pokejs/core';
import type { DomeTreeView, PokemonData } from '@pokejs/core';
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
  MapObjectEvent,
  MetatileChange,
  MovementStep,
  PlayerState,
  PresenterTarget,
  RenderMode,
  TilePositionData,
  WorldMap,
} from '@pokejs/core';
import type { GameDefinition } from '../game/GameDefinition';
import { QUIET_WEATHER, REGISTRY_KEYS, SCENE_KEYS, type SceneKey } from '../constants';
import { BattleScene } from '../scenes/BattleScene';
import { isEventPlayable } from '../scenes/EventPlayable';
import { OverworldScene } from '../scenes/OverworldScene';
import { chooseMoveToForget, choosePokeblock, openMenu, readMail, runMoveRelearner } from '../scenes/MenuScene';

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
    manager.stop(this.active);
    manager.start(next);
    this.active = next;
    await this.waitForCreate(next);
  }

  async showMap(map: WorldMap, player: PlayerState): Promise<void> {
    await this.setMode('overworld');
    await this.sceneAs(OverworldScene, SCENE_KEYS.overworld)?.showMap(map, player);
  }

  async battleTransition(view: BattleTransitionView): Promise<void> {
    const scene = this.game.scene.getScene(this.active);
    if (scene?.scene.isActive()) await playBattleTransition(scene, view);
  }

  async battleDemo(step: DemoBattleStep): Promise<void> {
    await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.battleDemo(step);
  }

  async showBattle(state: BattleState, context: BattleViewContext): Promise<void> {
    await this.setMode('battle');
    await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.showBattle(state, context);
  }

  async updateBattle(state: BattleState, context: BattleViewContext): Promise<void> {
    this.sceneAs(BattleScene, SCENE_KEYS.battle)?.updateBattle(state, context);
  }

  async play(event: DomainEvent): Promise<void> {
    const scene = this.game.scene.getScene(this.overlay ?? this.active);
    if (isEventPlayable(scene)) await scene.playEvent(event);
  }

  async playSequence(events: readonly DomainEvent[]): Promise<void> {
    for (const e of events) await this.play(e);
  }

  async battleMessage(pages: readonly string[]): Promise<void> {
    await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.battleMessage(pages);
  }

  async battleChooseFainted(): Promise<number> {
    return (await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.chooseFainted()) ?? 0;
  }

  async battleDexPage(speciesId: string, number: string, shiny: boolean): Promise<void> {
    await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.battleDexPage(speciesId, number, shiny);
  }

  async battleAskName(options: Parameters<BattleScene['battleAskName']>[0]): Promise<string> {
    return (await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.battleAskName(options)) ?? '';
  }

  async battleChooseForBox(party: readonly PokemonData[], locked: readonly number[]): Promise<number> {
    return (await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.battleChooseForBox(party, locked)) ?? -1;
  }

  showMultiParties(own: readonly PokemonData[], partner: readonly PokemonData[], frames: number): Promise<void> {
    return openMenu(this.game, { kind: 'multiParties', own, partner, frames });
  }

  async battleAsk(pages: readonly string[]): Promise<boolean> {
    return (await this.sceneAs(BattleScene, SCENE_KEYS.battle)?.battleAsk(pages)) ?? false;
  }

  /** La ficha para olvidar un movimiento (dentro del menú abierto o como menú nuevo). */
  runMoveRelearner(view: MoveRelearnerView, onChoose: MoveRelearnerChoice): Promise<void> {
    return runMoveRelearner(this.game, view, onChoose);
  }

  chooseMoveToForget(request: ForgetMoveRequest): Promise<number> {
    const choose = (): Promise<number> => chooseMoveToForget(this.game, request);
    return this.evolution()?.aside(choose) ?? choose();
  }

  tossPyramidItems(): Promise<void> {
    return openMenu(this.game, { kind: 'pyramidToss' });
  }

  choosePartyMon(): Promise<number> {
    return openMenu(this.game, { kind: 'choosePartyMon' });
  }

  /** showcontestpainting. */
  /** Script_DoRayquazaScene (rayquaza_scene.c). */
  async playRayquazaScene(full: boolean): Promise<void> {
    await openMenu(this.game, { kind: 'rayquazaScene', full });
  }

  async showContestPainting(painting: ContestPainting): Promise<void> {
    await openMenu(this.game, { kind: 'contestPainting', painting });
  }

  /** startcontest y showcontestresults. */
  async runContest(controller: ContestController): Promise<void> {
    await openMenu(this.game, { kind: 'contest', controller });
  }
  async showContestResults(controller: ContestController): Promise<void> {
    await openMenu(this.game, { kind: 'contestResults', controller });
  }
  /** ShowContestEntryMonPic: el Pokémon en una ventana sobre el mapa. */
  async showContestMonPic(speciesId: string): Promise<void> {
    await this.overworld()?.showContestMonPic(speciesId);
  }
  async showExhibit(view: { readonly id: string; readonly left: number; readonly top: number }): Promise<void> {
    const game = this.game.registry.get(REGISTRY_KEYS.game) as GameDefinition | undefined;
    const sprite = game?.exhibits?.[view.id];
    // Un juego que no pasa sus dibujos enseña solo el texto.
    if (sprite) await this.overworld()?.showFramedPicture({ sprite, left: view.left, top: view.top });
  }
  async hideExhibit(): Promise<void> {
    await this.overworld()?.hideFramedPicture();
  }
  async hideContestMonPic(): Promise<void> {
    await this.overworld()?.hideContestMonPic();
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

  async blendFlash(color: number, times: number, step: number): Promise<void> {
    await this.overworld()?.blendFlash(color, times, step);
  }

  async setLightRadius(radius: number): Promise<void> {
    await this.overworld()?.setLightRadius(radius);
  }

  async showMapName(name: string, floor?: number): Promise<void> {
    await this.overworld()?.showMapName(name, floor);
  }

  /** DoDomeConfetti. */
  async playDomeConfetti(): Promise<void> {
    await this.overworld()?.playDomeConfetti();
  }

  async showMapPreview(view: { readonly image: string; readonly name: string | null; readonly style: 'fade_in' | 'cave' | 'basic'; readonly frames: number }): Promise<void> {
    await this.overworld()?.showMapPreview(view);
  }

  async playFerry(view: { readonly eastbound: boolean; readonly sound: string }): Promise<void> {
    await this.overworld()?.playFerry(view);
  }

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

  async playCableCar(down: boolean): Promise<void> {
    await this.overworld()?.playCableCar(down);
  }

  async showHallOfFame(view: HallOfFameView, hooks: { save(): Promise<void> }): Promise<void> {
    await openMenu(this.game, { kind: 'hallOfFame', view, save: () => hooks.save() });
  }

  showBraille(codes: readonly number[], options: { readonly wait: boolean }): Promise<void> {
    return this.overworld()?.showBraille(codes, options) ?? Promise.resolve();
  }

  porthole(view: { readonly ship: string; readonly facing: 'left' | 'right'; readonly screen: readonly [number, number] }, step: () => Promise<boolean>): Promise<void> {
    return this.overworld()?.porthole(view, step) ?? Promise.resolve();
  }

  closeBraille(): Promise<void> {
    return this.overworld()?.closeBraille() ?? Promise.resolve();
  }

  isWorldFrozen(): boolean {
    return this.overworld()?.isFrozen() ?? false;
  }

  async useItemOnScreen(itemId: string): Promise<void> {
    await openMenu(this.game, { kind: 'registeredItem', itemId });
  }

  async showDiploma(view: { readonly playerName: string; readonly national: boolean }): Promise<void> {
    await openMenu(this.game, { kind: 'diploma', view });
  }

  async showTrainerHillRecords(view: TrainerHillRecordsView): Promise<void> {
    await openMenu(this.game, { kind: 'trainerHillRecords', view });
  }

  async showHallOfFamePC(view: HallOfFamePcView): Promise<void> {
    await openMenu(this.game, { kind: 'hallOfFamePC', view });
  }

  async showCredits(view: CreditsView): Promise<void> {
    await openMenu(this.game, { kind: 'credits', view });
  }

  showRecordsBoard(board: Parameters<NonNullable<IRendererPort['showRecordsBoard']>>[0]): Promise<void> {
    return this.overworld()?.showRecordsBoard(board) ?? Promise.resolve();
  }

  playHealMachine(count: number, machine: BallMachine, hooks: { ball(): void; fanfare(): void }): Promise<void> {
    return this.overworld()?.playHealMachine(count, machine, hooks) ?? Promise.resolve();
  }

  setTimeTint(tint: readonly [number, number, number] | null): void {
    this.overworld()?.setTimeTint(tint);
  }

  async showWhiteoutMessage(pages: readonly string[]): Promise<void> {
    await this.overworld()?.showWhiteoutMessage(pages);
  }

  async spawnCameraObject(at: { readonly x: number; readonly y: number }): Promise<void> {
    await this.overworld()?.spawnCameraObject(at);
  }

  async moveCameraObject(steps: readonly MovementStep[]): Promise<void> {
    await this.overworld()?.moveCameraObject(steps);
  }

  async removeCameraObject(): Promise<void> {
    await this.overworld()?.removeCameraObject();
  }

  async startOrbEffect(orb: Parameters<OverworldScene['startOrbEffect']>[0]): Promise<void> {
    await this.overworld()?.startOrbEffect(orb);
  }

  async fadeOutOrbEffect(): Promise<void> {
    await this.overworld()?.fadeOutOrbEffect();
  }

  async shakeCamera(shake: Parameters<OverworldScene['shakeCamera']>[0]): Promise<void> {
    await this.overworld()?.shakeCamera(shake);
  }

  async playFieldEffect(name: string, at: { readonly x: number; readonly y: number }, delayFrames: number, options?: { readonly flipX?: boolean; /** Píxeles por debajo del centro de la casilla. */ readonly dy?: number }): Promise<void> {
    await this.overworld()?.playFieldEffect(name, at, delayFrames, options);
  }

  async setObjectFrame(target: number, frame: number): Promise<void> {
    await this.overworld()?.setObjectFrame(target, frame);
  }

  async slideObject(target: number, to: TilePositionData, frames: number): Promise<void> {
    await this.overworld()?.slideObject(target, to, frames);
  }

  async shatterObject(...args: Parameters<OverworldScene['shatterObject']>): Promise<void> {
    await this.overworld()?.shatterObject(...args);
  }

  async setObjectAboveGrass(...args: Parameters<OverworldScene['setObjectAboveGrass']>): Promise<void> {
    await this.overworld()?.setObjectAboveGrass(...args);
  }

  async clearEmergingGrass(): Promise<void> {
    await this.overworld()?.clearEmergingGrass();
  }

  async descendObject(target: number, pixelsPerFrame: number): Promise<void> {
    await this.overworld()?.descendObject(target, pixelsPerFrame);
  }

  async playFallingSprite(sprite: Parameters<OverworldScene['playFallingSprite']>[0]): Promise<void> {
    await this.overworld()?.playFallingSprite(sprite);
  }

  // ---------------------------------------- presentador de scripts (en el mapa)

  async showBardSong(song: BardPerformance): Promise<void> {
    await this.overworld()?.showBardSong(song);
  }

  async showMatchCall(pages: readonly string[]): Promise<void> {
    await this.overworld()?.showMatchCall(pages);
  }

  showMessage(pages: readonly string[], options: MessageOptions): Promise<boolean> {
    const evolution = this.evolution();
    if (evolution) return evolution.say(pages, options.ask === 'yesno', options.waitForButton === true);
    return this.overworld()?.showMessage(pages, options) ?? Promise.resolve(true);
  }

  waitForButton(): Promise<void> {
    return this.overworld()?.waitForButton() ?? Promise.resolve();
  }

  async closeMessage(): Promise<void> {
    await this.overworld()?.closeMessage();
  }

  choose(prompt: string, options: readonly string[], settings?: Parameters<OverworldScene['choose']>[2]): Promise<number> {
    return this.overworld()?.choose(prompt, options, settings) ?? Promise.resolve(0);
  }

  chooseFromList(request: ListRequest): Promise<number> {
    return this.overworld()?.chooseFromList(request) ?? Promise.resolve(-1);
  }

  chooseQuantity(request: QuantityRequest): Promise<number> {
    return this.overworld()?.chooseQuantity(request) ?? Promise.resolve(0);
  }

  async showCoins(amount: number | null): Promise<void> {
    await this.overworld()?.showCoins(amount);
  }

  async showDexNavSearch(view: DexNavSearchView | null): Promise<void> {
    await this.overworld()?.showDexNavSearch(view);
  }

  async showBerryPowder(amount: number | null): Promise<void> {
    await this.overworld()?.showBerryPowder(amount);
  }

  async showBattlePoints(points: number): Promise<void> {
    await this.overworld()?.showBattlePoints(points);
  }

  async closeBattlePoints(): Promise<void> {
    await this.overworld()?.closeBattlePoints();
  }

  async setCameraPanning(x: number, y: number): Promise<void> {
    await this.overworld()?.setCameraPanning(x, y);
  }

  async showMoney(amount: number | null): Promise<void> {
    await this.overworld()?.showMoney(amount);
  }

  async updateBerryTree(target: number, tree: { readonly item: string; readonly stage: number } | null): Promise<void> {
    await this.overworld()?.updateBerryTree(target, tree);
  }

  async showRegionMap(view: RegionMapView, fly?: FlyMapRequest['destinations']): Promise<number> {
    return this.overworld()?.showRegionMap(view, fly) ?? -1;
  }

  async playRockClimb(step: Parameters<OverworldScene['playRockClimb']>[0]): Promise<void> {
    await this.overworld()?.playRockClimb(step);
  }
  async playPlayerPose(): Promise<void> {
    await this.overworld()?.playPlayerPose();
  }
  async showDowsing(view: Parameters<OverworldScene['showDowsing']>[0]): Promise<void> {
    await this.overworld()?.showDowsing(view);
  }
  async showItemDescription(view: Parameters<OverworldScene['showItemDescription']>[0]): Promise<void> {
    await this.overworld()?.showItemDescription(view);
  }

  /** El POKéNAV es UI externa (panel web): aquí no hay nada que mostrar. */
  async openPokenav(): Promise<void> {
    await openMenu(this.game, { kind: 'pokenav' });
  }

  askText(prompt: string, options: { readonly initial: string; readonly maxLength: number; readonly naming?: NamingRequest }): Promise<string> {
    return this.overworld()?.askText(prompt, options) ?? Promise.resolve(options.initial);
  }

  async moveObject(target: PresenterTarget, steps: readonly MovementStep[]): Promise<void> {
    await this.overworld()?.moveObject(target, steps);
  }

  async setObjectVisible(target: number, visible: boolean, event: MapObjectEvent | null): Promise<void> {
    await this.overworld()?.setObjectVisible(target, visible, event);
  }

  async setObjectPosition(target: PresenterTarget, position: TilePositionData, facing: Direction): Promise<void> {
    await this.overworld()?.setObjectPosition(target, position, facing);
  }

  async faceObject(target: PresenterTarget, direction: Direction): Promise<void> {
    await this.overworld()?.faceObject(target, direction);
  }

  async setWeather(weather: string): Promise<void> {
    await this.overworld()?.setWeather(weather);
  }

  async setFlashLevel(level: number, animate: boolean): Promise<void> {
    await this.overworld()?.setFlashLevel(level, animate);
  }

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

  async endDecorationSpot(): Promise<void> {
    await this.overworld()?.endDecorationSpot();
  }

  async showTextWindow(rect: { readonly left: number; readonly top: number; readonly width: number; readonly height: number }, lines: readonly { readonly text: string; readonly y: number; readonly x?: number; readonly align?: 'left' | 'right' }[]): Promise<void> {
    await this.overworld()?.showTextWindow(rect, lines);
  }

  /** La mochila del original en modo dama de Lilycove. */
  async chooseBagItem(mode: 'favor_lady' | 'quiz_lady' | 'apprentice'): Promise<string | null> {
    return (await openMenu(this.game, { kind: 'ladyBag', mode })) as string | null;
  }

  async closeTextWindow(): Promise<void> {
    await this.overworld()?.closeTextWindow();
  }

  async showRotatingGates(gates: readonly RotatingGateView[]): Promise<void> {
    await this.overworld()?.showRotatingGates(gates);
  }

  async rotateGate(index: number, rotation: 'clockwise' | 'anticlockwise', fast: boolean): Promise<void> {
    await this.overworld()?.rotateGate(index, rotation, fast);
  }

  /** Mochila en modo venta. */
  async runMartSell(controller: MartSellController): Promise<void> {
    await openMenu(this.game, { kind: 'martSell', controller });
  }

  chooseStarter(starters: readonly StarterOption[]): Promise<number> {
    return openMenu(this.game, { kind: 'starter', starters });
  }

  async composeEasyChat(request: EasyChatRequest): Promise<readonly number[] | null> {
    return openMenu(this.game, { kind: 'easychat', request });
  }


  async playFishing(plan: FishingPlan, texts: { readonly bite: string }): Promise<FishingResult> {
    return (await this.overworld()?.playFishing(plan, texts)) ?? (plan.bite ? 'hooked' : 'no_nibble');
  }

  async playSlotMachine(game: SlotMachineGame, view: GameCornerView): Promise<void> {
    await this.overworld()?.playSlotMachine(game, view);
  }

  async playRoulette(game: RouletteGame, view: GameCornerView): Promise<void> {
    await this.overworld()?.playRoulette(game, view);
  }

  async playTrade(view: TradeView): Promise<void> {
    await openMenu(this.game, { kind: 'trade', view });
  }

  playEvolution(view: EvolutionView): Promise<boolean> {
    return openEvolution(this.game, view);
  }

  async closeEvolution(): Promise<void> {
    await this.evolution()?.close();
  }

  /** La escena de evolución, si está abierta: los mensajes y las preguntas salen en ella. */
  private evolution(): EvolutionScene | null {
    return this.game.scene.isActive(SCENE_KEYS.evolution) ? this.sceneAs(EvolutionScene, SCENE_KEYS.evolution) : null;
  }

  async playEggHatch(speciesId: string, shiny: boolean, personality: number, gender?: string): Promise<void> {
    await this.overworld()?.playEggHatch(speciesId, shiny, personality, gender);
  }

  async showFieldMoveMon(mon: PokemonData, options: { readonly pose: boolean }): Promise<void> {
    await this.overworld()?.showFieldMoveMon(mon, options);
  }

  async playWarpEffect(effect: WarpEffect, phase: 'out' | 'in'): Promise<void> {
    await this.overworld()?.playWarpEffect(effect, phase);
  }

  delay(ms: number): Promise<void> {
    return this.overworld()?.delay(ms) ?? new Promise((resolve) => setTimeout(resolve, ms));
  }

  /** La escena del mapa, solo si es la activa (los scripts no se dibujan en combate). */
  private overworld(): OverworldScene | null {
    return this.active === SCENE_KEYS.overworld ? this.sceneAs(OverworldScene, SCENE_KEYS.overworld) : null;
  }

  fadeOut(durationMs: number, white = false): Promise<void> {
    return this.fade('out', durationMs, white);
  }

  fadeIn(durationMs: number, white = false): Promise<void> {
    return this.fade('in', durationMs, white);
  }

  private fade(direction: 'in' | 'out', durationMs: number, white = false): Promise<void> {
    const c = white ? 255 : 0;
    const camera = this.game.scene.getScene(this.active)?.cameras.main;
    if (!camera) return Promise.resolve();
    this.game.events.emit(QUIET_WEATHER, direction === 'out');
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

  private sceneAs<T extends Phaser.Scene>(ctor: new (...args: never[]) => T, key: SceneKey): T | null {
    const scene = this.game.scene.getScene(key);
    return scene instanceof ctor ? scene : null;
  }

  private waitForCreate(key: SceneKey): Promise<void> {
    const scene = this.game.scene.getScene(key);
    if (!scene || scene.sys.isActive()) return Promise.resolve();
    return new Promise((resolve) => scene.events.once(Phaser.Scenes.Events.CREATE, () => resolve()));
  }
}
