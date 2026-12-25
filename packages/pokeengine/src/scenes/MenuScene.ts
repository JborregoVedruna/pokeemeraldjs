import type { DomeTreeView, PokemonData, BringPickView, MiningController } from '@pokejs/core';
import { runTrade } from '../menus/TradeScreen';
import type { TradeView } from '@pokejs/core';
import { runStarterChoose } from '../menus/StarterScreen';
import Phaser from 'phaser';
import type { BattleCatalog, BerryBlenderController, CreditsView, HallOfFamePcView, HallOfFameView, ContestController, ContestPainting, DecorationController, EasyChatRequest, ForgetMoveRequest, MoveRelearnerChoice, MoveRelearnerView, GameApplication, MailView, IAudioPort, MartBuyController, MartSellController, StarterOption, StorageController } from '@pokejs/core';
import { QUIET_WEATHER, REGISTRY_KEYS, SCENE_KEYS } from '../constants';
import { bindKeys } from '../input/KeyMap';
import { HeldRepeat } from '../input/HeldRepeat';
import type { InputSource } from '../input/KeyboardInput';
import type { PadButton, VirtualPad } from '../input/VirtualPad';
import { DialogBox } from '../overworld/DialogBox';
import { ButtonQueue } from '../menus/ButtonQueue';
import { everyFrame } from '../menus/screenFx';
import { runCaughtDexPage } from '../menus/PokedexScreen';
import { runEasyChat } from '../menus/EasyChatScreen';
import { chooseBall, chooseBattleItem, chooseLadyItem, newBagPosition, resetBagPosition, runMartSell, tossFromPyramidBag } from '../menus/BagScreen';
import { resetCasePlaces } from '../menus/CaseScreen';
import { useRegisteredItem } from '../menus/itemFlows';
import { runMining } from '../menus/MiningScreen';
import { runBringPick } from '../menus/BringPickScreen';
import { runFactorySelect, runFactorySwap } from '../menus/FactoryScreen';
import { runDomeTree } from '../menus/DomeScreen';
import { chooseHalfParty, showMultiParties, choosePartyInBattle, choosePartyMon, type BattlePartyRequest } from '../menus/PartyScreen';
import { runShopBuy } from '../menus/ShopBuyScreen';
import { runStorage } from '../menus/StorageScreen';
import { runPokenav } from '../menus/PokenavScreen';
import { runStartMenu } from '../menus/StartMenu';
import type { DexNavPick } from '../menus/DexNavScreen';
import { defaultProfile, runTitle, type NewGameProfile, type TitleChoice } from '../menus/TitleScreen';
import { runProfessorIntro } from '../menus/ProfessorIntro';
import type { GameDefinition } from '../game/GameDefinition';
import { gameText, loadGameStrings, type MenuContext } from '../menus/ui';
import { runSummary } from '../menus/SummaryScreen';
import { runReadMail } from '../menus/MailScreen';
import { runMoveRelearnerScreen } from '../menus/MoveRelearnerScreen';
import { pokeblockCaseScreen, resetPokeblockCaseScroll, type PokeblockCaseMode } from '../menus/PokeblockCaseScreen';
import { runBerryBlenderScreen } from '../menus/BerryBlenderScreen';
import { runContestScreen } from '../menus/ContestScreen';
import { runContestResults } from '../menus/ContestResultsScreen';
import { runContestPainting } from '../menus/ContestPaintingScreen';
import { runDecorationMenu } from '../menus/DecorationScreen';
import { runHallOfFame, runHallOfFamePC } from '../menus/HallOfFameScreen';
import { runCredits } from '../menus/CreditsScreen';
import { runDiploma } from '../menus/DiplomaScreen';
import { runSave } from '../menus/SaveScreen';
import { runTrainerHillRecords, type TrainerHillRecordsView } from '../menus/TrainerHillRecordsScreen';

