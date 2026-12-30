import Phaser from 'phaser';
import { DemoStopped, textPages } from '@pokejs/core';
import type { ArcadeBoard, AthleticsScreen, BringPickView, HallBoard, DemoScript, DomeTreeView, MiningController, PokemonData, TradeView } from '@pokejs/core';
import { runTrade } from '../menus/TradeScreen';
import { runStarterChoose } from '../menus/StarterScreen';
import type { BattleCatalog, BerryBlenderController, CreditsView, HallOfFamePcView, HallOfFameView, ContestController, ContestPainting, DecorationController, EasyChatRequest, ForgetMoveRequest, MoveRelearnerChoice, MoveRelearnerView, GameApplication, MailView, IAudioPort, MartBuyController, MartSellController, StarterOption, StorageController } from '@pokejs/core';
import { QUIET_WEATHER, REGISTRY_KEYS, SCENE_KEYS } from '../constants';
import { enterHelp } from '../help/enterHelp';
import { bindKeys } from '../input/KeyMap';
import { Autopilot, DemoEnded } from '../input/Autopilot';
import { HeldRepeat } from '../input/HeldRepeat';
import type { InputSource } from '../input/KeyboardInput';
import type { PadButton, VirtualPad } from '../input/VirtualPad';
import { DialogBox } from '../overworld/DialogBox';
import { ButtonQueue } from '../menus/ButtonQueue';
import { Curtain, Dimmer, everyFrame } from '../menus/screenFx';
import { runCaughtDexPage } from '../menus/PokedexScreen';
import { runEasyChat } from '../menus/EasyChatScreen';
import { chooseBall, chooseBattleItem, chooseLadyItem, newBagPosition, resetBagPosition, runMartSell, tossFromPyramidBag } from '../menus/BagScreen';
import { resetCasePlaces } from '../menus/CaseScreen';
import { useRegisteredItem } from '../menus/itemFlows';
import { runMining } from '../menus/MiningScreen';
import { runBringPick } from '../menus/BringPickScreen';
import { runAthletics } from '../menus/AthleticsScreens';
import { runArcadeBoard, runHallBoard } from '../menus/ChallengeBoards';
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
  /** `demo`: la maneja quien lucha en un combate que se mira (Task_WallyTutorialBagMenu). */
  | { readonly kind: 'battleParty'; readonly request: BattlePartyRequest; readonly demo?: DemoScript }
  | { readonly kind: 'battleBag'; readonly demo?: DemoScript; /** Solo el bolsillo de las bolas (CB2_ChooseBall). */ readonly balls?: boolean }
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
  /** La tabla de tipos de la Mansión y la ruleta del salón recreativo (ver menus/ChallengeBoards.ts). */
  | { readonly kind: 'hallBoard'; readonly board: HallBoard }
  | { readonly kind: 'arcadeBoard'; readonly board: ArcadeBoard }
  | { readonly kind: 'athletics'; readonly screen: AthleticsScreen }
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

export type MenuResult<R extends MenuRequest> = R extends { kind: 'easychat' | 'athletics' }
  ? readonly number[] | null
  : R extends { kind: 'title' }
    ? TitleChoice
    : R extends { kind: 'newgame' }
      ? NewGameProfile
      : R extends { kind: 'starter' }
        ? number
        : R extends { kind: 'battleParty' | 'hallBoard' | 'arcadeBoard' | 'pokeblockCase' | 'choosePartyMon' }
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