/** Qué pantalla abre el menú y qué devuelve. */
export type MenuRequest =
  | { readonly kind: 'start' }
  /** El POKéNAV abierto por un guion (OpenPokenavForTutorial). */
  | { readonly kind: 'pokenav' }
  | { readonly kind: 'easychat'; readonly request: EasyChatRequest }
  | { readonly kind: 'title' }
  | { readonly kind: 'newgame' }
  | { readonly kind: 'starter'; readonly starters: readonly StarterOption[] }
  | { readonly kind: 'martBuy'; readonly controller: MartBuyController }
  | { readonly kind: 'martSell'; readonly controller: MartSellController }
  | { readonly kind: 'battleParty'; readonly request: BattlePartyRequest }
  /** `demo`: la abre un personaje que juega solo (Task_WallyTutorialBagMenu). */
  | { readonly kind: 'battleBag'; readonly demo?: boolean; /** Solo el bolsillo de las bolas (CB2_ChooseBall). */ readonly balls?: boolean }
  /** DisplayCaughtMonDexPage: la ficha de un recién capturado. */
  | { readonly kind: 'caughtDexPage'; readonly speciesId: string; readonly number: string; readonly shiny: boolean }
  /** La pantalla de nombre para un recién capturado; devuelve lo escrito. */
  | { readonly kind: 'monName'; readonly maxLength: number; readonly speciesId: string; readonly speciesName: string; readonly gender: 'male' | 'female' | 'genderless' }
  /** La mochila para la dama de Lilycove: el objeto elegido o null. */
  | { readonly kind: 'ladyBag'; readonly mode: 'favor_lady' | 'quiz_lady' | 'apprentice' }
  | { readonly kind: 'storage'; readonly controller: StorageController }
  /** El PC de adornos (decoration.c). */
  | { readonly kind: 'decoration'; readonly controller: DecorationController }
  /** La ficha para olvidar un movimiento (SUMMARY_MODE_SELECT_MOVE): devuelve el hueco (0..3) o 4. */
  | { readonly kind: 'forgetMove'; readonly request: ForgetMoveRequest }
  /** Elegir la mitad del equipo para un combate con pareja: índices en orden o null. */
  | { readonly kind: 'multiParties'; readonly own: readonly PokemonData[]; readonly partner: readonly PokemonData[]; readonly frames: number }
  | { readonly kind: 'chooseHalfParty'; readonly max: number; readonly rules?: { readonly eligible?: readonly number[]; readonly min?: number; readonly distinct?: boolean } }
  /** Las pantallas de alquiler y cambio de la Fábrica Batalla (battle_factory_screen.c). */
  | { readonly kind: 'mining'; readonly controller: MiningController }
  | { readonly kind: 'bringPick'; readonly view: BringPickView }
  | { readonly kind: 'factorySelect'; readonly mons: readonly PokemonData[] }
  /** El cuadro del torneo del Domo (battle_dome.c). */
  | { readonly kind: 'domeTree'; readonly view: DomeTreeView }
  | { readonly kind: 'factorySwap'; readonly party: readonly PokemonData[]; readonly enemies: readonly PokemonData[] }
  /** special SaveGame: el mismo diálogo de GUARDAR del menú START. */
  | { readonly kind: 'saveGame'; readonly write: (slot: string) => Promise<boolean> }
  /** Leer una carta (mail.c). */
  | { readonly kind: 'readMail'; readonly view: MailView; readonly hasText?: boolean }
  /** La pantalla del Recordador de Movimientos (move_relearner.c). */
  | { readonly kind: 'moveRelearner'; readonly view: MoveRelearnerView; readonly onChoose: MoveRelearnerChoice }
  /** El Estuche de Pokécubos (pokeblock.c): el Pokécubo elegido para usar o -1. */
  | { readonly kind: 'pokeblockCase'; readonly mode: PokeblockCaseMode }
  /** La licuadora de bayas (berry_blender.c). */
  | { readonly kind: 'berryBlender'; readonly controller: BerryBlenderController }
  /** El concurso y sus resultados (contest.c, contest_util.c). */
  | { readonly kind: 'contest'; readonly controller: ContestController }
  /** El menú del equipo para elegir un Pokémon desde un script. */
  | { readonly kind: 'choosePartyMon' }
  | { readonly kind: 'pyramidToss' }
  | { readonly kind: 'contestResults'; readonly controller: ContestController }
  /** showcontestpainting (contest_painting.c). */
  | { readonly kind: 'contestPainting'; readonly painting: ContestPainting }
  /** Una escena de la historia, de las que trae el juego. */
  | { readonly kind: 'storyScene'; readonly id: string; readonly variant: number }
  /** El Salón de la Fama al terminar la Liga (hall_of_fame.c). */
  | { readonly kind: 'hallOfFame'; readonly view: HallOfFameView; readonly save: () => Promise<void> }
  /** Los créditos (credits.c). */
  | { readonly kind: 'credits'; readonly view: CreditsView }
  /** El Salón de la Fama del PC. */
  | { readonly kind: 'hallOfFamePC'; readonly view: HallOfFamePcView }
  /** La escena de un intercambio (trade.c). */
  | { readonly kind: 'trade'; readonly view: TradeView }
  /** El diploma de la Pokédex. */
  /** SELECT con un objeto que se usa en una pantalla (tUsingRegisteredKeyItem). */
  | { readonly kind: 'registeredItem'; readonly itemId: string }
  | { readonly kind: 'diploma'; readonly view: { readonly playerName: string; readonly national: boolean } }
  /** El tablón de tiempos de la Colina Entrenador. */
  | { readonly kind: 'trainerHillRecords'; readonly view: TrainerHillRecordsView };

export type MenuResult<R extends MenuRequest> = R extends { kind: 'easychat' }
  ? readonly number[] | null
  : R extends { kind: 'title' }
    ? TitleChoice
    : R extends { kind: 'newgame' }
      ? NewGameProfile
      : R extends { kind: 'starter' }
        ? number
        : R extends { kind: 'battleParty' | 'pokeblockCase' | 'choosePartyMon' }
          ? number
          : R extends { kind: 'monName' }
            ? string
          : R extends { kind: 'battleBag' | 'ladyBag' }
            ? string | null
            : R extends { kind: 'forgetMove' }
              ? number
              : R extends { kind: 'chooseHalfParty' }
                ? number[] | null
                : R extends { kind: 'factorySelect' | 'bringPick' }
                  ? number[]
                  : R extends { kind: 'factorySwap' }
                    ? { player: number; enemy: number } | null
                : R extends { kind: 'saveGame' }
                  ? boolean
                  : void;

export interface MenuSceneData {
  readonly request: MenuRequest;
  readonly done: (result: unknown) => void;
}

/** Mientras es true, el mapa no recibe botones (hay un menú encima). */
export const MENU_BLOCKING_KEY = 'pokejs.menuBlocking';

/** Recuerdo del cursor del menú START entre aperturas. */
const startCursor = { index: 0 };
/** ResetMenuAndMonGlobals: en la portada se olvida por dónde iban los menús. */
const forgetPlaces = (): void => {
  startCursor.index = 0;
  resetBagPosition();
  resetCasePlaces();
  resetPokeblockCaseScroll();
};

/**
 * Menús dentro del canvas (como en el original): menú START, equipo, mochila, Pokédex,
 * ficha, guardar, opciones, POKéNAV, el sistema de frases y la pantalla de título. Se
 * superpone a la escena del mapa y se queda con los botones mientras está abierto.
 */
export class MenuScene extends Phaser.Scene {
  private request: MenuRequest = { kind: 'start' };
  private done: (result: unknown) => void = () => undefined;
  private dialog: DialogBox | null = null;
  private readonly queue = new ButtonQueue();
  /** Teclas y mando, para saber qué se mantiene pulsado (el cursor libre del Pase del Frente). */
  private keys: ReturnType<typeof bindKeys> | null = null;
  private pad: VirtualPad | null = null;
  private suspended = false;

  constructor() {
    super({ key: SCENE_KEYS.menu });
  }