/** Una pantalla que maneja otro: sus botones, quién los pulsa, si se le puede dejar con B y, cuando se está acabando, el telón que se cierra. */
interface Demo { readonly queue: ButtonQueue; readonly pilot: Autopilot; readonly stoppable: boolean; curtain: Curtain | null }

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
  /** Lo que se hace en cuanto un combate tapa la pantalla (`inWorld` con la pantalla a la vista). */
  private covered: (() => void) | null = null;
  /** Quien maneja la pantalla, si no es el jugador. */
  private demo: Demo | null = null;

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
      if (this.suspended) return;
      // Con otro a los mandos, B lo deja (si se puede) y lo demás solo sirve para leer.
      if (this.demo?.stoppable && button === 'b') return void this.endDemo(this.demo, new DemoStopped());
      if (this.dialog?.handle(button, source) || this.demo) return;
      this.queue.push(button);
    };
    this.keys = bindKeys(this, (b) => accept(b, 'keyboard'));
    const pad = this.registry.get(REGISTRY_KEYS.pad) as VirtualPad | undefined;
    this.pad = pad ?? null;
    const stopPad = pad?.onPress((b) => accept(b, 'pad'));
    const held = (b: PadButton): boolean => !this.suspended && ((this.keys?.isDown(b) ?? false) || (this.pad?.isDown(b) ?? false));
    const repeats = new HeldRepeat(held, (b) => {
      this.dialog?.repeat(b);
      if (!this.demo) this.queue.repeat(b);
    });
    everyFrame(this, () => {
      repeats.tick();
      this.demo?.pilot.tick();
    });
    enterHelp(this, { aside: () => this.suspended });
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
      inWorld: async (fn, covered) => {
        this.suspended = true;
        this.covered = covered ?? null;
        if (!covered) this.standAside(true);
        this.game.events.emit(QUIET_WEATHER, false);
        try {
          return await fn();
        } finally {
          this.suspended = false;
          this.covered = null;
          if (this.scene.isActive()) {
            this.game.events.emit(QUIET_WEATHER, true);
            this.standAside(false);
          }
        }
      },
      say: async (message, yesno = false) => {
        const answer = await dialog.show(message.split('\n\n'), yesno ? 'yesno' : 'none');
        dialog.close();
        return answer;
      },
      demo: async (script, show) => {
        try {
          await this.piloting(script, show);
          return true;
        } catch (error) {
          if (error instanceof DemoStopped || error instanceof DemoEnded) return error instanceof DemoEnded;
          throw error;
        }
      },
      sound: (id) => {
        const map = { select: 'se_select', cancel: 'se_select', open: 'se_win_open', error: 'se_failure', save: 'se_save' } as const;
        audio?.playSound(map[id]);
      },
      help: (place, owns) => enterHelp(this, { place: typeof place === 'function' ? place : () => place, ...(owns ? { owns } : {}), aside: () => this.suspended }),
    };
  }

  /** Se aparta para que se vea lo que hay debajo, que se queda con los botones, o vuelve a taparlo. */
  private standAside(away: boolean): void {
    this.cameras.main.setVisible(!away);
    this.registry.set(MENU_BLOCKING_KEY, !away);
  }

  /** Un combate empieza o acaba con esta pantalla aún a la vista: se aparta mientras dura. */
  underBattle(on: boolean): void {
    if (!this.covered) return;
    this.standAside(on);
    if (on) this.covered();
  }

  /** Enseña una pantalla que maneja otro, con su guion (`DemoStopped` si quien mira lo deja con B). */
  private async piloting<T>(script: DemoScript, show: (ctx: MenuContext) => Promise<T>): Promise<T> {
    const before = this.demo;
    const queue = new ButtonQueue();
    const ctx = this.context();
    const light = new Dimmer(this);
    const demo: Demo = (this.demo = {
      queue, stoppable: script.stoppable ?? false, curtain: null,
      pilot: new Autopilot(queue, script, { say: (key) => ctx.say(textPages(key).join('\n\n')), shade: (step) => light.set(step.shade, step.light), end: () => void this.endDemo(demo, new DemoEnded()) }),
    });
    try {
      return await show({ ...ctx, input: queue, held: () => false });
    } finally {
      this.demo = before;
      light.clear();
      demo.curtain?.destroy();
    }
  }

  /** Acaba con lo que enseña otro: todo se va a negro y la pantalla se cierra. */
  private async endDemo(demo: Demo, reason: Error): Promise<void> {
    if (demo.curtain) return;
    demo.curtain = new Curtain(this.context());
    this.dialog?.close();
    await demo.curtain.close();
    demo.queue.fail(reason);
  }

  /** ¿Está dormido, con el mapa o un combate a la vista? */
  get asleep(): boolean {
    return this.suspended;
  }

  /** Enseña la pantalla pedida con esos botones y ese sonido, y da su resultado. */
  async show(ctx: MenuContext, request: MenuRequest): Promise<unknown> {
    // Textos del original para la interfaz (una sola vez).
    await loadGameStrings(ctx.app);
    switch (request.kind) {
      case 'start':
        ctx.sound('open');
        return runStartMenu(ctx, startCursor);
      case 'pokenav':
        return runPokenav(ctx, { tutorial: true });
      case 'easychat':
        return runEasyChat(ctx, request.request);
      case 'title':
        forgetPlaces();
        return runTitle(ctx, this.definition().title);
      case 'newgame': {
        const { newGame, professor } = this.definition();
        ctx.help('new_game');
        return (newGame ? newGame(ctx) : professor ? runProfessorIntro(ctx, professor) : defaultProfile());
      }
      case 'starter':
        return runStarterChoose(ctx, request.starters, this.definition().starterScreen);
      case 'martBuy':
        return runShopBuy(ctx, request.controller);
      case 'martSell':
        return runMartSell(ctx, request.controller);
      case 'battleParty':
        return request.demo ? this.piloting(request.demo, (own) => choosePartyInBattle(own, request.request)) : choosePartyInBattle(ctx, request.request);
      case 'caughtDexPage':
        return runCaughtDexPage(ctx, request.speciesId, request.number, request.shiny);
      case 'monName': {
        const { maxLength, speciesId, speciesName, gender } = request;
        return ctx.dialog.askText('', '', maxLength, { kind: 'mon', speciesId, speciesName, gender } as never);
      }
      case 'battleBag':
        if (request.demo) return this.piloting(request.demo, (own) => chooseBattleItem(own, newBagPosition()));
        return request.balls ? chooseBall(ctx) : chooseBattleItem(ctx);
      case 'ladyBag':
        return chooseLadyItem(ctx, request.mode);
      case 'storage':
        return runStorage(ctx, request.controller);
      case 'decoration':
        return runDecorationMenu(ctx, request.controller);
      case 'forgetMove':
        return forgetMoveScreen(ctx, request.request);
      case 'multiParties':
        return showMultiParties(ctx, request.own, request.partner, request.frames);
      case 'chooseHalfParty':
        return chooseHalfParty(ctx, request.max, request.rules?.min ?? 1, request.rules ?? {});
      case 'domeTree':
        return runDomeTree(ctx, request.view);
      case 'mining':
        return runMining(ctx, request.controller);
      case 'bringPick':
        return runBringPick(ctx, request.view);
      case 'factorySelect':
        return runFactorySelect(ctx, request.mons);
      case 'hallBoard':
        return runHallBoard(ctx, request.board);
      case 'arcadeBoard':
        return runArcadeBoard(ctx, request.board);
      case 'athletics':
        return runAthletics(ctx, request.screen);
      case 'factorySwap':
        return runFactorySwap(ctx, request.party, request.enemies);
      case 'saveGame':
        return runSave(ctx, request.write);
      case 'readMail':
        return runReadMail(ctx, request.view, request.hasText ?? true);
      case 'pyramidToss':
        return tossFromPyramidBag(ctx);
      case 'choosePartyMon':
        return choosePartyMon(ctx, { prompt: gameText('gText_ChoosePokemon') });
      case 'contest':
        return runContestScreen(ctx, request.controller);
      case 'contestPainting':
        return runContestPainting(ctx, request.painting);
      case 'storyScene':
        return this.definition().scenes?.[request.id]?.(ctx, request.variant);
      case 'hallOfFame':
        ctx.help(null);
        return runHallOfFame(ctx, request.view, request.save);
      case 'credits':
        ctx.help(null);
        return (this.definition().credits ?? runCredits)(ctx, request.view);
      case 'hallOfFamePC':
        return runHallOfFamePC(ctx, request.view);
      case 'trade':
        ctx.help(null);
        return runTrade(ctx, request.view);
      case 'diploma':
        return runDiploma(ctx, request.view);
      case 'trainerHillRecords':
        return runTrainerHillRecords(ctx, request.view);
      case 'contestResults':
        return runContestResults(ctx, request.controller);
      case 'berryBlender':
        return runBerryBlenderScreen(ctx, request.controller);
      case 'pokeblockCase':
        return pokeblockCaseScreen(ctx, request.mode);
      case 'registeredItem': {
        const item = ctx.catalog.items.get(request.itemId as never);
        return item ? useRegisteredItem(ctx, item) : undefined;
      }
      case 'moveRelearner':
        return runMoveRelearnerScreen(ctx, request.view, request.onChoose);
    }
  }

  /** Abre la pantalla pedida y, al cerrarse, da su resultado. */
  private async run(): Promise<void> {
    const ctx = this.context();
    let result: unknown;
    // Las pantallas completas callan la lluvia (el menú START, cuando abre una).
    const covers = !['start', 'saveGame'].includes(this.request.kind);
    if (covers) this.game.events.emit(QUIET_WEATHER, true);
    try {
      result = await this.show(ctx, this.request);
    } catch (e) {
      if (e instanceof DemoStopped) result = e;
      else {
        console.error('[menú]', e);
        result = afterFailure(this.request);
      }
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

/** Con qué se sigue si una pantalla falla: lo mismo que si se hubiera cancelado. */
const afterFailure = (request: MenuRequest): unknown => {
  switch (request.kind) {
    case 'easychat':
    case 'battleBag':
    case 'chooseHalfParty':
    case 'factorySwap':
      return null;
    case 'newgame':
      return defaultProfile();
    case 'title':
      return { kind: 'new' };
    case 'starter':
    case 'hallBoard':
    case 'arcadeBoard':
      return 0;
    case 'battleParty':
      return -1;
    case 'forgetMove':
      return 4;
    case 'factorySelect':
      return [0, 1, 2];
    case 'bringPick':
      return Array.from({ length: request.view.pick }, (_, i) => i);
    default:
      return undefined;
  }
};

/** El menú que haya abierto, si hay. */
const menuOf = (game: Phaser.Game): MenuScene | null =>
  game.scene.isActive(SCENE_KEYS.menu) ? (game.scene.getScene(SCENE_KEYS.menu) as MenuScene) : null;

/** Abre una pantalla dentro del menú que haya (la mochila, el equipo…) o, si no hay ninguno, como un menú nuevo encima del mapa o del combate. */
const openInside = async <R extends MenuRequest>(game: Phaser.Game, request: R): Promise<MenuResult<R>> => {
  const menu = menuOf(game);
  return menu ? ((await menu.runNested((ctx) => menu.show(ctx, request))) as MenuResult<R>) : openMenu(game, request);
};

/**
 * Abre una pantalla de menú sobre lo que haya y resuelve con su resultado. Si hay un menú dormido (el que ha abierto un combate para
 * enseñarlo), la pantalla sale dentro de él. Falla con `DemoStopped` si la maneja otro y quien mira lo deja.
 */
export const openMenu = <R extends MenuRequest>(game: Phaser.Game, request: R): Promise<MenuResult<R>> => {
  if (menuOf(game)?.asleep) return openInside(game, request);
  return new Promise((resolve, reject) => {
    const manager = game.scene;
    if (manager.isActive(SCENE_KEYS.menu)) manager.stop(SCENE_KEYS.menu);
    const data: MenuSceneData = { request, done: (r) => (r instanceof DemoStopped ? reject(r) : resolve(r as MenuResult<R>)) };
    manager.run(SCENE_KEYS.menu, data);
    manager.bringToTop(SCENE_KEYS.menu);
  });
};

/** La ficha en modo olvidar movimiento del Pokémon pedido. */
const forgetMoveScreen = (ctx: MenuContext, request: ForgetMoveRequest): Promise<number> =>
  runSummary(ctx, [request.mon], 0, { moveId: String(request.moveId), unforgettable: request.unforgettable });

/** ¿Qué movimiento olvidar? (IScriptPresenterPort.chooseMoveToForget). */
export const chooseMoveToForget = (game: Phaser.Game, request: ForgetMoveRequest): Promise<number> => openInside(game, { kind: 'forgetMove', request });

/** El Estuche de Pokécubos (la mochila, el combate safari, el comedero). */
export const choosePokeblock = (game: Phaser.Game, mode: PokeblockCaseMode): Promise<number> => openInside(game, { kind: 'pokeblockCase', mode });

/** El Recordador de Movimientos. */
export const runMoveRelearner = (game: Phaser.Game, view: MoveRelearnerView, onChoose: MoveRelearnerChoice): Promise<void> => openInside(game, { kind: 'moveRelearner', view, onChoose });

/** Leer una carta (el BUZÓN, la mochila). */
export const readMail = (game: Phaser.Game, view: MailView): Promise<void> => openInside(game, { kind: 'readMail', view });