  /** Guarda qué pantalla se pide y a quién dar el resultado. */
  init(data: MenuSceneData): void {
    this.request = data?.request ?? { kind: 'start' };
    this.done = data?.done ?? (() => undefined);
    this.suspended = false;
  }

  /** Monta la escena y abre la pantalla. */
  create(): void {
    const base = this.registry.get(REGISTRY_KEYS.assetsBaseUrl) as string | undefined;
    if (base) this.load.setBaseURL(base.endsWith('/') ? base : `${base}/`);
    this.cameras.main.roundPixels = true;
    this.dialog = new DialogBox(this);
    const accept = (button: PadButton, source: InputSource): void => {
      if (this.suspended || (this.request.kind === 'battleBag' && this.request.demo)) return;
      if (this.dialog?.handle(button, source)) return;
      this.queue.push(button);
    };
    this.keys = bindKeys(this, (b) => accept(b, 'keyboard'));
    const pad = this.registry.get(REGISTRY_KEYS.pad) as VirtualPad | undefined;
    this.pad = pad ?? null;
    const stopPad = pad?.onPress((b) => accept(b, 'pad'));
    const held = (b: PadButton): boolean => !this.suspended && ((this.keys?.isDown(b) ?? false) || (this.pad?.isDown(b) ?? false));
    const repeats = new HeldRepeat(held, (b) => {
      this.dialog?.repeat(b);
      this.queue.repeat(b);
    });
    everyFrame(this, () => repeats.tick());
    const closeQueue = (this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.commands.nest();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      closeQueue?.();
      stopPad?.();
      this.queue.cancel();
      this.registry.set(MENU_BLOCKING_KEY, false);
    });
    this.registry.set(MENU_BLOCKING_KEY, true);
    void this.run();
  }

  /** Lo propio del juego que se pasó a `createPhaserGame` (vacío si no se pasó nada). */
  private definition(): GameDefinition {
    return (this.registry.get(REGISTRY_KEYS.game) as GameDefinition | undefined) ?? {};
  }

  /** Lo que se le da a cada pantalla: escena, botones, sonido, juego y datos. */
  private context(): MenuContext {
    const app = this.registry.get(REGISTRY_KEYS.app) as GameApplication;
    const catalog = this.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog;
    const audio = (this.registry.get(REGISTRY_KEYS.audio) as IAudioPort | undefined) ?? null;
    const dialog = this.dialog as DialogBox;
    const scene = this;
    return {
      scene,
      app,
      catalog,
      dialog,
      input: this.queue,
      held: (b) => !this.suspended && ((this.keys?.isDown(b) ?? false) || (this.pad?.isDown(b) ?? false)),
      audio,
      asset: (path) => path,
      load: (enqueue) => this.loadOnce(enqueue),
      inWorld: async (fn) => {
        this.suspended = true;
        this.registry.set(MENU_BLOCKING_KEY, false);
        this.cameras.main.setVisible(false);
        this.game.events.emit(QUIET_WEATHER, false);
        try {
          return await fn();
        } finally {
          if (this.scene.isActive()) this.game.events.emit(QUIET_WEATHER, true);
          this.suspended = false;
          if (this.scene.isActive()) {
            this.cameras.main.setVisible(true);
            this.registry.set(MENU_BLOCKING_KEY, true);
          }
        }
      },
      say: async (message, yesno = false) => {
        const answer = await dialog.show(message.split('\n\n'), yesno ? 'yesno' : 'none');
        dialog.close();
        return answer;
      },
      sound: (id) => {
        const map = { select: 'se_select', cancel: 'se_select', open: 'se_win_open', error: 'se_failure', save: 'se_save' } as const;
        audio?.playSound(map[id]);
      },
    };
  }

  /** Abre la pantalla pedida y, al cerrarse, da su resultado. */
  private async run(): Promise<void> {
    const ctx = this.context();
    let result: unknown;
    // Las pantallas completas callan la lluvia (el menú START, cuando abre una).
    const covers = !['start', 'saveGame'].includes(this.request.kind);
    if (covers) this.game.events.emit(QUIET_WEATHER, true);
    // Textos del original para la interfaz (una sola vez).
    await loadGameStrings(ctx.app);
    try {
      switch (this.request.kind) {
        case 'start':
          ctx.sound('open');
          result = await runStartMenu(ctx, startCursor);
          break;
        case 'pokenav':
          await runPokenav(ctx, { tutorial: true });
          break;
        case 'easychat':
          result = await runEasyChat(ctx, this.request.request);
          break;
        case 'title':
          forgetPlaces();
          result = await runTitle(ctx, this.definition().title);
          break;
        case 'newgame': {
          const { newGame, professor } = this.definition();
          result = await (newGame ? newGame(ctx) : professor ? runProfessorIntro(ctx, professor) : defaultProfile());
          break;
        }
        case 'starter':
          result = await runStarterChoose(ctx, this.request.starters, this.definition().starterScreen);
          break;
        case 'martBuy':
          await runShopBuy(ctx, this.request.controller);
          break;
        case 'martSell':
          await runMartSell(ctx, this.request.controller);
          break;
        case 'battleParty':
          result = await choosePartyInBattle(ctx, this.request.request);
          break;
        case 'caughtDexPage':
          await runCaughtDexPage(ctx, this.request.speciesId, this.request.number, this.request.shiny);
          break;
        case 'monName': {
          const { maxLength, speciesId, speciesName, gender } = this.request;
          result = await ctx.dialog.askText('', '', maxLength, { kind: 'mon', speciesId, speciesName, gender } as never);
          break;
        }
        case 'battleBag':
          if (this.request.demo) {
            // Cada 102 fotogramas: al bolsillo de las bolas, la bola y USAR.
            (['right', 'a', 'a'] as const).forEach((b, i) => this.time.delayedCall(((i + 1) * 102 * 1000) / 60, () => this.queue.push(b)));
            result = await chooseBattleItem(ctx, newBagPosition());
          } else if (this.request.balls) result = await chooseBall(ctx);
          else result = await chooseBattleItem(ctx);
          break;
        case 'ladyBag':
          result = await chooseLadyItem(ctx, this.request.mode);
          break;
        case 'storage':
          await runStorage(ctx, this.request.controller);
          break;
        case 'decoration':
          await runDecorationMenu(ctx, this.request.controller);
          break;
        case 'forgetMove':
          result = await forgetMoveScreen(ctx, this.request.request);
          break;
        case 'multiParties':
          await showMultiParties(ctx, this.request.own, this.request.partner, this.request.frames);
          break;
        case 'chooseHalfParty':
          result = await chooseHalfParty(ctx, this.request.max, this.request.rules?.min ?? 1, this.request.rules ?? {});
          break;
        case 'domeTree':
          await runDomeTree(ctx, this.request.view);
          break;
        case 'mining':
          await runMining(ctx, this.request.controller);
          break;
        case 'bringPick':
          result = await runBringPick(ctx, this.request.view);
          break;
        case 'factorySelect':
          result = await runFactorySelect(ctx, this.request.mons);
          break;
        case 'factorySwap':
          result = await runFactorySwap(ctx, this.request.party, this.request.enemies);
          break;
        case 'saveGame':
          result = await runSave(ctx, this.request.write);
          break;
        case 'readMail':
          await runReadMail(ctx, this.request.view, this.request.hasText ?? true);
          break;
        case 'pyramidToss':
          await tossFromPyramidBag(ctx);
          break;
        case 'choosePartyMon':
          result = await choosePartyMon(ctx, { prompt: gameText('gText_ChoosePokemon') });
          break;
        case 'contest':
          await runContestScreen(ctx, this.request.controller);
          break;
        case 'contestPainting':
          await runContestPainting(ctx, this.request.painting);
          break;
        case 'storyScene':
          await this.definition().scenes?.[this.request.id]?.(ctx, this.request.variant);
          break;
        case 'hallOfFame':
          await runHallOfFame(ctx, this.request.view, this.request.save);
          break;
        case 'credits':
          await (this.definition().credits ?? runCredits)(ctx, this.request.view);
          break;
        case 'hallOfFamePC':
          await runHallOfFamePC(ctx, this.request.view);
          break;
        case 'trade':
          await runTrade(ctx, this.request.view);
          break;
        case 'diploma':
          await runDiploma(ctx, this.request.view);
          break;
        case 'trainerHillRecords':
          await runTrainerHillRecords(ctx, this.request.view);
          break;
        case 'contestResults':
          await runContestResults(ctx, this.request.controller);
          break;
        case 'berryBlender':
          await runBerryBlenderScreen(ctx, this.request.controller);
          break;
        case 'pokeblockCase':
          result = await pokeblockCaseScreen(ctx, this.request.mode);
          break;
        case 'registeredItem': {
          const item = ctx.catalog.items.get(this.request.itemId as never);
          if (item) await useRegisteredItem(ctx, item);
          break;
        }
        case 'moveRelearner':
          await runMoveRelearnerScreen(ctx, this.request.view, this.request.onChoose);
          break;
      }
    } catch (e) {
      console.error('[menú]', e);
      result = this.request.kind === 'easychat' ? null : this.request.kind === 'newgame' ? defaultProfile() : this.request.kind === 'title' ? { kind: 'new' } : this.request.kind === 'starter' ? 0 : this.request.kind === 'battleParty' ? -1 : this.request.kind === 'battleBag' ? null : this.request.kind === 'forgetMove' ? 4 : this.request.kind === 'chooseHalfParty' ? null : this.request.kind === 'factorySelect' ? [0, 1, 2] : this.request.kind === 'bringPick' ? Array.from({ length: this.request.view.pick }, (_, i) => i) : this.request.kind === 'factorySwap' ? null : undefined;
    }
    if (this.request.kind === 'start') {
      const app = this.registry.get(REGISTRY_KEYS.app) as GameApplication;
      if (app.session.openMenu) await app.commands.dispatch({ type: 'ui.close_menu', menu: 'start' });
      // RETIRARSE de la Zona Safari: el script se lanza con el menú ya cerrado.
      if (result === 'rest' || result === 'pyramid_retire') this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => setTimeout(() => void app.commands.dispatch({ type: 'pyramid.menu', action: result === 'rest' ? 'rest' : 'retire' }), 0));
      if (typeof result === 'object' && result && 'area' in result) {
        const { species, area } = result as DexNavPick;
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => setTimeout(() => void app.commands.dispatch({ type: 'dexnav.search', species, area }), 0));
      }
      if (result === 'retire') this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => setTimeout(() => void app.commands.dispatch({ type: 'safari.retire' }), 0));
    }
    this.game.events.emit(QUIET_WEATHER, false);
    const done = this.done;
    // Se avisa cuando la escena ya está parada: así se puede abrir otro menú justo después.
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => setTimeout(() => done(result), 0));
    this.scene.stop();
  }

  /**
   * Abre otra pantalla dentro del menú que ya está abierto (p. ej. la ficha para olvidar un movimiento mientras se
   * usa un Caramelo Raro desde la mochila): esconde lo que hay, le da los botones y lo deja todo como estaba.
   */
  async runNested<T>(fn: (ctx: MenuContext) => Promise<T>): Promise<T> {
    const hidden = this.children.list.filter((o) => (o as unknown as { visible?: boolean }).visible !== false) as unknown as { setVisible(v: boolean): unknown }[];
    for (const o of hidden) o.setVisible(false);
    const wasSuspended = this.suspended;
    const cameraVisible = this.cameras.main.visible;
    const blocking = this.registry.get(MENU_BLOCKING_KEY) as boolean | undefined;
    this.suspended = false;
    this.cameras.main.setVisible(true);
    this.registry.set(MENU_BLOCKING_KEY, true);
    try {
      return await fn(this.context());
    } finally {
      this.suspended = wasSuspended;
      this.cameras.main.setVisible(cameraVisible);
      this.registry.set(MENU_BLOCKING_KEY, blocking ?? false);
      for (const o of hidden) o.setVisible(true);
    }
  }

  /** Cargas en serie: si ya hay una en marcha se espera a que acabe antes de añadir más. */
  private loading: Promise<void> = Promise.resolve();
  /** Carga lo que falte y espera a que esté. */
  private loadOnce(enqueue: () => void): Promise<void> {
    const run = async (): Promise<void> => {
      if (this.load.isLoading()) await new Promise<void>((resolve) => this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve()));
      enqueue();
      if (this.load.list.size === 0) return;
      await new Promise<void>((resolve) => {
        this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.load.start();
      });
    };
    this.loading = this.loading.then(run, run);
    return this.loading;
  }
}

/** Abre una pantalla de menú sobre lo que haya y resuelve con su resultado. */
export const openMenu = <R extends MenuRequest>(game: Phaser.Game, request: R): Promise<MenuResult<R>> =>
  new Promise((resolve) => {
    const manager = game.scene;
    if (manager.isActive(SCENE_KEYS.menu)) manager.stop(SCENE_KEYS.menu);
    const data: MenuSceneData = { request, done: (r) => resolve(r as MenuResult<R>) };
    manager.run(SCENE_KEYS.menu, data);
    manager.bringToTop(SCENE_KEYS.menu);
  });

/** La ficha en modo olvidar movimiento del Pokémon pedido. */
const forgetMoveScreen = (ctx: MenuContext, request: ForgetMoveRequest): Promise<number> =>
  runSummary(ctx, [request.mon], 0, { moveId: String(request.moveId), unforgettable: request.unforgettable });

/**
 * ¿Qué movimiento olvidar? (IScriptPresenterPort.chooseMoveToForget): si ya hay un menú abierto (la mochila, el
 * equipo…), la ficha se abre dentro de él; si no, como un menú nuevo encima del mapa o del combate.
 */
export const chooseMoveToForget = (game: Phaser.Game, request: ForgetMoveRequest): Promise<number> => {
  const manager = game.scene;
  if (manager.isActive(SCENE_KEYS.menu)) {
    const menu = manager.getScene(SCENE_KEYS.menu) as MenuScene;
    return menu.runNested((ctx) => forgetMoveScreen(ctx, request));
  }
  return openMenu(game, { kind: 'forgetMove', request });
};

/** El Estuche de Pokécubos: dentro del menú abierto o como menú nuevo (combate safari, comedero). */
export const choosePokeblock = (game: Phaser.Game, mode: PokeblockCaseMode): Promise<number> => {
  const manager = game.scene;
  if (manager.isActive(SCENE_KEYS.menu)) {
    const menu = manager.getScene(SCENE_KEYS.menu) as MenuScene;
    return menu.runNested((ctx) => pokeblockCaseScreen(ctx, mode));
  }
  return openMenu(game, { kind: 'pokeblockCase', mode });
};

/** El Recordador de Movimientos: dentro del menú abierto o como menú nuevo encima del mapa. */
export const runMoveRelearner = (game: Phaser.Game, view: MoveRelearnerView, onChoose: MoveRelearnerChoice): Promise<void> => {
  const manager = game.scene;
  if (manager.isActive(SCENE_KEYS.menu)) {
    const menu = manager.getScene(SCENE_KEYS.menu) as MenuScene;
    return menu.runNested((ctx) => runMoveRelearnerScreen(ctx, view, onChoose));
  }
  return openMenu(game, { kind: 'moveRelearner', view, onChoose });
};

/** Leer una carta: dentro del menú abierto (el BUZÓN, la mochila) o como menú nuevo. */
export const readMail = (game: Phaser.Game, view: MailView): Promise<void> => {
  const manager = game.scene;
  if (manager.isActive(SCENE_KEYS.menu)) {
    const menu = manager.getScene(SCENE_KEYS.menu) as MenuScene;
    return menu.runNested((ctx) => runReadMail(ctx, view));
  }
  return openMenu(game, { kind: 'readMail', view });
};
