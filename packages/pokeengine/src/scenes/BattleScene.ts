import { SAFARI_REACTIONS } from '../battle/anims/generalAnims';
import type { CoachTexts } from '@pokejs/core';
import { TypeIcons } from '../battle/TypeIcons';
import { loadSealEffects, playSeals } from '../battle/SealFx';
import { BALL_PARTICLES_KEY, fadeCaughtBall, recallMon, releaseMon, throwToCatch, throwToSendOut, type BallFxHost, type BallParticleStyle } from '../battle/BallFx';
import { animMachine, pictureOf, playAnimation, type AnimBattler, type AnimLaunch, type PlayResult } from '../battle/anims/AnimPlayer';
import { GENERAL_ANIMS, HIDES_HEALTHBOXES, statChangeArg } from '../battle/anims/generalAnims';
import { getOptions } from '../menus/settings';
import Phaser from 'phaser';
import { type IAudioPort, appearanceSpeciesId, illusionOf, shownPokemon, shownTypes, battleItemWorks, monSprites, errorText, text as tr, textPages, MAX_PARTY_SIZE, PlayerState, Storage, type BattleInfoConfig, type GameApplication, expForLevel, forcedMoveSlot, isCommanding, isTrappedIn, moveBlockReason, maxPp, usableGimmick, activeGimmickOf, BattleDraft, maxMoveFor, zEffectOf, zMoveFor, zMovePower, type BattleStat, type GimmickKind, type Move, type BattleAction, type BattleCatalog, type BattlerRef, type BattleState, type BattleViewContext, type DomainEvent, type FormChangeAnim, type IGameCommandBus, type PokemonData, type SideId, type BattleAnim, type MajorStatusKind, type Weather, ownMoveType, teraTypeOf, type PokemonType, LATEST_GENERATION, environmentValue, feature, gen } from '@pokejs/core';
import { MON_ANIMATIONS_KEY, animateMon, type MonAnimationData } from '../battle/MonAnimation';
import type { DemoBattleStep, DemoComment, DemoScript } from '@pokejs/core';
import { introShade, playBattleIntro, playPartnerIntro, shinyStars, type IntroActor } from '../battle/BattleIntro';
import { everyFrame, wait as frames } from '../menus/screenFx';
import { BATTLE_IMAGES, BATTLE_SETTING_KEY, BATTLE_UI_KEY, BattleHud, SafariHud, startBounce, type BattleInterfaceData, type BattleSettingData, type TrainerBack } from '../battle/BattleHud';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { BattleText } from '../battle/BattleText';
import { BattleWindows, SWAP_MOVES, type MoveInfo, type MoveMenuHooks, type MoveSlotView } from '../battle/BattleWindows';
import { GimmickTrigger } from '../battle/GimmickTrigger';
import { ARENA_SYMBOLS_KEY, ArenaJudgmentWindow } from '../battle/ArenaJudgment';
import { BattleInfoHint, BattleInfoScreen } from '../battle/BattleInfoScreen';
import { LastBall, rememberThrownBall } from '../battle/LastBall';
import { MENU_BLOCKING_KEY, choosePokeblock, openMenu } from './MenuScene';
import { enterHelp } from '../help/enterHelp';
import type { HelpButton, HelpSpot } from '../help/HelpDesk';
import type { PadButton, VirtualPad } from '../input/VirtualPad';
import { bindKeys } from '../input/KeyMap';
import { battleMessage, itemStatRoseText, prefixedName, statChangeText, statName, statusAppliedText, TYPE_LABEL, WEATHER_TEXT } from '../battle/battleTexts';
import { DEPTH, REGISTRY_KEYS, SCENE_KEYS } from '../constants';
import type { EventPlayable } from './EventPlayable';

/** Estadística de cada Z_EFFECT_<X>_UP. */
const Z_STAT: Readonly<Record<string, BattleStat>> = { atk: 'attack', def: 'defense', spd: 'speed', spatk: 'spAttack', spdef: 'spDefense', acc: 'accuracy', evsn: 'evasion' };

const OPPONENT: BattlerRef = { side: 'opponent', slot: 0 };
/** Parte de arriba del cuadro de texto. */
/**
 * sBattlerCoords: centro del sprite de cada combatiente (antes de su desplazamiento). En dobles, B_POSITION_*_LEFT
 * es el hueco 0 y *_RIGHT el 1 (el "izquierdo" del rival se ve a la derecha de la pantalla).
 */
const SINGLES_SPOT: Readonly<Record<string, { x: number; y: number }>> = { 'player:0': { x: 72, y: 80 }, 'opponent:0': { x: 176, y: 40 } };
const DOUBLES_SPOT: Readonly<Record<string, { x: number; y: number }>> = {
  'player:0': { x: 32, y: 80 },
  'player:1': { x: 90, y: 84 },
  'opponent:0': { x: 200, y: 40 },
  'opponent:1': { x: 152, y: 32 },
};
/** Donde se coloca el entrenador rival (su foto va en el sitio del rival en individuales). */
const TRAINER_SPOT = { x: 176, y: 40 };
/** OpponentHandleDrawTrainerPic con dos rivales (BATTLE_TYPE_TWO_OPPONENTS): el primero en 200, el segundo en 152. */
const TWO_TRAINER_X = [200, 152] as const;
/** HandleInputChooseTarget: orden en que se recorren los combatientes (jugador izq., der., rival der., izq.). */
const TARGET_ORDER: readonly string[] = ['player:0', 'player:1', 'opponent:1', 'opponent:0'];
const BALL_TEXTURE = 'pokejs.battle.ball';

/** Un combatiente como texto, para usarlo de clave. */
const keyOf = (ref: BattlerRef): string => `${ref.side}:${ref.slot}`;
/** El combatiente de esa clave. */
const refOf = (key: string): BattlerRef => {
  const [side, slot] = key.split(':');
  return { side: side === 'opponent' ? 'opponent' : 'player', slot: Number(slot) || 0 };
};

/**
 * MoveSelectionDisplayMoveEffectiveness (B_SHOW_EFFECTIVENESS): el símbolo que acompaña a "PP" según la eficacia
 * del movimiento contra el objetivo (los de estado, ninguno).
 */
const effectivenessIcon = (multiplier: number): string => {
  if (multiplier === 0) return '{BIG_MULT_X}';
  if (multiplier >= 4) return '{STAR}';
  if (multiplier > 1) return '{CIRCLE_DOT}';
  if (multiplier <= 0.25) return '{TRIANGLE_UPSIDE_DOWN}';
  if (multiplier < 1) return '{TRIANGLE}';
  return '{CIRCLE_HOLLOW}';
};

type ChosenAction = BattleAction | 'back' | null;

/**
 * Escena de combate. Solo reacciona a eventos del BattleEngine (animaciones y textos)
 * y, cuando el motor espera una decisión, muestra los menús y envía comandos al bus.
 * Los combatientes se identifican por lado y hueco ("player:0", "opponent:1"…), uno por lado en individuales
 * y dos en dobles.
 */
/** El resumen del equipo de un lado (barra y bolas) mientras entra o sale. */
interface PartySummary {
  readonly bar: Phaser.GameObjects.Image;
  readonly barLeft: number;
  barX2: number;
  readonly barStep: number;
  barSpeed?: number;
  readonly balls: { readonly image: Phaser.GameObjects.Image; readonly cx: number; x2: number; delay: number; speed: number; readonly empty: boolean; done: boolean }[];
  readonly opponent: boolean;
  leaving: boolean;
  blend: number;
  tick: number;
  done: boolean;
}

/** SOUND_PAN_ATTACKER / _TARGET desde el lado del jugador: -64 a la izquierda, 63 a la derecha. */
const panOf = (side: 'player' | 'opponent'): number => (side === 'player' ? -64 : 63);

/** Número de cada combatiente en el original: 0 y 2, los del jugador; 1 y 3, los del rival. */
const idOf = (ref: BattlerRef): number => ref.slot * 2 + (ref.side === 'opponent' ? 1 : 0);

/** La animación con la que se coge cada estado (statusanimation). */
const STATUS_ANIM: Readonly<Record<Exclude<MajorStatusKind, 'none'>, BattleAnim>> = { sleep: 'sleep', poison: 'poison', toxic: 'poison', burn: 'burn', freeze: 'freeze', paralysis: 'paralysis', frostbite: 'frostbite' };
/** Las animaciones de cada cambio de forma (B_ANIM_*). */
const FORM_ANIMS: Readonly<Record<FormChangeAnim, readonly string[]>> = {
  mega: ['mega_evolution'], primal: ['primal_reversion'], ultra_burst: ['ultra_burst'], dynamax: ['dynamax_growth'], tera: ['tera_charge', 'tera_activate'], illusion_off: ['illusion_off'],
};
/** Los movimientos que enseñan otra copia de un Pokémon (CreateAdditionalMonSpriteForMoveAnim, HandleSpeciesGfxDataChange). */
const MOVES_WITH_COPIES: ReadonlySet<string> = new Set(['transform', 'role_play', 'snatch', 'mimic', 'memento', 'dragon_darts']);
/** Objetivo de cada movimiento y clima, con los nombres del original. */
const MOVE_TARGETS: Readonly<Record<string, string>> = {
  selected: 'selected', user: 'user', random_opponent: 'random', all_opponents: 'both', all_others: 'foes_and_ally', ally: 'ally', user_or_ally: 'user_or_ally', user_and_ally: 'user_and_ally', field: 'field', opponents_field: 'opponents_field', depends: 'depends',
};
const WEATHER_FLAG: Partial<Record<Weather, string>> = { rain: 'rain_normal', heavy_rain: 'rain_primal', sun: 'sun_normal', harsh_sun: 'sun_primal', sandstorm: 'sandstorm', hail: 'hail', snow: 'snow', fog: 'fog', strong_winds: 'strong_winds' };
const SHADOWS_KEY = 'battle:enemy_shadows';
/** Con los dibujos de Game Boy Advance, la única sombra: la de los que flotan. */
const FLOATING_SHADOW_KEY = 'battle:enemy_shadow_gba';

/** GetHPBarLevel: el color de la barra, de 48 píxeles. */
const hpBarLevel = (mon: PokemonData): 'full' | 'green' | 'yellow' | 'red' | 'empty' => {
  const { currentHp: hp, stats } = mon;
  if (hp >= stats.hp) return 'full';
  const px = hp <= 0 ? 0 : Math.max(1, Math.floor((hp * 48) / stats.hp));
  return px > 24 ? 'green' : px > 9 ? 'yellow' : px > 0 ? 'red' : 'empty';
};

/** La escena del combate: dibuja el estado, enseña cada suceso y pide al jugador lo que quiere hacer. */
export class BattleScene extends Phaser.Scene implements EventPlayable {
  private bus: IGameCommandBus | null = null;
  private catalog: BattleCatalog | null = null;
  private state: BattleState | null = null;
  private context: BattleViewContext | null = null;
  private readonly sprites = new Map<string, Phaser.GameObjects.Sprite>();
  /** Fotos de los entrenadores rivales: visibles al empezar y al final, fuera mientras combaten sus Pokémon. */
  private trainerSprites: Phaser.GameObjects.Image[] = [];
  /** Bolas del equipo rival que se ven al principio de un combate de entrenador. */
  /** El resumen del equipo de cada lado al empezar (CreatePartyStatusSummarySprites): la barra y sus 6 bolas. */
  private partySummaries = new Map<SideId, PartySummary>();
  private readonly huds = new Map<string, BattleHud>();
  /** Zona Safari: el recuadro de las Safari Balls en vez del del Pokémon del jugador. */
  private safariHud: SafariHud | null = null;
  /** Pokémon en el campo según los eventos ya reproducidos (para nombres y PS). */
  private readonly onField = new Map<string, PokemonData>();
  /** Salidas ya contadas junto con su pareja ("¡Adelante, X e Y!"). */
  private readonly alreadySentOut = new Set<string>();
  private windows: BattleWindows | null = null;
  /** La ventana del juicio de la Arena Batalla, mientras dura. */
  private arenaWindow: ArenaJudgmentWindow | null = null;
  private bg: Phaser.GameObjects.Image | null = null;
  /** Un combate que solo se mira (`battleDemo`). */
  private demo = false;
  private curtain: Phaser.GameObjects.Rectangle | null = null;
  /** El jugador (y su compañero) de espaldas, hasta que lanzan la primera bola; en la Zona Safari, siempre. */
  private playerBacks: { readonly back: TrainerBack; readonly sprite: Phaser.GameObjects.Sprite }[] = [];
  /** Los salvajes que han entrado con el fondo, mientras se presentan (hasta su evento de salida). */
  private wildReveal: Promise<void> | null = null;
  private ready: Promise<void> = Promise.resolve();
  /** Recuerdo de los cursores de acción y de movimiento de cada combatiente (gActionSelectionCursor…). */
  private readonly actionCursor = new Map<number, number>();
  private readonly moveCursor = new Map<number, number>();
  private readonly text = new BattleText(this, () => this.windows, () => feature(this.catalog, 'battleUi.waitTime'));
  /** El fondo del sitio (debajo del de un campo). */
  private environment = 'plain';
  /** El fondo que se dibuja, que puede ser propio del mapa o del rival. */
  private backdrop = 'plain';
  /** La última bola, mientras se elige la acción (y la que se ha mandado lanzar con R). */
  private lastBall: LastBall | null = null;
  /** El recuadro que recuerda el botón del menú de información, mientras se elige la acción. */
  private infoHint: BattleInfoHint | null = null;
  private battleInfo: BattleInfoConfig | null = null;
  private infoOpen = false;
  private weatherIndicator: Phaser.GameObjects.Image | null = null;
  private thrownWithR: string | null = null;
  private keys: ReturnType<typeof bindKeys> | null = null;
  /** Mientras se elige objetivo: los botones van aquí. */
  private buttonHook: ((button: PadButton) => void) | null = null;
  private menuToken = 0;
  /** Los que tienen Dinamax ahora (indicador junto al nivel). */
  private readonly dynamaxed = new Set<string>();
  /** Los teracristalizados y su teratipo; cada uno lleva encima una capa de su color (BlendPalette al 50 %). */
  private readonly teraTypes = new Map<string, string>();
  private readonly teraOverlays = new Map<string, Phaser.GameObjects.Sprite>();
  /** La sombra de cada rival. */
  private readonly shadows = new Map<number, Phaser.GameObjects.Image>();
  /** START en dobles: los PS del jugador en números en vez de barra (SwapHpBarsWithHpText). */
  private hpNumbers = false;

  constructor() {
    super({ key: SCENE_KEYS.battle });
  }

  /** Monta la escena vacía. */
  create(): void {
    this.bus = (this.registry.get(REGISTRY_KEYS.commandBus) as IGameCommandBus | undefined) ?? null;
    this.catalog = (this.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog | undefined) ?? null;
    const base = this.registry.get(REGISTRY_KEYS.assetsBaseUrl) as string | undefined;
    if (base) this.load.setBaseURL(base);
    this.ensureBallTexture();
    this.weatherIndicator = null;
    this.demoStop = null;
    this.state = null;
    this.text.reset();
    enterHelp(this, { place: () => this.helpPlace(), owns: (button) => this.ownsButton(button) });

    // En negro hasta que empieza la entrada en escena.
    this.curtain = this.add.rectangle(0, 0, 240, 160, 0).setOrigin(0).setDepth(DEPTH.ui + 60);
    this.ready = this.loadUi();

    // Teclado (flechas o WASD, A, B…; ver KeyMap.ts) y mando táctil, con el mismo reparto.
    const onButton = (button: PadButton): void => {
      // Con el equipo o la mochila abiertos, los botones son suyos.
      if (this.registry.get(MENU_BLOCKING_KEY) === true) return;
      // En un combate que se mira, los menús van solos y B, si se puede, lo deja.
      if (this.demoStop && button === 'b') return this.demoStop();
      if (this.demo && this.windows?.isChoosing) return;
      if (this.buttonHook) return this.buttonHook(button);
      if (button === 'start' && this.windows?.isChoosing && this.state?.format === 'double') return this.swapHpBarsWithText();
      if (this.lastBall?.handle(button)) return;
      if (button === 'l' && this.infoHint) return void this.openBattleInfo();
      if (this.windows?.handle(button)) return;
      if (button === 'a' || button === 'b') this.text.advance();
    };
    this.keys = bindKeys(this, onButton);
    const pad = this.registry.get(REGISTRY_KEYS.pad) as VirtualPad | undefined;
    const stopPad = pad?.onPress(onButton);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      stopPad?.();
      this.clearPartyBalls();
      this.audio()?.stopSound?.('se_low_health');
    });
    this.input.on('pointerdown', () => {
      if (!this.windows?.isChoosing && !this.buttonHook) this.text.advance();
    });
  }

  /** La ayuda del combate que se está viendo; `null`, aún no se ve ninguno. */
  private helpPlace(): HelpSpot {
    const { state } = this;
    if (!state) return null;
    if (state.kind === 'trainer') return state.format === 'double' ? 'battle.double' : 'battle.trainer';
    return Number(state.field?.['safari'] ?? 0) > 0 ? 'battle.safari' : 'battle.wild';
  }

  /** Los fondos y los personajes de este juego. */
  private get setting(): BattleSettingData | undefined {
    return this.cache.json.get(BATTLE_SETTING_KEY) as BattleSettingData | undefined;
  }

  /** ¿Hace algo ese botón en el combate ahora mismo? */
  private ownsButton(button: HelpButton): boolean {
    if (this.infoOpen) return true;
    return button === 'r' ? this.lastBall !== null : this.infoHint !== null || (this.windows?.describesMoves ?? false);
  }

  /** Gráficos de la interfaz (battle/*.png y battle_interface.json), el cuadro de texto y los recuadros. */
  private async loadUi(): Promise<void> {
    let pending = 0;
    if (!this.cache.json.exists(BATTLE_UI_KEY)) {
      this.load.json(BATTLE_UI_KEY, '../data/battle_interface.json');
      pending++;
    }
    if (!this.cache.json.exists(BATTLE_SETTING_KEY)) {
      this.load.json(BATTLE_SETTING_KEY, '../data/battle_setting.json');
      pending++;
    }
    // Arena Batalla: los símbolos del juicio (16×16).
    if (!this.textures.exists(ARENA_SYMBOLS_KEY)) {
      this.load.spritesheet(ARENA_SYMBOLS_KEY, 'battle/arena_judgment_symbols.png', { frameWidth: 16, frameHeight: 16 });
      pending++;
    }
    for (const name of BATTLE_IMAGES)
      if (!this.textures.exists(`battle:${name}`)) {
        // El muñeco del sustituto también tiene su dibujo de Game Boy Advance.
        this.load.image(`battle:${name}`, `battle/${name}${name.startsWith('substitute_') && feature(this.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog | undefined, 'graphics.gbaSprites') ? '_gba' : ''}.png`);
        pending++;
      }
    if (!this.textures.exists(SHADOWS_KEY)) {
      this.load.spritesheet(SHADOWS_KEY, 'battle/enemy_shadows.png', { frameWidth: 64, frameHeight: 8 });
      this.load.image(FLOATING_SHADOW_KEY, 'battle/enemy_shadow_gba.png');
      pending++;
    }
    if (!this.textures.exists('summary:category_icons')) {
      this.load.spritesheet('summary:category_icons', 'summary/category_icons.png', { frameWidth: 16, frameHeight: 16 });
      pending++;
    }
    // Las bolas del resumen del equipo (llena, vacía, con estado, debilitado).
    if (!this.textures.exists('battle:ball_display')) {
      this.load.spritesheet('battle:ball_display', 'battle/ball_display.png', { frameWidth: 8, frameHeight: 8 });
      pending++;
    }
    // Partículas de las Poké Balls al abrirse.
    for (const [sheet, file] of [[1, 'ball_particles'], [2, 'ball_particles2']] as const)
      if (!this.textures.exists(BALL_PARTICLES_KEY(sheet))) {
        this.load.spritesheet(BALL_PARTICLES_KEY(sheet), `battle/${file}.png`, { frameWidth: 8, frameHeight: 8 });
        pending++;
      }
    // El recuadro del menú de información (el resto se carga al abrirlo).
    this.battleInfo = (await (this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.queries.gameConfig())?.battleInfo ?? null;
    if (this.battleInfo?.enabled && !this.textures.exists('battle_info:hint')) {
      this.load.image('battle_info:hint', 'battle_info/hint.png');
      pending++;
    }
    if (pending > 0)
      await new Promise<void>((resolve) => {
        this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.load.start();
      });
    this.bg = this.add.image(0, 0, '__DEFAULT').setOrigin(0).setDepth(-10).setVisible(false);
    this.windows = new BattleWindows(this, DEPTH.ui);
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, () => {
      this.updateTeraOverlays();
      this.updateShadows();
    });
    // Que esté lista para el primer golpe.
    void animMachine(this);
  }

  /** Recuadros de PS: uno por lado en individuales, dos por lado en dobles. */
  private createHuds(double: boolean): void {
    for (const hud of this.huds.values()) hud.destroy();
    this.huds.clear();
    for (const side of ['opponent', 'player'] as const) {
      for (const slot of double ? [0, 1] : [0]) {
        this.huds.set(keyOf({ side, slot }), new BattleHud(this, side === 'player', DEPTH.ui - 2, double ? slot : null, side === 'opponent' && feature(this.catalog, 'battleUi.foeHpPercent'), gen(this.catalog, 'hpbarColorThreshold') >= 5));
      }
    }
  }

  /** Fondo del entorno (gBattleEnvironmentInfo): se carga al empezar el combate. */
  private async setBackdrop(environment: string): Promise<void> {
    const key = `battle:env_${environment}`;
    if (!this.textures.exists(key)) {
      this.load.image(key, `battle/env_${environment}.png`);
      await new Promise<void>((resolve) => {
        this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.load.start();
      });
    }
    if (this.textures.exists(key)) this.bg?.setTexture(key).setVisible(true);
  }

  // ------------------------------------------------------------ API renderer

  /** Dibuja el combate desde el principio, con su entrada. */
  async showBattle(state: BattleState, context: BattleViewContext): Promise<void> {
    await this.ready;
    this.state = state;
    this.context = context;
    this.hpNumbers = false;
    this.demo = context.playerBack !== undefined;
    this.text.handsFree = context.stoppable ?? false;
    this.alreadySentOut.clear();
    this.dynamaxed.clear();
    this.teraTypes.clear();
    this.onField.clear();
    for (const s of this.sprites.values()) s.destroy();
    this.sprites.clear();
    this.actionCursor.clear();
    this.moveCursor.clear();
    this.createHuds(state.format === 'double');
    this.safariHud?.destroy();
    this.safariHud = null;
    if (Number(state.field?.['safari'] ?? 0) > 0) {
      this.safariHud = new SafariHud(this, DEPTH.ui - 2);
      this.safariHud.setBalls(Number(state.field?.['safariBalls'] ?? 0));
    }
    this.wildReveal = null;
    this.environment = context.environment ?? 'plain';
    this.backdrop = context.backdrop ?? this.environment;
    await this.setBackdrop(this.backdrop);
    this.windows?.setMessage('');
    this.clearTrainer();
    this.clearPartyBalls();
    this.coachedParty = false;
    this.ghost = Number(state.field?.['ghost'] ?? 0);
    if (this.ghost && !this.textures.exists('battle:ghost')) await this.loadImages([['battle:ghost', 'battle/ghost.png']], 64);
    await this.loadSprites(state);
    await this.enterScene(state, context);
    if (state.kind === 'trainer' && state.sides.opponent.trainer) this.showPartyBalls(state);
  }

  /** La entrada (battle_intro.c): el fondo se desliza y con él llegan los entrenadores y los salvajes. */
  private async enterScene(state: BattleState, context: BattleViewContext): Promise<void> {
    const ui = this.cache.json.get(BATTLE_UI_KEY) as BattleInterfaceData | undefined;
    const actors: IntroActor[] = [];
    const wild: { readonly ref: BattlerRef; readonly mon: PokemonData; readonly fade: () => Promise<void> }[] = [];
    if (state.kind === 'trainer' && state.sides.opponent.trainer) {
      this.trainerSprites = this.trainerPics(state).map(({ key, x }) => {
        const image = this.add.image(x, TRAINER_SPOT.y, this.textures.exists(key) ? key : '__MISSING');
        actors.push({ target: image, x, from: -240 });
        return image;
      });
    } else {
      // SpriteCB_WildMon: los salvajes entran en gris y recuperan su color al llegar.
      for (const slot of [0, 1]) {
        const ref: BattlerRef = { side: 'opponent', slot };
        const mon = this.shownAt(state, ref);
        if (!mon) continue;
        const sprite = this.placeSprite(ref, mon);
        const tone = introShade(this, sprite);
        wild.push({ ref, mon, fade: tone.fade });
        actors.push({ target: sprite, x: sprite.x, from: -240 }, { target: tone.shade, x: sprite.x, from: -240 });
      }
    }
    const noSlide = feature(this.catalog, 'battleUi.noIntroSlide');
    if (!noSlide && await this.enterWithPartner(state, context)) return;
    await this.createPlayerBacks(state, context, ui);
    for (const b of this.playerBacks) actors.push({ target: b.sprite, x: b.sprite.x, from: 240 });
    const [backdrop, entry] = await this.loadIntroImages(this.backdrop);
    this.curtain?.destroy();
    this.curtain = null;
    // Sin deslizamiento (`battleUi.noIntroSlide`), todos están ya en su sitio.
    if (!backdrop || noSlide) {
      if (wild.length > 0) this.wildReveal = this.revealWild(wild);
      return;
    }
    this.bg?.setVisible(false);
    await playBattleIntro(this, {
      environment: this.environment, slide: this.setting?.environmentSlides[this.environment] ?? 3, backdrop, entry, actors,
      depth: { back: -10, front: DEPTH.ui - 3, cover: DEPTH.ui + 50 },
    });
    this.bg?.setVisible(true);
    if (wild.length > 0) this.wildReveal = this.revealWild(wild);
  }

  /**
   * Con un compañero del Frente, que solo tiene foto de frente (gPartnerTrainerId < TRAINER_PARTNER(PARTNER_NONE)): los dos,
   * de frente (él a la izquierda, el jugador a la derecha), con BattleIntroSlidePartner. Devuelve si era el caso.
   */
  private async enterWithPartner(state: BattleState, context: BattleViewContext): Promise<boolean> {
    const partner = state.sides.player.trainerB;
    if (!partner?.sprite || partner.backSprite) return false;
    const own = (await (this.registry.get(REGISTRY_KEYS.app) as GameApplication).queries.gameConfig()).playerPics[context.playerGender ?? 'male'];
    const pics = [partner.sprite, own];
    await this.loadImages(pics.filter((p) => !this.textures.exists(this.trainerKey(p))).map((p) => [this.trainerKey(p), p]));
    const bands = ['battle:env_partner_opponent', 'battle:env_partner_player'] as const;
    await this.loadImages(bands.filter((k) => !this.textures.exists(k)).map((k) => [k, `battle/${k.slice('battle:'.length)}.png`]));
    for (const b of this.playerBacks) b.sprite.destroy();
    this.playerBacks = pics.map((p, i) => ({
      back: { image: '', idle: 0, throw: [] }, sprite: this.add.sprite([32, 90][i] ?? 80, 80, this.trainerKey(p)).setFlipX(true).setDepth(2),
    }));
    this.curtain?.destroy();
    this.curtain = null;
    await playPartnerIntro(this, {
      bands, foes: this.trainerSprites, allies: this.playerBacks.map((b) => b.sprite),
      textBox: (y) => this.windows?.offsetBox(y), depth: { back: -8, cover: DEPTH.ui + 50 },
    });
    return true;
  }

  /** SpriteCB_WildMonShowHealthbox: entra el recuadro, recupera su color, grita y se anima; el texto va a la vez. */
  private async revealWild(wild: readonly { readonly ref: BattlerRef; readonly mon: PokemonData; readonly fade: () => Promise<void> }[]): Promise<void> {
    for (const { ref, mon } of wild) void this.showHud(ref, mon, 0);
    await Promise.all(wild.map((w) => w.fade()));
    void this.sendOutCries(wild.map((w) => [w.ref, w.mon] as const));
    for (const { ref } of wild) void this.animate(ref);
    await Promise.all(wild.map((w) => this.shine(w.ref, w.mon)));
  }

  /** Carga los dibujos de la entrada de ese entorno; `null` los que no tenga. */
  private async loadIntroImages(env: string): Promise<[string | null, string | null]> {
    const keys = [`battle:env_slide_${env}`, `battle:env_entry_${env}`] as const;
    await this.loadImages(keys.filter((k) => !this.textures.exists(k)).map((k) => [k, `battle/${k.slice('battle:'.length)}.png`]));
    return [this.textures.exists(keys[0]) ? keys[0] : null, this.textures.exists(keys[1]) ? keys[1] : null];
  }

  /** Carga los dibujos que falten. */
  private async loadImages(images: readonly (readonly [string, string])[], frameWidth?: number): Promise<void> {
    if (images.length === 0) return;
    for (const [key, path] of images) {
      if (frameWidth) this.load.spritesheet(key, path, { frameWidth, frameHeight: frameWidth });
      else this.load.image(key, path);
    }
    await new Promise<void>((resolve) => {
      this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      this.load.start();
    });
  }

  /** PlayerHandleDrawTrainerPic: el jugador de espaldas y, con un compañero, los dos (él a la izquierda). */
  private async createPlayerBacks(state: BattleState, context: BattleViewContext, ui: BattleInterfaceData | undefined): Promise<void> {
    for (const b of this.playerBacks) b.sprite.destroy();
    this.playerBacks = [];
    const own = ui?.trainerBacks?.[context.playerBack ?? this.setting?.playerBacks[context.playerGender ?? 'male'] ?? ''];
    if (!own) return;
    const partner = state.sides.player.trainerB;
    const partnerBack = partner ? Object.values(ui?.trainerBacks ?? {}).find((b) => partner.backSprite?.endsWith(b.image.replace('trainer_back_', '/') + '.png')) : undefined;
    const wanted: [TrainerBack, number][] = partner ? [[own, 32], ...(partnerBack ? [[partnerBack, 90] as [TrainerBack, number]] : [])] : [[own, 80]];
    await this.loadImages(wanted.filter(([b]) => !this.textures.exists(`battle:${b.image}`)).map(([b]) => [`battle:${b.image}`, `battle/${b.image}.png`]), 64);
    this.playerBacks = wanted
      .filter(([b]) => this.textures.exists(`battle:${b.image}`))
      .map(([back, x]) => ({ back, sprite: this.add.sprite(x, 80, `battle:${back.image}`, back.idle).setDepth(2) }));
  }

  /**
   * BtlController_HandleIntroTrainerBallThrow: al sacar al primero, el jugador lanza (sus dibujos) mientras sale por la
   * izquierda en 50 fotogramas; la bola sale a los 31 (con compañero, 24).
   */
  private async playerThrows(): Promise<void> {
    const backs = this.playerBacks;
    if (backs.length === 0) return;
    this.playerBacks = [];
    for (const { back, sprite } of backs) {
      const from = sprite.x;
      void everyFrame(this, (n) => {
        if (!sprite.active) return true;
        let t = n;
        let frame = back.idle;
        for (const [f, d] of back.throw) {
          frame = f;
          if (t < d) break;
          t -= d;
        }
        // Los que entran de frente no tienen dibujos de lanzar.
        if (back.image) sprite.setFrame(frame);
        sprite.setX(Math.round(from + ((-40 - from) * (n + 1)) / 50));
        if (n < 49) return false;
        sprite.destroy();
        return true;
      });
    }
    await frames(this, backs.length > 1 ? 24 : 31);
  }

  /** Quien mira un combate pulsa B para dejarlo. */
  private demoStop: (() => void) | null = null;

  /** BattleMainCB2 con BATTLE_TYPE_POKEDUDE: al pulsar B se funde a negro y se acaba. */
  async demoStopped(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.demoStop = resolve;
    });
    this.demoStop = null;
    const shade = this.add.rectangle(0, 0, 240, 160, 0).setOrigin(0).setDepth(DEPTH.ui + 70).setAlpha(0);
    await this.tween({ targets: shade, alpha: 1, duration: (16 * 1000) / 60 });
  }

  /**
   * battle_controller_wally.c y battle_controller_pokedude.c: quien lucha elige solo, con el cursor a medio camino y la A al final; al
   * lanzar la bola, busca en la mochila y captura al salvaje (BattleScript_ActionWallyThrow, _PokedudeThrowBall).
   */
  async battleDemo(step: DemoBattleStep): Promise<void> {
    const windows = this.windows;
    const ref: BattlerRef = { side: 'player', slot: 0 };
    this.state = step.state;
    const { action, comments, waits } = step;
    if (!windows || (!this.activeOf(step.state, ref) && action.kind === 'fight')) return;
    const speak = async (said: readonly DemoComment[] = []): Promise<void> => {
      for (const { text = '', light } of said) await this.coach([{ key: text, ...(light ? { light: ref } : {}) }]);
    };
    const point = async (index: number, wait: number): Promise<void> => {
      await frames(this, wait >> 1);
      windows.steer(index);
      await frames(this, wait - (wait >> 1));
      windows.handle('a');
    };
    if (action.kind === 'throw' && step.returns) await this.demoReturns(step, ref);
    if (action.kind === 'throw' && step.beforeThrow) await this.say(tr(step.beforeThrow));
    await speak(comments.action);
    // LUCHA, MOCHILA o POKéMON.
    const option = action.kind === 'fight' ? 0 : action.kind === 'switch' ? 2 : 1;
    const mon = this.shownAt(step.state, ref);
    const still = mon && !step.returns ? this.startSelectionBounce(ref) : () => undefined;
    const choosing = windows.chooseAction(step.prompt ? tr(step.prompt) : tr('gText_WhatWillPkmnDo', { B_BUFF1: mon ? this.nameOfMon(mon) : '' }), this.actionCursor.get(ref.slot) ?? 0);
    await point(option, option === 0 ? waits.fight : waits.open);
    await choosing;
    still();
    this.actionCursor.set(ref.slot, option);
    if (action.kind === 'fight') {
      await speak(comments.move);
      const move = this.chooseMove(ref);
      await point(action.move, waits.move);
      await move;
      return;
    }
    windows.setMessage('');
    if (action.kind === 'switch') {
      await speak(comments.party);
      return this.demoParty(action.party, false);
    }
    await speak(comments.bag);
    await openMenu(this.game, { kind: 'battleBag', demo: this.demoScript(action.bag) });
    if (action.kind === 'item') return this.demoParty(action.party, true);
    await this.demoThrow(step, action.ball);
  }

  /** El guion de una pantalla, que se puede dejar con B si el combate se puede. */
  private demoScript(script: DemoScript): DemoScript {
    return { ...script, stoppable: this.context?.stoppable ?? false };
  }

  /** El equipo, manejado por quien enseña: para sacar a otro o para darle un objeto a uno. */
  private async demoParty(script: DemoScript, forItem: boolean): Promise<void> {
    const side = this.state?.sides.player;
    const active = side?.active[0]?.pokemonUid;
    await openMenu(this.game, { kind: 'battleParty', demo: this.demoScript(script), request: { party: side?.party ?? [], activeUid: active ? String(active) : null, mustChoose: false, forItem } });
  }

  /** B_ACTION_WALLY_THROW: tras pensárselo un momento, retira al suyo y entra él por la izquierda: 96 píxeles, dos por fotograma. */
  private async demoReturns(step: DemoBattleStep, ref: BattlerRef): Promise<void> {
    void this.windows?.chooseAction(step.prompt ? tr(step.prompt) : '', this.actionCursor.get(ref.slot) ?? 0);
    await frames(this, step.waits.fight);
    this.windows?.cancel();
    await this.playEvent({ type: 'battle.pokemon_withdrawn', at: ref } as DomainEvent);
    await this.createPlayerBacks(step.state, this.context ?? ({} as BattleViewContext), this.cache.json.get(BATTLE_UI_KEY) as BattleInterfaceData | undefined);
    const back = this.playerBacks[0]?.sprite;
    if (!back) return;
    const { x } = back;
    back.setX(x - 96);
    await this.tween({ targets: back, x, duration: (48 * 1000) / 60 });
  }

  /** Lanza la bola, que siempre lo captura. */
  private async demoThrow(step: DemoBattleStep, ball: string): Promise<void> {
    const item = this.catalog?.items.get(ball as never)?.name ?? ball;
    await this.say(tr(this.context?.usedItem ?? 'STRINGID_TRAINER1USEDITEM', { B_ATK_TRAINER_NAME_WITH_CLASS: step.name, B_LAST_ITEM: item }));
    const foe: BattlerRef = { side: 'opponent', slot: 0 };
    const name = this.nameOf(foe);
    await throwToCatch(await this.ballFx(ball), {
      shakes: 3, success: true, critical: false, blocked: false, mon: this.sprites.get(keyOf(foe)) ?? null, spot: this.baseSpot(foe), depth: DEPTH.ui - 1,
    });
    this.hud(foe)?.hide();
    this.audio()?.playMusic((await (this.registry.get(REGISTRY_KEYS.app) as GameApplication).queries.gameConfig()).audio.caught, { loop: false });
    await this.say(tr(step.caught ?? 'STRINGID_GOTCHAPKMNCAUGHTPLAYER', { B_DEF_NAME: name }));
    await frames(this, 127);
  }

  /** TryShinyAnimation: las estrellas de los variocolor al salir. */
  private async shine(ref: BattlerRef, mon: PokemonData): Promise<void> {
    if (!mon.shiny) return;
    const key = 'battle:gold_stars';
    if (!this.textures.exists(key)) await this.loadImages([[key, 'battle_anims/gold_stars.png']]);
    if (!this.textures.exists(key)) return;
    const { x, y } = this.spotOf(ref, mon);
    await shinyStars(this, key, x, y, 5, () => this.audio()?.playSound('se_shiny', { pan: panOf(ref.side) }));
  }

  /** Foto y sitio de cada entrenador rival (uno, o dos si son dos entrenadores). */
  private trainerPics(state: BattleState): { key: string; x: number }[] {
    const { trainer, trainerB } = state.sides.opponent;
    if (!trainer) return [];
    if (!trainerB) return [{ key: this.trainerKey(trainer.sprite), x: TRAINER_SPOT.x }];
    return [trainer, trainerB].map((t, i) => ({ key: this.trainerKey(t.sprite), x: TWO_TRAINER_X[i] ?? TRAINER_SPOT.x }));
  }

  /** "LÍDER PETRA": clase y nombre del entrenador (B_TRAINER1_NAME_WITH_CLASS). */
  private trainerFullParams(): Record<string, string> {
    const { trainer, trainerB } = this.state?.sides.opponent ?? {};
    return {
      trainer: trainer?.name ?? '',
      trainerClass: trainer?.trainerClass ?? '',
      ...(trainerB ? { trainer2: trainerB.name, trainerClass2: trainerB.trainerClass } : {}),
    };
  }

  /** La clave del dibujo de un entrenador. */
  private trainerKey(path: string): string {
    return `trainer:${path}`;
  }

  /**
   * CreatePartyStatusSummarySprites (battle_interface.c) en combates de entrenador individuales: la barra (cuatro trozos
   * de 32×8; la del rival, en espejo) entra 5 px por fotograma y cada bola, tras su espera, con aceleración (+56/16 por
   * fotograma) y su sonido (SE_BALL_TRAY_BALL, o SE_BALL_TRAY_EXIT si es un hueco vacío). Fotogramas de la bola: llena,
   * vacía, con estado y debilitado. El rival llena las bolas desde la derecha; el jugador, desde la izquierda.
   */
  private showPartyBalls(state: BattleState): void {
    if (!this.textures.exists('battle:ball_status_bar') || !this.textures.exists('battle:ball_display')) return;
    for (const side of ['opponent', 'player'] as const) {
      const opponent = side === 'opponent';
      const party = state.sides[side].party;
      const frames = Array.from({ length: 6 }, () => 1);
      const empty = Array.from({ length: 6 }, () => true);
      const frameOf = (m: PokemonData): number => (m.currentHp <= 0 ? 3 : m.status ? 2 : 0);
      const mons = party.filter((m) => !m.isEgg);
      mons.slice(0, 6).forEach((m, n) => {
        const index = opponent ? 5 - n : n;
        frames[index] = frameOf(m);
        empty[index] = false;
      });
      // La barra: x de la plantilla (104 o 136) ∓ 96 y su desplazamiento de entrada (-100 / +100).
      // bar_Y: el rival a 40 en individuales y 32 en dobles; el jugador, a 96.
      const barY = opponent ? (state.format === 'double' ? 32 : 40) : 96;
      const bar = this.add.image(0, barY - 4, 'battle:ball_status_bar').setOrigin(0).setFlipX(opponent).setDepth(DEPTH.ui - 2);
      const barLeft = opponent ? 8 - 32 : 232 - 96;
      const balls = frames.map((frame, i) => {
        const cx = opponent ? 104 - (10 * (5 - i) + 24) : 136 + 10 * i + 24;
        return {
          image: this.add.image(cx, barY - 4, 'battle:ball_display', frame).setDepth(DEPTH.ui - 1),
          cx,
          x2: opponent ? -120 : 120,
          delay: opponent ? (6 - i) * 7 + 10 : i * 7 + 10,
          speed: 0,
          empty: empty[i] ?? true,
          done: false,
        };
      });
      const summary: PartySummary = { bar, barLeft, barX2: opponent ? -100 : 100, barStep: opponent ? 5 : -5, balls, opponent, leaving: false, blend: 16, tick: 0, done: false };
      for (const b of balls) b.image.setX(b.cx + b.x2);
      bar.setX(barLeft + summary.barX2);
      this.partySummaries.set(side, summary);
      this.audio()?.playSound('se_ball_tray_enter');
    }
    this.runPartySummaries();
  }

  /** Mueve las barras y bolas que están entrando o saliendo, fotograma a fotograma. */
  private runPartySummaries(): void {
    if (this.partySummaryLoop) return;
    const frameMs = 1000 / 60;
    let acc = 0;
    const step = (s: PartySummary): void => {
      const pan = s.opponent ? 'opponent' : 'player';
      if (!s.leaving) {
        // SpriteCB_StatusSummaryBar_Enter / SpriteCB_StatusSummaryBalls_Enter.
        if (s.barX2 !== 0) s.barX2 += s.barStep;
        for (const b of s.balls) {
          if (b.done) continue;
          if (b.delay > 0) {
            b.delay--;
            continue;
          }
          const v = b.speed + 56;
          b.speed = v & 0xfff0;
          b.x2 = s.opponent ? Math.min(0, b.x2 + (v >> 4)) : Math.max(0, b.x2 - (v >> 4));
          if (b.x2 === 0) {
            b.done = true;
            void pan;
            this.audio()?.playSound(b.empty ? 'se_ball_tray_exit' : 'se_ball_tray_ball');
          }
        }
      } else {
        // Task_HidePartyStatusSummary_BattleStart_1/2: se funden (16 → 0, uno cada dos fotogramas) mientras se van.
        if (s.tick++ % 2 === 0) s.blend--;
        s.barSpeed = (s.barSpeed ?? 0) + 32;
        s.barX2 += (s.barStep > 0 ? -1 : 1) * (s.barSpeed >> 4);
        s.barSpeed &= 0xf;
        for (const b of s.balls) {
          if (b.delay > 0) {
            b.delay--;
            continue;
          }
          const v = b.speed + 56;
          b.speed = v & 0xfff0;
          b.x2 += (s.opponent ? 1 : -1) * (v >> 4);
        }
        const alpha = Math.max(0, s.blend) / 16;
        s.bar.setAlpha(alpha);
        for (const b of s.balls) b.image.setAlpha(alpha);
        if (s.blend < -1) {
          s.done = true;
          s.bar.destroy();
          for (const b of s.balls) b.image.destroy();
        }
      }
      if (!s.done) {
        s.bar.setX(s.barLeft + s.barX2);
        for (const b of s.balls) b.image.setX(b.cx + b.x2);
      }
    };
    const onUpdate = (_t: number, delta: number): void => {
      acc += delta;
      while (acc >= frameMs) {
        acc -= frameMs;
        for (const [side, s] of this.partySummaries) {
          step(s);
          if (s.done) this.partySummaries.delete(side);
        }
      }
      if (this.partySummaries.size === 0) {
        this.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
        this.partySummaryLoop = null;
      }
    };
    this.partySummaryLoop = onUpdate;
    this.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
  }

  private partySummaryLoop: ((t: number, d: number) => void) | null = null;

  /** Task_HidePartyStatusSummary al sacar el primer Pokémon de ese lado: las bolas salen (la más cercana al centro primero). */
  private hidePartyBalls(side: SideId): void {
    const s = this.partySummaries.get(side);
    if (!s || s.leaving) return;
    s.leaving = true;
    s.balls.forEach((b, i) => {
      b.delay = 7 * (s.opponent ? 5 - i : i);
      b.speed = 0;
    });
  }

  /** Quita las bolas de los equipos. */
  private clearPartyBalls(): void {
    for (const s of this.partySummaries.values()) {
      s.bar.destroy();
      for (const b of s.balls) b.image.destroy();
    }
    this.partySummaries.clear();
  }

  /** Quita a los entrenadores. */
  private clearTrainer(): void {
    for (const t of this.trainerSprites) t.destroy();
    this.trainerSprites = [];
  }

  /** El entrenador vuelve a escena (al perder, para su frase de derrota). */
  private async trainerComesBack(): Promise<void> {
    const state = this.state;
    if (!state || this.trainerSprites.length > 0) return;
    this.trainerSprites = this.trainerPics(state).map(({ key, x }) => this.add.image(x + 32 + 96, TRAINER_SPOT.y, this.textures.exists(key) ? key : '__MISSING'));
    // BtlController_HandleTrainerSlide: entra 96 píxeles, 2 por fotograma, y se queda algo más a la derecha.
    await Promise.all(this.trainerSprites.map((image) => this.tween({ targets: image, x: image.x - 96, duration: (48 * 1000) / 60 })));
  }

  /**
   * BattleScript_TrainerASlideMsgRet: el entrenador de ese puesto entra (96 píxeles, dos por fotograma), dice algo y se va por donde
   * ha venido (en 35 fotogramas). El compañero entra por la izquierda, de espaldas.
   */
  private async trainerSpeaks(at: BattlerRef, text: string): Promise<void> {
    const side = this.state?.sides[at.side];
    const trainer = (at.slot === 1 ? side?.trainerB : null) ?? side?.trainer;
    if (!trainer) return;
    const foe = at.side === 'opponent';
    const picture = foe ? trainer.sprite : trainer.backSprite ?? trainer.sprite;
    const key = this.trainerKey(picture);
    if (!this.textures.exists(key)) await this.loadImages([[key, picture]], foe || !trainer.backSprite ? undefined : 64);
    const [x, y, from] = foe ? [TRAINER_SPOT.x + 32, TRAINER_SPOT.y, 96] : [80, 80, -96];
    // Por delante de los Pokémon y detrás de los recuadros y del texto.
    const image = this.add.image(x + from, y, this.textures.exists(key) ? key : '__MISSING', 0).setDepth(DEPTH.ui - 2);
    // De frente en el lado del jugador (los del Frente no tienen dibujo de espaldas): mira hacia los rivales.
    if (!foe && !trainer.backSprite) image.setFlipX(true);
    await this.tween({ targets: image, x, duration: (48 * 1000) / 60 });
    await this.say(text);
    await this.tween({ targets: image, x: foe ? 280 : -40, duration: (35 * 1000) / 60 });
    image.destroy();
  }

  /** Pone al día el combate y pide lo que toque: acción, relevo… */
  updateBattle(state: BattleState, context: BattleViewContext): void {
    this.state = state;
    this.context = context;
    this.safariHud?.setBalls(Number(state.field?.['safariBalls'] ?? 0));
    for (const ref of this.activeRefs(state)) {
      const mon = this.shownAt(state, ref);
      if (mon) this.onField.set(keyOf(ref), mon);
    }
    if (state.phase === 'awaiting_actions') void this.chooseActions();
    else if (state.phase === 'awaiting_replacement' || state.phase === 'awaiting_switch') void this.chooseReplacement();
    else if (state.phase === 'awaiting_shift') void this.offerShift();
    else if (state.phase === 'awaiting_catch') void this.offerCatch();
  }

  /** BattleScript_WildBattleVictory: "¡Lánzale ahora una Poké Ball!": CAPTURAR o no, y qué bola (sin elegir, se debilita). */
  private async offerCatch(): Promise<void> {
    const token = ++this.menuToken;
    const item = await this.windows?.askTwo(tr('gText_BattleCatchOrNot'), { left: 20, width: 9 }) ? await openMenu(this.game, { kind: 'battleBag', balls: true }) : null;
    if (token !== this.menuToken) return;
    await this.submit({ type: 'battle.catch', itemId: (item ?? null) as never });
  }

  /**
   * ESTILO CAMBIO (BattleScript_HandleFaintedMonSingles): "X va a sacar a Y. ¿Cambias de Pokémon?"; con SÍ se elige
   * del equipo (B no cambia) y el rival saca al suyo después.
   */
  private async offerShift(): Promise<void> {
    const token = ++this.menuToken;
    const state = this.state;
    const trainer = state?.sides.opponent.trainer;
    const nextUid = String(state?.field?.['shiftNext'] ?? '');
    // El que se ha anunciado puede venir con una Ilusión puesta.
    const next = this.announced ?? state?.sides.opponent.party.find((p) => String(p.uid) === nextUid);
    this.announced = null;
    const ask = tr('STRINGID_ENEMYABOUTTOSWITCHPKMN', {
      B_TRAINER1_NAME_WITH_CLASS: trainer ? [trainer.trainerClass, trainer.name].filter(Boolean).join(' ') : '',
      B_BUFF2: next ? this.nameOfMon(next) : '',
    }).split('\n');
    const yes = await this.battleAsk(ask);
    if (token !== this.menuToken) return;
    const index = yes ? await this.choosePartyMember(false) : null;
    if (token !== this.menuToken) return;
    await this.submit({ type: 'battle.shift', partyIndex: index });
  }

  /** El sonido del juego, si lo hay. */
  private audio(): IAudioPort | null {
    return (this.registry.get(REGISTRY_KEYS.audio) as IAudioPort | undefined) ?? null;
  }

  /** Enseña un suceso del combate y espera a que acabe. */
  async playEvent(event: DomainEvent): Promise<void> {
    switch (event.type) {
      case 'battle.pokemon_sent_out':
        return this.sendOut(event.at, event.shown ?? event.pokemon);
      case 'battle.pokemon_withdrawn': {
        // sText_Trainer1WithdrewPkmn: el rival entrenador retira al suyo; el jugador, "¡X, vuelve!".
        const opp = this.state?.sides.opponent;
        const trainer = event.at.side === 'opponent' && this.state?.kind === 'trainer' ? (opp?.owners && event.at.slot === 1 ? opp.trainerB : opp?.trainer) : null;
        if (trainer) await this.say(tr('battle.trainer_withdrew', { trainerFull: [trainer.trainerClass, trainer.name].filter(Boolean).join(' '), pokemon: this.nameOf(event.at) }));
        else await this.say(tr('battle.come_back', { pokemon: this.nameOf(event.at) }));
        this.lowHealth(event.at, null);
        await this.recall(event.at);
        return;
      }
      case 'battle.move_used': {
        const move = this.catalog?.moves.get(event.moveId);
        return this.say(tr('battle.used_move', { Pokemon: this.who(event.user), move: move?.name ?? event.moveId }));
      }
      case 'battle.move_animation':
        // ESCENA DE COMBATE: con las animaciones desactivadas no se anima el movimiento (solo el texto y el daño).
        if (!getOptions().battleScene) return;
        return this.animateMove(event);
      case 'battle.move_missed':
        return this.say(tr('battle.attack_missed', { Pokemon: this.who(event.user) }));
      case 'battle.damage_dealt':
        if (event.effectiveness > 0) {
          this.audio()?.playSound(event.effectiveness > 1 ? 'se_super_effective' : event.effectiveness < 1 ? 'se_not_effective' : 'se_effective', { pan: panOf(event.target.side) });
        }
        await this.blink(event.target);
        this.updateHp(event.target, event.hpAfter);
        await this.hud(event.target)?.animateHp(event.hpAfter, event.maxHp);
        return this.lowHealth(event.target);
      case 'battle.healed':
        this.updateHp(event.target, event.hpAfter);
        await this.hud(event.target)?.animateHp(event.hpAfter, event.maxHp);
        this.lowHealth(event.target);
        return event.announce ? this.say(tr('battle.hp_restored', { Pokemon: this.who(event.target) })) : undefined;
      case 'battle.stat_changed':
        if (event.delta !== 0 && getOptions().battleScene) {
          const stats = (await animMachine(this))?.stats;
          if (stats) await this.playAnim({ kind: 'general', id: 'stats_change', arg: statChangeArg(stats, event.stat, event.delta) }, event.target, event.target);
        }
        if (event.item) return this.say(itemStatRoseText(event.item, this.nameOf(event.target), event.target.side, event.stat, this.state?.kind === 'wild' ? 'wild' : 'trainer'));
        return this.say(statChangeText(this.who(event.target), event.stat, event.delta));
      case 'battle.status_applied':
        if (event.status !== 'none') await this.generalAnim({ at: event.target, anim: STATUS_ANIM[event.status] });
        this.hud(event.target)?.setStatus(event.status);
        return this.say(statusAppliedText(this.who(event.target), event.status));
      case 'battle.status_cured':
        this.hud(event.target)?.setStatus('none');
        return;
      case 'battle.weather_changed':
        return event.silent ? undefined : this.say(WEATHER_TEXT[event.weather]);
      case 'battle.form_changed':
        return this.changeForm(event.at, event.pokemon, event.silent === true, event.anim, event.teraType);
      case 'battle.coach':
        return this.coach(event.lines);
      case 'battle.trainer_slide':
        return this.trainerSpeaks(event.at, event.text);
      case 'battle.ghost_unveiled':
        return this.unveilGhost(event.at, event.pokemon);
      case 'battle.general_anim':
        return this.generalAnim(event);
      case 'battle.ally_switched':
        return this.swapAllies(event.side);
      case 'battle.ability_popup':
        return this.showAbilityPopUp(event.at, event.pokemon, event.ability);
      case 'battle.terrain_changed':
        // B_TERRAIN_BG_CHANGE: el fondo del campo mientras dura; al acabarse, el del sitio.
        return this.setBackdrop(event.terrain !== 'none' ? `terrain_${feature(this.catalog, 'battleUi.newTerrains') ? 'new_' : ''}${event.terrain}` : this.backdrop);
      case 'battle.semi_invulnerable':
        // Vuelo, Excavar, Buceo…: desaparece hasta que ataca.
        this.sprites.get(keyOf(event.at))?.setVisible(!event.hidden);
        return;
      case 'battle.substitute': {
        // Sustituto: el muñeco ocupa el sitio del Pokémon (substitute_front/back del original).
        const sprite = this.sprites.get(keyOf(event.at));
        const mon = this.onField.get(keyOf(event.at));
        if (!sprite || !mon) return;
        // El que aparece ya lo enseña el movimiento; el que se rompe, B_ANIM_SUBSTITUTE_FADE.
        if (!event.active && sprite.visible && getOptions().battleScene) await this.playAnim({ kind: 'general', id: 'substitute_fade' }, event.at, event.at);
        const texture = event.active ? `battle:substitute_${event.at.side === 'opponent' ? 'front' : 'back'}` : this.spriteKey(mon, event.at.side);
        if (this.textures.exists(texture)) sprite.setTexture(texture, 0);
        return;
      }
      case 'battle.pokemon_fainted': {
        const fainted = this.onField.get(keyOf(event.at));
        this.lowHealth(event.at, null);
        if (fainted) await this.audio()?.playCry(fainted.speciesId, { pan: event.at.side === 'player' ? -25 : 25, mode: 'faint' });
        this.audio()?.playSound('se_faint', { pan: panOf(event.at.side) });
        return this.faint(event.at);
      }
      case 'battle.escape_attempted':
        if (event.success) this.audio()?.playSfx('flee');
        return;
      case 'battle.exp_gained':
        return this.gainExp(event.pokemonUid, event.amount, event.expBefore, event.expAfter, event.message);
      case 'battle.level_up': {
        const mon = this.playerMon(event.pokemonUid);
        const key = this.fieldKeyOf('player', event.pokemonUid);
        if (key) this.huds.get(key)?.setLevel(event.newLevel);
        this.audio()?.playSfx('level_up');
        return this.say(tr('STRINGID_PKMNGREWTOLV', { B_BUFF1: mon ? this.nameOfMon(mon) : '', B_BUFF2: event.newLevel }));
      }
      // Lo resuelve el caso de uso del turno con battleMessage / battleAsk y la ficha para olvidar.
      case 'battle.move_learn_prompt':
        return;
      // La pregunta la hace offerShift al llegar la fase awaiting_shift.
      case 'battle.shift_offer':
        this.announced = event.pokemon;
        return;
      case 'battle.catch_offer':
        return;
      // La elección la hace el caso de uso del turno (battleChooseFainted).
      case 'battle.revive_choice':
        return;
      case 'battle.capture_attempted':
        return this.throwBall(String(event.ballId), event);
      // Lo resuelve el caso de uso del turno (ficha de la Pokédex, mote y equipo).
      case 'battle.caught':
        return;
      case 'battle.pokeblock_thrown':
        return this.throwPokeblock(event.rock === true);
      case 'item.used': {
        const item = this.catalog?.items.get(event.itemId);
        if (item?.effect.kind === 'poke_ball') return;
        return this.say(tr(this.context?.usedItem ?? 'STRINGID_PLAYERUSEDITEM', { B_LAST_ITEM: item?.name ?? event.itemId }));
      }
      case 'battle.arena_judgment':
        this.arenaWindow?.destroy();
        this.arenaWindow = new ArenaJudgmentWindow(this, event.categories, event.playerMon, event.opponentMon, DEPTH.ui + 20);
        return;
      case 'battle.message': {
        await this.say(battleMessage(event.key, { playerName: (this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.queries.player()?.name ?? '', ...event.params }, this.state?.kind === 'wild' ? 'wild' : 'trainer'));
        // El juicio de la Arena: tras cada categoría, sus símbolos; con el resultado, se cierra la ventana.
        const category = ['STRINGID_REF_JUDGE_MIND', 'STRINGID_REF_JUDGE_SKILL', 'STRINGID_REF_JUDGE_BODY'].indexOf(event.key);
        if (category >= 0) {
          this.audio()?.playSound('se_arena_timeup1');
          this.arenaWindow?.reveal(category);
        }
        if (/^STRINGID_REF_(PLAYER_WON|OPPONENT_WON|DRAW)$/.test(event.key)) {
          this.audio()?.playSound('se_arena_timeup2');
          this.arenaWindow?.destroy();
          this.arenaWindow = null;
        }
        return;
      }
      case 'battle.ended': {
        this.audio()?.stopSound?.('se_low_health');
        const trainer = this.state?.sides.opponent.trainer;
        if (event.outcome.kind === 'win' && this.state?.kind === 'trainer' && trainer) {
          await this.trainerComesBack();
          // sText_TwoInGameTrainersDefeated con dos entrenadores.
          return this.say(battleMessage(this.state.sides.opponent.trainerB ? 'two_trainers_defeated' : 'trainer_defeated', this.trainerFullParams(), 'trainer'));
        }
        return this.wait(300);
      }
      default:
        return;
    }
  }

  // ------------------------------------------------------------------ menús

  /**
   * Elección del turno: una acción por cada Pokémon del jugador en pie (dos en dobles). En el segundo, B vuelve al
   * primero y anula lo que eligió (B_ACTION_CANCEL_PARTNER).
   */
  private async chooseActions(): Promise<void> {
    const token = ++this.menuToken;
    await this.ready;
    const state = this.state;
    if (!state) return;
    // `battle.aiPlaysFlag`: la IA elige también por el jugador.
    if (Number(state.field?.['aiPlays'] ?? 0) > 0) return void (await this.submit({ type: 'battle.submit_actions', actions: [] }));
    const refs = this.activeRefs(state).filter((r) => r.side === 'player' && (this.activeOf(state, r)?.currentHp ?? 0) > 0 && !isCommanding(state, r));
    const chosen: BattleAction[] = [];
    let i = 0;
    while (i < refs.length) {
      const ref = refs[i]!;
      // Golpe, Rodar, el segundo turno de Vuelo, Otra Vez o la recarga: no se elige nada.
      const forced = forcedMoveSlot(state, ref);
      if (forced !== null) {
        chosen.push({ kind: 'fight', actor: ref, moveSlot: forced, target: this.defaultTarget(state) });
        i++;
        continue;
      }
      const action = await this.chooseActionFor(ref, chosen, i > 0);
      if (token !== this.menuToken) return;
      if (action === null) continue;
      if (action === 'back') {
        chosen.pop();
        i = Math.max(0, i - 1);
        continue;
      }
      chosen.push(action);
      i++;
      if (action.kind === 'run') break;
    }
    if (token !== this.menuToken) return;
    this.windows?.setMessage('');
    this.hideWeatherIndicator();
    await this.submit({ type: 'battle.submit_actions', actions: chosen });
  }

  /** Ya ha dicho para qué es el equipo (FIRST_BATTLE_MSG_FLAG_PARTY_MENU). */
  private coachedParty = false;

  /** HandleInputChooseAction: LUCHA / MOCHILA / POKéMON / HUIR para un combatiente, con su cursor. */
  private async chooseActionFor(ref: BattlerRef, chosen: readonly BattleAction[], canGoBack: boolean): Promise<ChosenAction> {
    const state = this.state;
    const windows = this.windows;
    if (!state || !windows) return null;
    const mine = this.activeOf(state, ref);
    if (Number(state.field?.['safari'] ?? 0) > 0) return this.chooseSafariAction(ref);
    const prompt = this.partnerPlan(state) ?? tr('gText_WhatWillPkmnDo', { B_BUFF1: mine ? this.nameOfMon(this.shownAt(state, ref) ?? mine) : '' });
    const stop = this.startSelectionBounce(ref);
    try {
      for (;;) {
        this.showWeatherIndicator(state);
        this.lastBall = state.field?.['contestBall'] === undefined ? this.showLastBall(state) : null;
        this.infoHint = this.battleInfo?.enabled ? new BattleInfoHint(this, state.format === 'double' || !!this.lastBall, DEPTH.ui - 3) : null;
        // En un concurso de capturas, en vez de la mochila están sus bolas.
        const contestBall = state.field?.['contestBall'];
        windows.balls = Number(state.field?.['contestBalls'] ?? 0);
        const choice = await windows.chooseAction(prompt, this.actionCursor.get(ref.slot) ?? 0, canGoBack, contestBall !== undefined ? 'battle.menu.contest' : 'gText_BattleMenu', state.kind === 'wild' && feature(this.catalog, 'battleUi.cursorToRun'));
        this.lastBall?.hide();
        this.lastBall = null;
        this.infoHint?.hide();
        this.infoHint = null;
        if (this.thrownWithR) {
          const itemId = this.thrownWithR;
          this.thrownWithR = null;
          return { kind: 'item', actor: ref, itemId: itemId as never, targetPartyIndex: null };
        }
        if (choice < 0) return canGoBack ? 'back' : null;
        this.actionCursor.set(ref.slot, choice);
        let action: BattleAction | null = null;
        if (choice === 0) action = await this.chooseMove(ref, chosen);
        else if (choice === 1 && contestBall !== undefined) {
          if (windows.balls > 0) action = { kind: 'item', actor: ref, itemId: String(contestBall) as never, targetPartyIndex: null };
          else await this.say(tr('battle.no_contest_balls'));
        }
        // BattleScript_ActionSelectionItemsCantBeUsed (`battle.noBagVariable`).
        else if (choice === 1 && Number(state.field?.['noBag'] ?? 0) > 0) await this.say(tr('STRINGID_ITEMSCANTBEUSEDNOW'));
        else if (choice === 1) action = await this.chooseItem(ref);
        else if (choice === 2) {
          // Task_FirstBattleEnterParty_WaitFadeIn: la primera vez, qué se ve en el equipo.
          const guide = this.coachTexts(state);
          if (guide && !this.coachedParty) await this.coach(guide.party.map((key) => ({ key })));
          this.coachedParty = true;
          action = await this.chooseSwitch(ref, chosen);
        } else if (choice === 3) {
          // PrintOakText_OakNoRunningFromATrainer.
          const guide = this.coachTexts(state);
          if (guide) {
            await this.coach([{ key: guide.noRunning }]);
            continue;
          }
          // Combates de instalación (Frente, Colina): BattleScript_AskIfWantsToForfeitMatch, "¿Quieres abandonar el combate?".
          if (state.kind === 'trainer' && Number(state.field?.['facility'] ?? 0) > 0) {
            if (await this.battleAsk([tr('STRINGID_QUESTIONFORFEITMATCH')])) return { kind: 'run', actor: ref };
            continue;
          }
          // B_RUN_TRAINER_BATTLE: rendirse contra un entrenador es como perder (BattleScript_QuestionForfeitBattle).
          if (state.kind === 'trainer') {
            if (await this.battleAsk(textPages('STRINGID_QUESTIONFORFEITBATTLE'))) return { kind: 'run', actor: ref };
            continue;
          }
          if (!state.canEscape || (this.catalog && isTrappedIn(state, ref, this.catalog) && this.heldEffect(mine) !== 'can_always_run')) {
            await this.say(tr('STRINGID_CANTESCAPE'));
            continue;
          }
          action = { kind: 'run', actor: ref };
        }
        if (action) return action;
      }
    } finally {
      stop();
    }
  }

  /** B_SHOW_PARTNER_TARGET: "Partner will use:", su movimiento y unas flechas que dicen contra quién. */
  private partnerPlan(state: BattleState): string | null {
    if (!feature(this.catalog, 'battleUi.partnerTarget') || !state.sides.player.trainerB) return null;
    const plan = (this.registry.get(REGISTRY_KEYS.app) as GameApplication).queries.partnerPlan(state);
    if (!plan) return null;
    const move = this.catalog?.moves.get(plan.moveId);
    if (!move) return null;
    const at = plan.target.side === 'opponent' ? '{UP_ARROW}' : '{DOWN_ARROW}';
    const arrows: Readonly<Partial<Record<Move['target'], string>>> = {
      selected: plan.target.slot === (plan.target.side === 'opponent' ? 0 : 1) ? ` -${at}` : ` ${at}-`,
      user_and_ally: ' {DOWN_ARROW}{DOWN_ARROW}', all_opponents: ' {UP_ARROW}{UP_ARROW}', all_others: ' {V_D_ARROW}{UP_ARROW}', field: ' {V_D_ARROW}{V_D_ARROW}',
    };
    return tr('battle.partner_will_use', { move: move.name, arrows: arrows[move.target] ?? '' });
  }

  /** ¿Se enseña algo de esa especie? (SHOW_*_NEVER, _ALWAYS, _CAUGHT y _SEEN). */
  private known(when: 'never' | 'always' | 'caught' | 'seen', mon: PokemonData): boolean {
    if (when === 'never' || when === 'always') return when === 'always';
    const dex = (this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.queries.player()?.pokedex;
    const id = String(this.catalog?.species.get(mon.speciesId)?.baseSpecies ?? mon.speciesId);
    return (dex?.[when] as readonly string[] | undefined)?.includes(id) ?? false;
  }

  /** LoadTypeIcons: los tipos de todos los que están en pie, si toca (B_SHOW_TYPES); los que no se conocen, "???". */
  private showTypeIcons(state: BattleState, ref: BattlerRef): TypeIcons | null {
    const when = feature(this.catalog, 'battleUi.types');
    const own = this.shownAt(state, ref);
    if (when === 'never' || (when === 'seen' && own && !this.known(when, own))) return null;
    const { queries } = this.registry.get(REGISTRY_KEYS.app) as GameApplication;
    const alive = this.activeRefs(state).filter((r) => (this.activeOf(state, r)?.currentHp ?? 0) > 0);
    return new TypeIcons(this, alive.map((r) => {
      const mon = this.shownAt(state, r)!;
      const looks = this.looksLike(mon);
      const types = !this.known(when, mon) ? (['mystery'] as const)
        // Con una Ilusión, los de quien aparenta ser, salvo que le hayan cambiado los suyos.
        : illusionOf(state, r) ? shownTypes(state, r, this.catalog!.species)
        : looks !== String(mon.speciesId) ? this.catalog?.species.get(looks as never)?.types ?? [] : queries.moveAgainst(state, ref, mon.moves[0]!.moveId, r).against;
      return { ref: r, types, double: state.format === 'double' && state.sides[r.side].active.filter(Boolean).length > 1, bounce: () => this.huds.get(keyOf(r))?.dy ?? 0 };
    }), DEPTH.ui - 4);
  }

  /**
   * Zona Safari (SafariHandleChooseAction / HandleInputChooseAction de battle_controller_safari.c): BALL, POKéCUBO,
   * ACERCARSE y HUIR con "¿Qué hará {jugador}?". POKéCUBO abre el Estuche de Pokécubos (OpenPokeblockCaseInBattle).
   */
  private async chooseSafariAction(ref: BattlerRef): Promise<ChosenAction> {
    const state = this.state;
    const windows = this.windows;
    if (!state || !windows) return null;
    const prompt = tr('gText_WhatWillPkmnDo2', { B_PLAYER_NAME: String(state.field?.['safariPlayer'] ?? '') });
    const baits = Number(state.field?.['safariBaits'] ?? 0) > 0;
    for (;;) {
      const choice = await windows.chooseAction(prompt, this.actionCursor.get(ref.slot) ?? 0, false, baits ? 'gText_SafariZoneMenuFrlg' : 'gText_SafariZoneMenu');
      if (choice < 0) continue;
      this.actionCursor.set(ref.slot, choice);
      if (choice === 0) return { kind: 'safari_ball', actor: ref };
      if (baits && choice === 1) return { kind: 'safari_bait', actor: ref };
      if (baits && choice === 2) return { kind: 'safari_rock', actor: ref };
      if (choice === 1) {
        // B_ACTION_SAFARI_POKEBLOCK: el estuche en modo combate; sin elegir, se vuelve al menú.
        const index = await choosePokeblock(this.game, 'battle');
        if (index >= 0) return { kind: 'safari_pokeblock', actor: ref, pokeblockIndex: index, name: '', reaction: 0 };
        continue;
      }
      if (choice === 2) return { kind: 'safari_go_near', actor: ref };
      if (choice === 3) return { kind: 'run', actor: ref };
    }
  }

  /** Lo que dice el profesor en el primer combate, si es ese. */
  private coachTexts(state: BattleState): CoachTexts | null {
    const raw = state.field?.['coach'];
    return raw === undefined ? null : (JSON.parse(String(raw)) as CoachTexts);
  }

  /** DoBounceEffect del recuadro y del Pokémon que está eligiendo (EndBounceEffect al terminar). */
  private startSelectionBounce(ref: BattlerRef): () => void {
    const key = keyOf(ref);
    const hud = this.huds.get(key);
    hud?.bounce(true, 7);
    const sprite = this.sprites.get(key);
    const baseY = sprite?.y ?? 0;
    const stopMon = sprite ? startBounce(this, (dy) => sprite.setY(baseY + dy), 192, 7, 1) : () => {};
    return () => {
      hud?.bounce(false);
      stopMon();
      if (sprite?.active) sprite.setY(baseY);
    };
  }

  /** HandleInputChooseMove: los cuatro movimientos con su PP, su tipo y la eficacia contra el objetivo. */
  private async chooseMove(ref: BattlerRef, chosen: readonly BattleAction[] = []): Promise<BattleAction | null> {
    const state = this.state;
    const mon = state ? this.activeOf(state, ref) : null;
    if (!state || !mon || !this.windows) return null;
    const defaultTarget = this.defaultTarget(state);
    const locked = this.choiceLock(state, ref, mon);
    // La mecánica encendida cambia lo que se puede elegir (un movimiento Z se salta Mofa, Tormento…).
    let using = (): GimmickKind | null => null;
    const blocked = (i: number): string | null => (this.catalog ? moveBlockReason(state, ref, i, this.catalog, locked, using()) : null);
    if (mon.moves.every((_m, i) => blocked(i) !== null)) {
      await this.say(tr('battle.no_moves_left', { pokemon: this.nameOfMon(mon) }));
      return { kind: 'fight', actor: ref, moveSlot: -1, target: defaultTarget };
    }
    // Palacio Batalla: no hay menú de movimientos; el Pokémon elige solo (PlayerChooseMoveInBattlePalace, tras 8
    // fotogramas) y el motor decide cuál según su naturaleza.
    if (state.rules?.palace) {
      await new Promise<void>((resolve) => this.time.delayedCall((8 * 1000) / 60, () => resolve()));
      return { kind: 'fight', actor: ref, moveSlot: Math.max(0, mon.moves.findIndex((_m, i) => blocked(i) === null)), target: defaultTarget };
    }
    const views: MoveSlotView[] = mon.moves.map((slot) => {
      const move = this.catalog?.moves.get(slot.moveId);
      const max = move ? maxPp(move, slot.ppUps ?? 0) : slot.pp;
      return { name: move?.name ?? String(slot.moveId), pp: slot.pp, maxPp: max, type: move ? TYPE_LABEL[this.shownMoveType(ref, mon, move, false)] : '', effectiveness: this.effectivenessAgainst(ref, slot.moveId, defaultTarget) };
    });
    // La mecánica que puede usar (si el compañero no ha elegido ya la misma este turno): su botón y START.
    const usable = this.catalog ? usableGimmick(state, ref, this.catalog) : null;
    const gimmick = usable && !chosen.some((a) => a.kind === 'fight' && a.gimmick === usable) ? usable : null;
    let selected = false;
    using = () => (selected ? gimmick : null);
    const hud = this.huds.get(keyOf(ref));
    const trigger = gimmick && hud ? new GimmickTrigger(this, gimmick, hud.center, state.format === 'double' ? 4 : 10, DEPTH.ui - 6) : null;
    // Movimientos Z: el botón solo sale en los que tienen el suyo (TryChangeZTrigger) y START enseña cuál es.
    const zMoves = gimmick === 'z_move' && this.catalog ? mon.moves.map((slot) => {
      const move = this.catalog!.moves.get(slot.moveId);
      return move && slot.pp > 0 ? zMoveFor(mon, move, this.catalog!) : null;
    }) : [];
    this.windows.canSwap = gen(this.catalog, 'moveRearrangementInBattle') < 4;
    const typeIcons = this.showTypeIcons(state, ref);
    const cursorNow = Math.min(this.moveCursor.get(ref.slot) ?? 0, mon.moves.length - 1);
    if (gimmick === 'z_move') trigger?.setShown(!!zMoves[cursorNow]);
    // Con Dinamax (activo o elegido), los nombres son los de los movimientos Dinamax.
    const dynamaxed = activeGimmickOf(new BattleDraft(state), 'player', mon.uid) === 'dynamax';
    const maxViews = (): MoveSlotView[] => views.map((view, i) => {
      const base = this.catalog?.moves.get(mon.moves[i]!.moveId);
      const move = base && this.catalog ? maxMoveFor(mon, base, this.catalog) : undefined;
      return move ? { ...view, name: move.name, type: TYPE_LABEL[move.type] } : view;
    });
    const teraViews = (): MoveSlotView[] => views.map((view, i) => {
      const move = this.catalog?.moves.get(mon.moves[i]!.moveId);
      return move ? { ...view, type: TYPE_LABEL[this.shownMoveType(ref, mon, move, true)] } : view;
    });
    const shownViews = (): MoveSlotView[] => (dynamaxed || (gimmick === 'dynamax' && selected) ? maxViews() : gimmick === 'tera' && selected ? teraViews() : views);
    const hooks: MoveMenuHooks | null = gimmick ? {
      onStart: (index) => {
        if (gimmick === 'z_move' && !zMoves[index]) return null;
        selected = !selected;
        trigger?.setOn(selected);
        return shownViews();
      },
      onCursor: (index) => {
        if (gimmick === 'z_move') trigger?.setShown(!!zMoves[index]);
      },
      special: (index) => {
        const z = zMoves[index];
        const base = this.catalog?.moves.get(mon.moves[index]?.moveId ?? '');
        return gimmick === 'z_move' && selected && z && base ? this.zMoveView(mon, base, z) : null;
      },
      onCancel: () => {
        if (gimmick !== 'z_move' || !selected) return false;
        selected = false;
        trigger?.setOn(false);
        return true;
      },
    } : null;
    try {
      for (;;) {
        const current = Math.min(this.moveCursor.get(ref.slot) ?? 0, views.length - 1);
        const info = this.demo ? undefined : (i: number): MoveInfo | null => this.moveInfo(mon, i, dynamaxed || (gimmick === 'dynamax' && selected));
        const index = await this.windows.chooseMove(shownViews(), current, hooks, info);
        if (index === SWAP_MOVES) {
          // B_MOVE_REARRANGEMENT_IN_BATTLE: se han cambiado dos de sitio (HandleMoveSwitching) y se vuelve a elegir.
          const [a, b] = this.windows.swapped;
          this.moveCursor.set(ref.slot, b);
          await this.submit({ type: 'battle.swap_moves', slot: ref.slot, a, b });
          this.state = (this.registry.get(REGISTRY_KEYS.app) as GameApplication).session.battle ?? this.state;
          return this.chooseMove(ref, chosen);
        }
        if (index < 0) return null;
        this.moveCursor.set(ref.slot, index);
        // Sin PP, anulado, con Mofa, con Tormento o bloqueado por un objeto de elección.
        const reason = blocked(index);
        if (reason) {
          const item = mon.heldItemId ? (this.catalog?.items.get(mon.heldItemId)?.name ?? '') : '';
          const moveName = this.catalog?.moves.get((reason === 'STRINGID_ITEMALLOWSONLYYMOVE' ? locked : mon.moves[index]?.moveId) ?? '')?.name ?? '';
          await this.say(battleMessage(reason, { atk: this.nameOfMon(mon), atkSide: 'player', move: moveName, buff1: moveName, item }, state.kind));
          continue;
        }
        const usedMove = (gimmick === 'z_move' && selected ? zMoves[index]?.id : undefined) ?? mon.moves[index]?.moveId ?? '';
      const target = state.format === 'double' ? await this.chooseTarget(ref, dynamaxed || (gimmick === 'dynamax' && selected) ? maxMoveFor(mon, this.catalog!.moves.get(usedMove)!, this.catalog!).id : usedMove, views, index) : defaultTarget;
        if (!target) continue;
        return { kind: 'fight', actor: ref, moveSlot: index, target, ...(gimmick && selected ? { gimmick } : {}) };
      }
    } finally {
      trigger?.destroy();
      typeIcons?.hide();
    }
  }

  /** L al elegir acción (OpenBattleStatusMenu): el menú de información; al cerrarlo sigue el de acciones. */
  private async openBattleInfo(): Promise<void> {
    if (!this.state || !this.catalog || !this.battleInfo) return;
    this.selectSound();
    this.infoOpen = true;
    await BattleInfoScreen.run(this, DEPTH.ui + 100, {
      state: this.state,
      catalog: this.catalog,
      config: this.battleInfo,
      playerName: (this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.queries.player()?.name ?? '',
      indicator: (ref, mon) => this.indicatorOf(ref, mon),
      nameOf: (mon) => this.nameOfMon(mon),
      sound: () => this.selectSound(),
      hook: (handler) => {
        this.buttonHook = handler;
      },
    });
    this.infoOpen = false;
  }

  /** La ventana de la última bola: solo contra un salvaje al que se le pueda lanzar (CanThrowLastUsedBall). */
  /**
   * ShowWeatherIndicator (B_SHOW_WEATHER_INDICATOR): mientras se eligen las acciones, el dibujo del clima baja desde
   * arriba, un píxel por fotograma, hasta quedar en (120, 8). Con Aclimatación o Bucle Aire no hay clima que enseñar.
   */
  private showWeatherIndicator(state: BattleState): void {
    if (this.weatherIndicator) return;
    const key = `battle:weather_${state.weather.weather}`;
    const calm = (['player', 'opponent'] as const).some((side) => state.sides[side].active.some((b) => {
      const mon = b && state.sides[side].party.find((p) => p.uid === b.pokemonUid);
      return !!mon && mon.currentHp > 0 && ['cloud_nine', 'air_lock'].includes(String(b.vol?.['ability'] ?? mon.abilityId));
    }));
    if (calm || state.weather.weather === 'none' || !this.textures.exists(key)) return;
    const instant = feature(this.catalog, 'battleUi.instantWeather');
    this.weatherIndicator = this.add.image(120, instant ? 8 : -8, key).setDepth(DEPTH.ui - 3);
    if (instant) return;
    this.tweens.add({ targets: this.weatherIndicator, y: 8, duration: (16 * 1000) / 60 });
  }

  /** HideWeatherIndicator: al terminar de elegir todos, sube y se va. */
  private hideWeatherIndicator(): void {
    const image = this.weatherIndicator;
    if (!image) return;
    this.weatherIndicator = null;
    this.tweens.killTweensOf(image);
    if (feature(this.catalog, 'battleUi.instantWeather')) return image.destroy();
    this.tweens.add({ targets: image, y: -8, duration: ((image.y + 8) * 1000) / 60, onComplete: () => image.destroy() });
  }

  /** La ventana de la última bola, si se puede capturar. */
  private showLastBall(state: BattleState): LastBall | null {
    const foes = state.sides.opponent.active.flatMap((b) => (b && (state.sides.opponent.party.find((p) => p.uid === b.pokemonUid)?.currentHp ?? 0) > 0 ? [b] : []));
    if (state.kind !== 'wild' || Number(state.field?.['noBag'] ?? 0) > 0 || foes.length !== 1 || foes[0]!.vol?.['semi'] || this.boxesFull()) return null;
    return LastBall.create(this, {
      balls: (this.context?.inventory.poke_balls ?? []).map((b) => String(b.itemId)),
      double: state.format === 'double',
      depth: DEPTH.ui - 3,
      held: () => (this.keys?.isDown('r') ?? false) || ((this.registry.get(REGISTRY_KEYS.pad) as VirtualPad | undefined)?.isDown('r') ?? false),
      sound: () => this.selectSound(),
      icon: (id) => this.itemIcon(id),
      throwBall: (id) => {
        this.thrownWithR = id;
        this.windows?.cancel();
      },
    });
  }

  /** Carga el icono de un objeto; `null` si no tiene. */
  private async itemIcon(id: string): Promise<string | null> {
    const path = this.catalog?.items.get(id as never)?.icon;
    if (!path) return null;
    const key = `battle:item:${id}`;
    if (!this.textures.exists(key)) {
      await new Promise<void>((resolve) => {
        this.load.image(key, path);
        this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.load.start();
      });
    }
    return this.textures.exists(key) ? key : null;
  }

  /** Categoría, potencia, precisión y descripción del movimiento bajo el cursor (con Dinamax, las del Dinamax). */
  private moveInfo(mon: PokemonData, index: number, dynamax: boolean): MoveInfo | null {
    const base = this.catalog?.moves.get(mon.moves[index]?.moveId ?? '');
    if (!base || !this.catalog) return null;
    const move = dynamax ? maxMoveFor(mon, base, this.catalog) : base;
    return { category: { physical: 0, special: 1, status: 2 }[base.category], power: move.power ?? 0, accuracy: dynamax ? 0 : base.accuracy, description: move.description ?? base.description ?? '' };
  }

  /** MoveSelectionDisplayZMove: el nombre del movimiento Z (o "Z-" y el suyo si es de estado) y su potencia o su efecto. */
  private zMoveView(mon: PokemonData, base: Move, z: Move): { name: string; line: string; type: string } {
    const type = TYPE_LABEL[z.type];
    if (base.category === 'status') {
      const effect = zEffectOf(base, !!this.catalog?.species.get(mon.speciesId)?.types.includes('ghost'));
      const boost = /^(atk|def|spd|spatk|spdef|acc|evsn)_up_(\d)$/.exec(effect);
      const stat = boost ? Z_STAT[boost[1] ?? ''] : undefined;
      const line = stat ? `${'+'.repeat(Number(boost![2]))} ${statName(stat)}` : effect === 'none' ? (feature(this.catalog, 'battleUi.uselessZInfo') ? tr('battle_z_move.sText_NoAdditionalEffect') : '') : tr(`battle.z_effect.${effect}`);
      return { name: tr('battle.z_status_move', { move: base.name }), line, type: TYPE_LABEL[base.type] };
    }
    if (z.category === 'status') return { name: z.name, line: tr('battle.z_effect.all_stats_up_2'), type };
    return { name: z.name, line: tr('battle.z_power', { power: String(z.special?.byType ? zMovePower(base) : z.power) }), type };
  }

  /** Objetivo por defecto: el rival izquierdo (B_POSITION_OPPONENT_LEFT) o, si no está, el derecho. */
  private defaultTarget(state: BattleState): BattlerRef {
    const alive = this.activeRefs(state).filter((r) => r.side === 'opponent' && (this.activeOf(state, r)?.currentHp ?? 0) > 0);
    return alive.find((r) => r.slot === 0) ?? alive[0] ?? OPPONENT;
  }

  /** Eficacia del movimiento contra el objetivo (vacío si es de estado). */
  private effectivenessAgainst(user: BattlerRef, moveId: string, target: BattlerRef): string {
    const move = this.catalog?.moves.get(moveId);
    const { state } = this;
    const foe = state ? this.activeOf(state, target) : null;
    if (!move || !state || !foe || move.category === 'status' || !this.catalog || !this.known(feature(this.catalog, 'battleUi.effectiveness'), foe)) return '';
    const { type, against } = (this.registry.get(REGISTRY_KEYS.app) as GameApplication).queries.moveAgainst(state, user, move.id, target);
    const chart = Number(state.field?.['inverse'] ?? 0) > 0 ? this.catalog.typeChart.inverse() : this.catalog.typeChart;
    return effectivenessIcon(chart.effectiveness(type ?? move.type, against));
  }

  /** MoveSelectionDisplayMoveType: el tipo del menú; el de ahora solo en unos pocos, o en todos con `moves.dynamicTypes`. */
  private shownMoveType(ref: BattlerRef, mon: PokemonData, move: Move, teraSelected: boolean): PokemonType {
    const { state, catalog } = this;
    if (!state || !catalog) return move.type;
    if (move.effect.kind === 'tera_blast' && (teraSelected || activeGimmickOf(new BattleDraft(state), ref.side, mon.uid) === 'tera')) return teraTypeOf(mon, catalog);
    if (move.effect.kind === 'tera_starstorm' && teraSelected && String(mon.speciesId) === 'terapagos_terastal') return 'stellar';
    if (move.effect.kind === 'ivy_cudgel' || move.effect.kind === 'tera_starstorm') return ownMoveType(mon, move, catalog) ?? move.type;
    return feature(catalog, 'moves.dynamicTypes') ? (this.registry.get(REGISTRY_KEYS.app) as GameApplication).queries.moveAgainst(state, ref, move.id, null).type ?? move.type : move.type;
  }

  /**
   * En dobles (HandleInputChooseTarget / HandleInputShowTargets, B_SHOW_TARGETS): los movimientos con objetivo
   * elegido dejan mover el cursor entre los combatientes (el elegido parpadea y su recuadro bota); los de área
   * enseñan a quiénes darán y esperan A; B vuelve a los movimientos.
   */
  private async chooseTarget(user: BattlerRef, moveId: string, views: MoveSlotView[], index: number): Promise<BattlerRef | null> {
    const state = this.state;
    const move = this.catalog?.moves.get(moveId);
    if (!state || !move || !this.windows) return null;
    const alive = (r: BattlerRef): boolean => (this.activeOf(state, r)?.currentHp ?? 0) > 0;
    const allyRef: BattlerRef = { side: 'player', slot: 1 - user.slot };
    const foes = this.activeRefs(state).filter((r) => r.side === 'opponent' && alive(r));
    const fallback = this.defaultTarget(state);
    switch (move.target) {
      case 'selected':
      case 'user_or_ally':
        break;
      case 'all_opponents':
      case 'opponents_field':
        return (await this.showTargets(foes)) ? fallback : null;
      case 'all_others':
        return (await this.showTargets([...foes, ...(alive(allyRef) ? [allyRef] : [])])) ? fallback : null;
      case 'user_and_ally':
        return (await this.showTargets([user, ...(alive(allyRef) ? [allyRef] : [])])) ? user : null;
      case 'field':
        return (await this.showTargets(this.activeRefs(state).filter(alive))) ? user : null;
      default:
        // Usuario, aliado, al azar o "depende": no se elige.
        return move.target === 'user' || move.target === 'ally' ? user : fallback;
    }
    // TARGET_USER_OR_ALLY: solo el propio o el aliado.
    const candidates = move.target === 'user_or_ally'
      ? [user, ...(alive(allyRef) ? [allyRef] : [])]
      : TARGET_ORDER.map(refOf).filter((r) => alive(r) && !(r.side === user.side && r.slot === user.slot));
    if (candidates.length === 0) return fallback;
    let cursor = move.target === 'user_or_ally' ? 0 : Math.max(0, candidates.findIndex((r) => keyOf(r) === keyOf(fallback)));
    const refresh = (): void => {
      const target = candidates[cursor]!;
      views[index] = { ...views[index]!, effectiveness: this.effectivenessAgainst(user, moveId, target) };
      this.windows?.showMoveDetail(views[index]!);
    };
    refresh();
    let stop = this.showAsTarget([candidates[cursor]!], 15);
    const result = await new Promise<BattlerRef | null>((resolve) => {
      this.buttonHook = (button) => {
        if (button === 'a' || button === 'b') {
          this.selectSound();
          this.buttonHook = null;
          resolve(button === 'a' ? candidates[cursor]! : null);
          return;
        }
        if (button === 'start' || button === 'select') return;
        const forward = button === 'right' || button === 'down';
        cursor = (cursor + (forward ? 1 : candidates.length - 1)) % candidates.length;
        this.selectSound();
        stop();
        stop = this.showAsTarget([candidates[cursor]!], 15);
        refresh();
      };
    });
    stop();
    return result;
  }

  /** HandleInputShowTargets: los objetivos parpadean hasta pulsar A (sí) o B (volver). */
  private async showTargets(targets: readonly BattlerRef[]): Promise<boolean> {
    const stop = this.showAsTarget(targets, 15);
    const ok = await new Promise<boolean>((resolve) => {
      this.buttonHook = (button) => {
        if (button !== 'a' && button !== 'b') return;
        this.selectSound();
        this.buttonHook = null;
        resolve(button === 'a');
      };
    });
    stop();
    return ok;
  }

  /** SpriteCB_ShowAsMoveTarget: el sprite se enciende y apaga cada 8 fotogramas y su recuadro bota. */
  private showAsTarget(targets: readonly BattlerRef[], delta: number): () => void {
    const stops = targets.map((ref) => {
      const key = keyOf(ref);
      const sprite = this.sprites.get(key);
      const hud = this.huds.get(key);
      hud?.bounce(true, delta);
      const timer = sprite ? this.time.addEvent({ delay: (8 * 1000) / 60, loop: true, callback: () => sprite.setVisible(!sprite.visible) }) : null;
      return () => {
        timer?.remove(false);
        if (sprite?.active) sprite.setVisible(true);
        hud?.bounce(false);
      };
    });
    return () => stops.forEach((s) => s());
  }

  /** La mochila del original en modo combate (ITEMMENULOCATION_BATTLE). */
  private async chooseItem(ref: BattlerRef): Promise<BattleAction | null> {
    for (;;) {
      const action = await this.pickItem(ref);
      const item = action?.kind === 'item' ? this.catalog?.items.get(action.itemId) : undefined;
      if (!action || action.kind !== 'item' || !item || item.effect.kind === 'poke_ball' || !this.state) return action;
      const { targetPartyIndex, moveIndex } = action;
      if (battleItemWorks(this.state, item, { slot: ref.slot, targetPartyIndex, ...(moveIndex !== undefined ? { moveIndex } : {}) }, this.catalog ?? undefined)) return action;
      // No haría nada: se dice y se vuelve a la mochila.
      await this.say(tr('gText_WontHaveEffect'));
    }
  }

  /** Lo que se elige en la mochila y, si hace falta, en quién. */
  private async pickItem(ref: BattlerRef): Promise<BattleAction | null> {
    const itemId = await openMenu(this.game, { kind: 'battleBag' });
    const item = itemId ? this.catalog?.items.get(itemId as never) : undefined;
    if (!item) return null;
    if (item.effect.kind === 'poke_ball') {
      // GetBallThrowableState: con dos salvajes en pie, sin sitio en el PC o con el salvaje fuera de la vista no se puede.
      const state = this.state;
      const foes = state ? state.sides.opponent.active.flatMap((b) => (b && (state.sides.opponent.party.find((p) => p.uid === b.pokemonUid)?.currentHp ?? 0) > 0 ? [b] : [])) : [];
      const problem = foes.length > 1 ? 'item_use.sText_CantThrowPokeBall_TwoMons'
        : this.boxesFull() ? 'gText_BoxFull'
          : foes.some((b) => b.vol?.['semi']) ? 'item_use.sText_CantThrowPokeBall_SemiInvulnerable'
            : Number(state?.field?.['noCatching'] ?? 0) > 0 ? 'item_use.sText_CantThrowPokeBall_Disabled' : null;
      if (problem) {
        for (const page of textPages(problem)) await this.say(page);
        return null;
      }
      return { kind: 'item', actor: ref, itemId: item.id, targetPartyIndex: null };
    }
    // Objetos X, Directo, Protección X y Muñeco Poké: sobre el que está luchando, sin elegir.
    if (['stat_boost', 'all_stats', 'dire_hit', 'guard_spec', 'battle_escape', 'poke_flute'].includes(item.effect.kind)) {
      // B_X_ITEMS_CROSSUSE: en dobles, los objetos X se pueden usar en el compañero.
      const side = this.state?.sides.player;
      if (item.effect.kind === 'stat_boost' && side && side.active.filter(Boolean).length > 1) {
        const index = await this.choosePartyMember(false, true);
        if (index === null) return null;
        if (side.active.some((b) => b?.pokemonUid === side.party[index]?.uid)) return { kind: 'item', actor: ref, itemId: item.id, targetPartyIndex: index };
        await this.say(tr('gText_WontHaveEffect'));
        return null;
      }
      return { kind: 'item', actor: ref, itemId: item.id, targetPartyIndex: null };
    }
    const target = await this.choosePartyMember(false, true);
    if (target === null) return null;
    // Éter (y Baya Zanama): a qué movimiento.
    if (item.effect.kind === 'restore_pp' && !item.effect.allMoves && this.windows) {
      const mon = this.state?.sides.player.party[target];
      if (!mon) return null;
      const views: MoveSlotView[] = mon.moves.map((slot) => {
        const move = this.catalog?.moves.get(slot.moveId);
        return { name: move?.name ?? String(slot.moveId), pp: slot.pp, maxPp: move ? maxPp(move, slot.ppUps ?? 0) : slot.pp, type: move ? TYPE_LABEL[move.type] : '', effectiveness: '' };
      });
      const moveIndex = await this.windows.chooseMove(views, 0);
      if (moveIndex < 0) return null;
      return { kind: 'item', actor: ref, itemId: item.id, targetPartyIndex: target, moveIndex };
    }
    return { kind: 'item', actor: ref, itemId: item.id, targetPartyIndex: target };
  }

  /** IsPlayerPartyAndPokemonStorageFull. */
  private boxesFull(): boolean {
    const player = (this.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined)?.queries.player();
    return !!player && player.party.length >= MAX_PARTY_SIZE && !Storage.storeMon(PlayerState.fromJSON(player), player.party[0]!).ok;
  }

  /** Cambio: no vale el que ya eligió el compañero ("ya está elegido"). */
  /** Objeto de elección: el movimiento al que obliga (el último que usó), o null. */
  private choiceLock(state: BattleState, ref: BattlerRef, mon: PokemonData): string | null {
    const last = state.sides[ref.side].active[ref.slot]?.lastMoveId ?? null;
    const effect = this.heldEffect(mon);
    if (!last || !effect?.startsWith('choice_')) return null;
    return mon.moves.some((m) => m.moveId === last) ? last : null;
  }

  /** El efecto del objeto que lleva. */
  private heldEffect(mon: PokemonData | null): string | null {
    return mon?.heldItemId ? (this.catalog?.items.get(mon.heldItemId)?.holdEffect ?? null) : null;
  }

  /** Pide a quién sacar en vez de atacar; `null` si se cancela o no puede irse. */
  private async chooseSwitch(ref: BattlerRef, chosen: readonly BattleAction[]): Promise<BattleAction | null> {
    // Atrapado (Atadura, Mal de Ojo, Arraigo…): gText_PkmnCantSwitchOut.
    const state = this.state;
    if (state && this.catalog && isTrappedIn(state, ref, this.catalog)) {
      const mon = this.activeOf(state, ref);
      await this.say(tr('gText_PkmnCantSwitchOut', { STR_VAR_1: mon ? this.nameOfMon(mon) : '' }));
      return null;
    }
    const taken = chosen.flatMap((a) => (a.kind === 'switch' ? [a.partyIndex] : []));
    const index = await this.choosePartyMember(false, false, taken);
    return index === null ? null : { kind: 'switch', actor: ref, partyIndex: index };
  }

  /** Pide quién sustituye al debilitado. */
  private async chooseReplacement(): Promise<void> {
    const token = ++this.menuToken;
    const index = await this.choosePartyMember(true);
    if (token !== this.menuToken || index === null) return;
    await this.submit({ type: 'battle.replace', partyIndex: index });
  }

  /** Plegaria Vital: elegir un debilitado del jugador (no se puede salir sin elegir). */
  async chooseFainted(): Promise<number> {
    const side = this.state?.sides.player;
    const party = side?.party ?? [];
    const partner = side?.trainerB && side.owners
      ? { uids: party.filter((_, i) => side.owners?.[i] === 1).map((p) => String(p.uid)), name: side.trainerB.name }
      : undefined;
    return openMenu(this.game, {
      kind: 'battleParty',
      request: { party, activeUid: null, mustChoose: true, fainted: true, double: this.state?.format === 'double', ...(partner ? { partner } : {}) },
    });
  }

  /** El equipo del original en combate, con los PS y estados del combate. */
  private async choosePartyMember(mustChoose: boolean, forItem = false, taken: readonly number[] = []): Promise<number | null> {
    const side = this.state?.sides.player;
    const party = side?.party ?? [];
    const activeUids = (side?.active ?? []).flatMap((b) => (b ? [String(b.pokemonUid)] : []));
    // Combate con pareja: los del compañero se ven pero no se pueden sacar.
    const partner = side?.trainerB && side.owners
      ? { uids: party.filter((_, i) => side.owners?.[i] === 1).map((p) => String(p.uid)), name: side.trainerB.name }
      : undefined;
    const index = await openMenu(this.game, {
      kind: 'battleParty',
      request: { party, activeUid: activeUids[0] ?? null, activeUids, selected: taken.map((i) => String(party[i]?.uid ?? '')), mustChoose, forItem, double: this.state?.format === 'double', ...(partner ? { partner } : {}) },
    });
    return index < 0 || index >= party.length ? null : index;
  }

  /** Manda al juego lo elegido. */
  private async submit(command: Parameters<IGameCommandBus['dispatch']>[0]): Promise<void> {
    const bus = this.bus;
    if (!bus) return;
    const result = await bus.dispatch(command);
    if (!result.ok) {
      await this.say(errorText(result.error));
      if (this.state) this.updateBattle(this.state, this.context ?? { inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [] } });
    }
  }

  /** SwapHpBarsWithHpText (START en dobles): los PS del jugador en números o en barra. */
  private swapHpBarsWithText(): void {
    this.hpNumbers = !this.hpNumbers;
    for (const hud of this.huds.values()) hud.showHpNumbers(this.hpNumbers);
  }

  // ------------------------------------------------------------- animaciones

  /** Especie con la que se dibuja (Unown según su letra; el resto, la suya). */
  private looksLike(p: PokemonData): string {
    return appearanceSpeciesId(this.catalog?.species.get(p.speciesId), p.speciesId, p.personality);
  }

  /** Hoja del sprite de frente (rival) o de espalda (jugador), o null si no hay datos. */
  private spritePath(p: PokemonData, side: SideId): string | null {
    const s = this.catalog?.species.get(this.looksLike(p) as never);
    if (!s) return null;
    const sprites = monSprites(s, p);
    if (side === 'opponent') return p.shiny ? sprites.frontShiny : sprites.front;
    return p.shiny ? sprites.backShiny : sprites.back;
  }

  /** Carga los dibujos de los que combaten. */
  private async loadSprites(state: BattleState): Promise<void> {
    const wanted = new Map<string, string>();
    for (const side of ['opponent', 'player'] as const) {
      for (const p of state.sides[side].party) {
        const path = this.spritePath(p, side);
        if (path) wanted.set(this.spriteKey(p, side), path);
      }
    }
    let pending = 0;
    for (const [key, path] of wanted) {
      if (this.textures.exists(key)) continue;
      this.load.spritesheet(key, path, { frameWidth: 64, frameHeight: 64 });
      pending++;
    }
    const trainers = state.kind === 'trainer' ? [state.sides.opponent.trainer, state.sides.opponent.trainerB] : [];
    for (const trainer of trainers) {
      if (trainer?.sprite && !this.textures.exists(this.trainerKey(trainer.sprite))) {
        this.load.image(this.trainerKey(trainer.sprite), trainer.sprite);
        pending++;
      }
    }
    if (pending === 0) return;
    await new Promise<void>((resolve) => {
      this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      this.load.start();
    });
  }

  /** El que va a sacar el rival, tal y como se le verá. */
  private announced: PokemonData | null = null;

  /** Un fantasma sin identificar (1) o que está a punto de descubrirse (2): su dibujo es el del fantasma. */
  private ghost = 0;

  /** La clave de su dibujo, de frente o de espaldas. */
  private spriteKey(p: PokemonData, side: SideId): string {
    return `pkmn:${this.looksLike(p)}:${side === 'opponent' ? 'front' : 'back'}${p.shiny ? ':shiny' : ''}`;
  }

  /** Cambio de forma en combate (Predicción…): carga la hoja de la forma nueva y la pone. */
  private async changeForm(ref: BattlerRef, mon: PokemonData, silent = false, anim?: FormChangeAnim, teraType?: string): Promise<void> {
    if (teraType) this.teraTypes.set(`${ref.side}:${mon.uid}`, teraType);
    // Transformación (silent): cambia de aspecto pero conserva su nombre.
    const previous = this.onField.get(keyOf(ref));
    // Al deshacerse una Ilusión se le ve también su nombre de verdad (updatenick).
    this.onField.set(keyOf(ref), silent && previous && anim !== 'illusion_off' ? { ...mon, nickname: this.nameOfMon(previous) } : mon);
    const key = this.spriteKey(mon, ref.side);
    const path = this.spritePath(mon, ref.side);
    if (path && !this.textures.exists(key)) {
      this.load.spritesheet(key, path, { frameWidth: 64, frameHeight: 64 });
      await new Promise<void>((resolve) => {
        this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.load.start();
      });
    }
    if (anim === 'dynamax') this.dynamaxed.add(`${ref.side}:${mon.uid}`);
    else this.dynamaxed.delete(`${ref.side}:${mon.uid}`);
    if (anim) await this.formChangeAnim(ref, mon, anim);
    // B_ANIM_FORM_CHANGE (Predicción, Cambio Táctico…).
    else if (!silent && getOptions().battleScene) await this.playAnim({ kind: 'general', id: 'form_change' }, ref, ref, { form: { ref, mon } });
    // Detrás de un sustituto sigue viéndose el muñeco.
    const sprite = this.sprites.get(keyOf(ref));
    if (this.textures.exists(key) && !sprite?.texture.key.startsWith('battle:substitute')) sprite?.setTexture(key, 0);
    this.showHud(ref, this.onField.get(keyOf(ref)) ?? mon);
    // gText_PkmnTransformed (Transformación trae su propio texto).
    if (!silent) await this.say(tr('battle.transformed', { Pokemon: this.who(ref) }));
  }

  /** B_ANIM_MEGA_EVOLUTION, _PRIMAL_REVERSION, _ULTRA_BURST, el crecimiento Dinamax y la Teracristalización. */
  private async formChangeAnim(ref: BattlerRef, mon: PokemonData, anim: FormChangeAnim): Promise<void> {
    if (!getOptions().battleScene) return;
    const item = anim === 'primal' ? (this.indicatorOf(ref, mon) === 'omega' ? 'red_orb' : 'blue_orb') : null;
    for (const id of FORM_ANIMS[anim]) await this.playAnim({ kind: 'general', id, item }, ref, ref, { form: { ref, mon } });
  }

  /** Una animación que no es de un movimiento (subir características, restos, clima…). */
  private async generalAnim(event: { readonly at: BattlerRef; readonly anim: BattleAnim; readonly from?: BattlerRef; readonly move?: string; readonly item?: string }): Promise<void> {
    if (!getOptions().battleScene) return;
    const { at, from } = event;
    for (const [kind, id] of GENERAL_ANIMS[event.anim]) {
      // Lo que cada una mira de fuera: Drenadoras, quién se cura y a costa de quién; Atadura, el movimiento.
      const arg = event.anim === 'leech_seed' && from ? idOf(from) | (idOf(at) << 8) : event.move ? (await animMachine(this))?.moveNumber(event.move) ?? 0 : SAFARI_REACTIONS[event.anim] ?? 0;
      await this.playAnim({ kind, id, arg, item: event.item ?? null, ...(from ? { effect: idOf(from) } : {}) }, at, at);
    }
  }

  /**
   * El profesor habla (PrintOakTextWithMainBgDarkened): se oscurece todo menos, si lo dice la frase, el recuadro de uno, y sale en
   * su propio cuadro.
   */
  private async coach(lines: readonly { readonly key: string; readonly light?: BattlerRef }[]): Promise<void> {
    const shade = this.add.rectangle(0, 0, 240, 160, 0).setOrigin(0).setDepth(DEPTH.ui - 1).setAlpha(0);
    await this.tween({ targets: shade, alpha: 0.5, duration: 45 * (1000 / 60) });
    this.windows?.voiceover(true);
    // Lo que se explica siempre espera a que se lea.
    const { handsFree } = this.text;
    this.text.handsFree = false;
    for (const line of lines) {
      const hud = line.light ? this.hud(line.light) : null;
      hud?.raise(true);
      await this.text.say(tr(line.key, { B_PLAYER_NAME: String(this.state?.field?.['playerName'] ?? ''), B_OPPONENT_MON1_NAME: this.nameOf({ side: 'opponent', slot: 0 }) }).split('\n\n'), 'press');
      hud?.raise(false);
    }
    this.text.handsFree = handsFree;
    this.windows?.voiceover(false);
    await this.tween({ targets: shade, alpha: 0, duration: 45 * (1000 / 60) });
    shade.destroy();
  }

  /** B_ANIM_SILPH_SCOPED: el fantasma se deshace en mosaico y queda el Pokémon que era, con su nombre. */
  private async unveilGhost(ref: BattlerRef, mon: PokemonData): Promise<void> {
    if (getOptions().battleScene) await this.playAnim({ kind: 'general', id: 'silph_scoped' }, ref, ref, { form: { ref, mon } });
    this.ghost = 0;
    this.onField.set(keyOf(ref), mon);
    const key = this.spriteKey(mon, ref.side);
    const sprite = this.sprites.get(keyOf(ref));
    if (sprite && this.textures.exists(key)) {
      const spot = this.spotOf(ref, mon);
      sprite.setTexture(key, 0).setPosition(spot.x, spot.y).setVisible(true);
    }
    void this.showHud(ref, mon);
  }

  /** La especie que le da órdenes a uno (Comandar), o undefined. */
  private commanderOf(ref: BattlerRef): string | undefined {
    const id = this.state?.sides[ref.side].active[ref.slot]?.vol?.['commander'];
    return typeof id === 'string' ? id : undefined;
  }

  /** Ejecuta una animación del original con los Pokémon que hay en el campo (battle/anims). */
  private async playAnim(launch: Omit<AnimLaunch, 'attacker' | 'target'>, user: BattlerRef, target: BattlerRef, extra: { readonly form?: { readonly ref: BattlerRef; readonly mon: PokemonData } } = {}): Promise<PlayResult | null> {
    this.settle();
    const terrain = /^battle:env_terrain_(?:new_)?(\w+)$/.exec(this.bg?.texture.key ?? '')?.[1];
    const battlers = [...this.sprites].flatMap(([key, sprite]) => {
      const mon = this.onField.get(key);
      const [side, slot] = key.split(':');
      const b = mon && sprite.active ? this.animBattler({ side: side as SideId, slot: Number(slot) }, mon, sprite) : null;
      // El que cambia de forma: su aspecto de antes es otra «especie» que el de después.
      return b ? [extra.form && b.id === idOf(extra.form.ref) ? { ...b, species: `${b.species}#before` } : b] : [];
    });
    if (launch.kind === 'move' && MOVES_WITH_COPIES.has(launch.id)) await this.loadOtherSides(battlers);
    const form = extra.form ? this.animBattler(extra.form.ref, extra.form.mon, null) : null;
    // B_HIDE_HEALTHBOX_IN_ANIMS: los recuadros de PS se quitan mientras dura (con los movimientos, menos Transformación).
    const conceal = launch.kind === 'move' ? launch.id !== 'transform' : launch.kind === 'general' && HIDES_HEALTHBOXES.has(launch.id);
    if (conceal) for (const hud of this.huds.values()) hud.conceal(true);
    // La pantalla de la animación tapa al jugador de espaldas (Zona Safari, fantasma): mientras dura, por encima.
    const backs = this.playerBacks.map((b) => b.sprite);
    for (const b of backs) b.setDepth(6);
    const result = await playAnimation(this, {
      setup: {
        environment: this.environment, terrain, double: this.state?.format === 'double', battlers, seed: Math.floor(Math.random() * 0x7fffffff), hour: new Date().getHours(),
        ...(form ? { forms: [form] } : {}),
        commander: launch.kind === 'move' ? this.commanderOf(user) : undefined,
      },
      launch: { ...launch, attacker: idOf(user), target: idOf(target) },
      audio: this.audio(), depth: 5, hide: [],
    });
    for (const b of backs) if (b.active) b.setDepth(2);
    if (conceal) for (const hud of this.huds.values()) hud.conceal(false);
    if (!result) return null;
    for (const ref of [user, target]) this.sprites.get(keyOf(ref))?.setVisible(result.battler(idOf(ref)).visible);
    return result;
  }

  /** Un combatiente para la máquina de animaciones: su dibujo tal como se ve y dónde está. */
  private animBattler(ref: BattlerRef, mon: PokemonData, sprite: Phaser.GameObjects.Sprite | null): AnimBattler | null {
    const picture = pictureOf(this, sprite?.texture.key ?? this.spriteKey(mon, ref.side), sprite?.frame.name ?? 0);
    if (!picture) return null;
    const pic = this.catalog?.species.get(this.looksLike(mon) as never)?.battlePic;
    const spot = this.spotOf(ref, mon);
    const player = ref.side === 'player';
    const other = this.spriteKey(mon, player ? 'opponent' : 'player');
    return {
      id: idOf(ref), species: this.looksLike(mon), picture, other: this.textures.exists(other) ? pictureOf(this, other) ?? undefined : undefined,
      size: (player ? pic?.backSize : pic?.frontSize) ?? [64, 64], offsetY: (player ? pic?.backY : pic?.frontY) ?? 0, elevation: player ? 0 : pic?.elevation ?? 0,
      personality: 0, hp: mon.currentHp, maxHp: mon.stats.hp, visible: sprite?.visible ?? true, substitute: sprite?.texture.key.startsWith('battle:substitute') ?? false,
      dx: sprite ? Math.round(sprite.x - spot.x) : 0, dy: sprite ? Math.round(sprite.y - spot.y) : 0,
    };
  }

  /** Imitación, Transformación… enseñan al Pokémon por el otro lado: su dibujo. */
  private async loadOtherSides(battlers: AnimBattler[]): Promise<void> {
    const wanted: [string, string][] = [];
    for (const [key, mon] of this.onField) {
      const side: SideId = key.startsWith('player') ? 'opponent' : 'player';
      const path = this.spritePath(mon, side);
      if (path && !this.textures.exists(this.spriteKey(mon, side))) wanted.push([this.spriteKey(mon, side), path]);
    }
    if (wanted.length > 0) await this.loadImages(wanted, 64);
    for (let i = 0; i < battlers.length; i++) {
      const b = battlers[i] as AnimBattler;
      const ref: BattlerRef = { side: b.id % 2 === 0 ? 'player' : 'opponent', slot: b.id >> 1 };
      const mon = this.onField.get(keyOf(ref));
      const other = mon ? pictureOf(this, this.spriteKey(mon, ref.side === 'player' ? 'opponent' : 'player')) : null;
      if (other) battlers[i] = { ...b, other };
    }
  }

  /**
   * B_ENEMY_MON_SHADOW_STYLE: la sombra de los rivales (SpriteCB_EnemyShadow), en su sitio según la especie; no la tienen
   * los que no se ven, los que están tras un sustituto ni las especies que flotan muy alto.
   */
  private updateShadows(): void {
    for (const slot of [0, 1]) {
      const key = keyOf({ side: 'opponent', slot });
      const sprite = this.sprites.get(key);
      const mon = this.onField.get(key);
      const pic = mon ? this.catalog?.species.get(this.looksLike(mon) as never)?.battlePic : undefined;
      const classic = feature(this.catalog, 'graphics.gbaSprites');
      // B_ENEMY_MON_SHADOW_STYLE: hasta la 3.ª solo tenían sombra los que flotan.
      const floats = gen(this.catalog, 'enemyMonShadowStyle') >= 4 || !!pic?.elevation;
      const shadow = !floats ? null : classic ? (pic?.elevation ? ([0, 0, 0] as const) : null) : pic?.shadow;
      const old = this.shadows.get(slot);
      if (!sprite?.active || !sprite.visible || !shadow || this.ghost || sprite.texture.key.startsWith('battle:substitute') || sprite.scaleX !== 1 || sprite.alpha < 1) {
        old?.setVisible(false);
        continue;
      }
      const [x, y, size] = shadow;
      const image = old?.active ? old : this.add.image(0, 0, classic ? FLOATING_SHADOW_KEY : SHADOWS_KEY).setDepth(0.5);
      this.shadows.set(slot, image);
      if (classic) {
        image.setPosition(sprite.x, this.baseSpot({ side: 'opponent', slot }).y + 29).setVisible(true);
        continue;
      }
      const home = this.spotOf({ side: 'opponent', slot }, mon as PokemonData);
      image.setFrame(size).setPosition(sprite.x + x, home.y + y + 16).setVisible(true);
    }
  }

  /** ApplyBattlerVisualsForTeraAnim: la capa del teratipo sigue al sprite de cada teracristalizado. */
  private updateTeraOverlays(): void {
    const colors = (this.cache.json.get(BATTLE_UI_KEY) as BattleInterfaceData | undefined)?.teraColors ?? {};
    for (const [key, overlay] of this.teraOverlays) {
      const mon = this.onField.get(key);
      if (!this.sprites.get(key)?.active || !mon || !this.teraTypes.has(`${key.split(':')[0]}:${mon.uid}`)) {
        overlay.destroy();
        this.teraOverlays.delete(key);
      }
    }
    for (const [key, sprite] of this.sprites) {
      const mon = this.onField.get(key);
      const type = mon ? this.teraTypes.get(`${key.split(':')[0]}:${mon.uid}`) : undefined;
      if (!type || !sprite.active) continue;
      let overlay = this.teraOverlays.get(key);
      if (!overlay) this.teraOverlays.set(key, (overlay = this.add.sprite(0, 0, sprite.texture.key, 0)));
      overlay.setTexture(sprite.texture.key, sprite.frame.name).setPosition(sprite.x, sprite.y).setScale(sprite.scaleX, sprite.scaleY)
        .setDepth(sprite.depth + 0.1).setVisible(sprite.visible && !sprite.texture.key.startsWith('battle:substitute')).setAlpha(sprite.alpha * 0.5).setTintFill(colors[type] ?? 0xffffff);
    }
  }

  /** GetIndicatorSpriteSrc: el símbolo que acompaña al nivel según la forma. */
  private indicatorOf(ref: BattlerRef, mon: PokemonData): string | null {
    const id = `${ref.side}:${mon.uid}`;
    if (this.dynamaxed.has(id)) return 'dynamax';
    if (this.teraTypes.has(id)) return `tera_${this.teraTypes.get(id)}`;
    const species = this.catalog?.species.get(mon.speciesId);
    if (species?.formKind === 'primal') return species.types.includes('ground') ? 'omega' : 'alpha';
    return species?.formKind === 'mega' ? 'mega' : null;
  }

  /**
   * Recuadro de habilidad (CreateAbilityPopUp de battle_interface.c): entra deslizándose desde el borde (4 px por
   * fotograma), se queda ABILITY_POP_UP_WAIT_FRAMES y se va; "<Pokémon>'s" arriba y la habilidad abajo.
   */
  private async showAbilityPopUp(ref: BattlerRef, pokemon: string, ability: string): Promise<void> {
    if (!this.textures.exists('battle:ability_pop_up')) return;
    const double = this.state?.format === 'double';
    // sAbilityPopUpCoordsSingles / Doubles: centro del primer sprite de 64×32.
    const coords = double
      ? (ref.side === 'player' ? (ref.slot === 0 ? [24, 80] : [24, 97]) : ref.slot === 0 ? [178, 19] : [178, 36])
      : ref.side === 'player' ? [24, 97] : [178, 57];
    const x = coords[0]! - 32;
    const y = coords[1]! - 16;
    const slide = ref.side === 'player' ? -128 : 128;
    const data = this.cache.json.get(BATTLE_UI_KEY) as BattleInterfaceData | undefined;
    const tx = ref.side === 'player' ? 16 : 8;
    const owner = pokemon.endsWith('s') || pokemon.endsWith('S') ? `${pokemon}'` : `${pokemon}'s`;
    const box = this.add.container(x + slide, y).setDepth(DEPTH.ui - 5);
    box.add(this.add.image(0, 0, 'battle:ability_pop_up').setOrigin(0));
    box.add(new GbaText(this, tx, 0, owner, { font: 'small', colors: data?.abilityPopUp?.name ?? TEXT_COLORS.white }));
    box.add(new GbaText(this, tx, 12, ability, { font: 'small', colors: data?.abilityPopUp?.ability ?? TEXT_COLORS.dark }));
    this.audio()?.playSound('se_ball_tray_enter');
    await this.tween({ targets: box, x, duration: (128 / 4) * (1000 / 60) });
    await this.wait(48 * (1000 / 60));
    // Se va mientras siguen los textos de su efecto.
    void this.tween({ targets: box, x: x + slide, duration: (128 / 4) * (1000 / 60) }).then(() => box.destroy());
  }

  /** Cambio Banda: los dos Pokémon del lado (y sus recuadros) se cambian de sitio. */
  private async swapAllies(side: SideId): Promise<void> {
    this.settle();
    const a = keyOf({ side, slot: 0 });
    const b = keyOf({ side, slot: 1 });
    const sa = this.sprites.get(a);
    const sb = this.sprites.get(b);
    const ma = this.onField.get(a);
    const mb = this.onField.get(b);
    if (sa && sb) {
      const pa = { x: sa.x, y: sa.y };
      await Promise.all([
        this.tween({ targets: sa, x: sb.x, y: sb.y, duration: 250 }),
        this.tween({ targets: sb, x: pa.x, y: pa.y, duration: 250 }),
      ]);
      const da = sa.depth;
      sa.setDepth(sb.depth);
      sb.setDepth(da);
    }
    if (sa) this.sprites.set(b, sa); else this.sprites.delete(b);
    if (sb) this.sprites.set(a, sb); else this.sprites.delete(a);
    if (ma) this.onField.set(b, ma); else this.onField.delete(b);
    if (mb) this.onField.set(a, mb); else this.onField.delete(a);
    if (mb) this.showHud({ side, slot: 0 }, mb);
    if (ma) this.showHud({ side, slot: 1 }, ma);
  }

  /**
   * Salida al campo. Al empezar un doble, los dos de un lado salen juntos con un solo mensaje
   * (sText_GoTwoPkmn / sText_Trainer1SentOutTwoPkmn).
   */
  private async sendOut(ref: BattlerRef, mon: PokemonData): Promise<void> {
    const key = keyOf(ref);
    if (this.alreadySentOut.delete(key)) return;
    const state = this.state;
    const partnerRef: BattlerRef = { side: ref.side, slot: 1 };
    const partner = state?.format === 'double' && ref.slot === 0 && !this.onField.has(keyOf(partnerRef)) && !this.onField.has(key)
      ? this.shownAt(state, partnerRef)
      : null;
    const pair: [BattlerRef, PokemonData][] = [[ref, mon], ...(partner ? [[partnerRef, partner] as [BattlerRef, PokemonData]] : [])];
    if (partner) this.alreadySentOut.add(keyOf(partnerRef));

    // Los salvajes han entrado ya con el fondo (`revealWild`).
    if (this.wildReveal && ref.side === 'opponent') {
      const shown = this.wildReveal;
      this.wildReveal = null;
      return shown;
    }
    if (ref.side === 'player') {
      // Con compañero (BATTLE_TYPE_INGAME_PARTNER): "X sacó a Z. ¡Adelante, N!" (sText_InGamePartnerSentOutZGoN).
      const ally = state?.sides.player.trainerB;
      const text = partner && ally
        ? tr('battle_message.sText_InGamePartnerSentOutZGoN', { B_PARTNER_NAME_WITH_CLASS: [ally.trainerClass, ally.name].filter(Boolean).join(' '), B_PLAYER_MON1_NAME: this.nameOfMon(mon), B_PLAYER_MON2_NAME: this.nameOfMon(partner) })
        : partner
          ? tr('battle.go_two_pokemon', { pokemon1: this.nameOfMon(mon), pokemon2: this.nameOfMon(partner) })
          : tr('battle.go_pokemon', { pokemon: this.nameOfMon(mon) });
      await this.say(text);
      this.hidePartyBalls('player');
      await this.playerThrows();
      void this.sendOutCries(pair);
      await Promise.all(pair.map(([r, m]) => this.appear(r, m)));
    } else {
      // Primer Pokémon de un entrenador: "¡X sacó a Y!" y el entrenador sale de escena.
      const trainer = state?.kind === 'trainer' ? state.sides.opponent.trainer : null;
      const sprites = pair.map(([r, m]) => this.placeSprite(r, m));
      if (trainer && this.trainerSprites.length > 0) {
        for (const s of sprites) s.setVisible(false);
        const names = { ...this.trainerFullParams(), pokemon: this.nameOfMon(mon), pokemon1: this.nameOfMon(mon), pokemon2: partner ? this.nameOfMon(partner) : '' };
        // Dos entrenadores: cada uno saca el suyo (sText_TwoTrainersSentPkmn); uno: "X sacó a A y B".
        await this.say(battleMessage(partner ? (state?.sides.opponent.trainerB ? 'two_trainers_sent_out' : 'trainer_sent_out_two') : 'trainer_sent_out', names, 'trainer'));
        this.hidePartyBalls('opponent');
        // El entrenador se va en 35 fotogramas mientras se abre la bola.
        const leaving = this.trainerSprites;
        this.trainerSprites = [];
        for (const image of leaving) void this.tween({ targets: image, x: 280, duration: (35 * 1000) / 60 }).then(() => image.destroy());
      }
      void this.sendOutCries(pair);
      await Promise.all(pair.map(async ([r, m], i) => {
        const sprite = sprites[i]!;
        const spot = this.spotOf(r, m);
        // Los de un entrenador salen de su bola; los salvajes, del lado.
        if (state?.kind === 'trainer') return this.sendOutFromBall(r, m, sprite);
        sprite.setX(spot.x + 120);
        await this.tween({ targets: sprite, x: spot.x, duration: 450, ease: 'Quad.easeOut' });
        void this.animate(r);
      }));
    }
    await Promise.all(pair.map(async ([r, m]) => {
      await Promise.all([this.showHud(r, m, r.side === 'player' && r.slot === 1 ? 20 : 0), this.shine(r, m)]);
    }));
  }

  /** Las animaciones de los Pokémon en marcha (`animate`). */
  private readonly monAnims = new Map<string, () => void>();

  /**
   * BattleAnimateFrontSprite / BattleAnimateBackSprite: el Pokémon hace la animación de su especie (de espaldas, la que
   * toca a su naturaleza). No se espera a que acabe.
   */
  private animate(ref: BattlerRef): Promise<void> {
    const key = keyOf(ref);
    const sprite = this.sprites.get(key);
    const mon = this.onField.get(key);
    const data = this.cache.json.get(MON_ANIMATIONS_KEY) as MonAnimationData | undefined;
    const own = mon ? data?.species[this.looksLike(mon)] : undefined;
    if (!sprite || !mon || !data || !own || (this.ghost && ref.side === 'opponent')) return Promise.resolve();
    this.monAnims.get(key)?.();
    const run = ref.side === 'opponent'
      ? animateMon(this, sprite, { id: own.front ?? null, delay: own.delay ?? 0, frames: own.frames ?? [] })
      : animateMon(this, sprite, { id: data.backSets[own.back ?? '']?.[data.natures[mon.nature] ?? 0] ?? null });
    this.monAnims.set(key, run.stop);
    return run.done.then(() => {
      if (this.monAnims.get(key) === run.stop) this.monAnims.delete(key);
    });
  }

  /** Para las que queden: otra animación va a mover los sprites. */
  private settle(): void {
    for (const stop of [...this.monAnims.values()]) stop();
    this.monAnims.clear();
  }

  /** Pone el sprite del Pokémon en su sitio (sin animar). */
  private placeSprite(ref: BattlerRef, mon: PokemonData): Phaser.GameObjects.Sprite {
    const key = keyOf(ref);
    this.onField.set(key, mon);
    this.sprites.get(key)?.destroy();
    const hidden = this.ghost > 0 && ref.side === 'opponent';
    const spot = hidden ? this.baseSpot(ref) : this.spotOf(ref, mon);
    const texture = hidden ? 'battle:ghost' : this.spriteKey(mon, ref.side);
    // Los de detrás (huecos derechos del jugador, izquierdo del rival) quedan por debajo.
    const sprite = this.add.sprite(spot.x, spot.y, this.textures.exists(texture) ? texture : '__MISSING', 0).setDepth(ref.side === 'player' ? 2 + ref.slot : 1 - ref.slot);
    this.sprites.set(key, sprite);
    return sprite;
  }

  /** El Pokémon del jugador sale de la Poké Ball. */
  private async appear(ref: BattlerRef, mon: PokemonData): Promise<void> {
    const sprite = this.placeSprite(ref, mon).setVisible(false);
    await this.sendOutFromBall(ref, mon, sprite);
  }

  /** SpriteCB_MonSendOut_1: la bola vuela hasta su sitio y suelta al Pokémon. */
  private async sendOutFromBall(ref: BattlerRef, mon: PokemonData, sprite: Phaser.GameObjects.Sprite): Promise<void> {
    sprite.setVisible(false);
    const plain = await this.ballFx(String(mon.caughtBall ?? 'poke_ball'));
    // Con una cápsula, al abrirse salen sus sellos.
    const seals = mon.capsule?.seals ?? [];
    const effects = seals.length > 0 ? await loadSealEffects(this, seals) : null;
    const host: BallFxHost = effects ? { ...plain, burst: (x, y) => void playSeals(this, effects, seals, x, y, DEPTH.ui - 1) } : plain;
    const base = this.baseSpot(ref);
    const from = ref.side === 'player' ? { x: 24, y: 68 } : { x: base.x + 24, y: base.y - 16 };
    // B_ENEMY_THROW_BALLS: hasta la 5.ª, la bola del rival ya está en el suelo. Y hasta la 4.ª no suenan al lanzarse.
    const foe = ref.side === 'opponent';
    const thrown = !foe || gen(this.catalog, 'enemyThrowBalls') >= 6;
    const loud = gen(this.catalog, foe ? 'enemyThrowBallsSound' : 'playerThrowBallsSound') >= 5;
    const spot = { x: base.x, y: base.y + 24 };
    const ball = await throwToSendOut(host, thrown ? from : spot, spot, DEPTH.ui - 1, { still: !thrown, silent: !loud });
    if (!sprite.active) {
      ball.destroy();
      return;
    }
    await releaseMon(host, ball, sprite, ball.x, ball.y);
    void this.animate(ref);
  }

  /** BATTLER_COORD_X / Y de un hueco, sin los desplazamientos de la especie. */
  private baseSpot(ref: BattlerRef): { readonly x: number; readonly y: number } {
    return (this.state?.format === 'double' ? DOUBLES_SPOT : SINGLES_SPOT)[keyOf(ref)] ?? TRAINER_SPOT;
  }

  /** Lo que necesitan los efectos de esa bola. */
  private async ballFx(ballId: string): Promise<BallFxHost> {
    const ui = this.cache.json.get(BATTLE_UI_KEY) as { ballParticles?: Readonly<Record<string, BallParticleStyle>> } | undefined;
    return { scene: this, ballId, ballTexture: (await this.ballSprite(ballId)) ?? BALL_TEXTURE, styles: ui?.ballParticles ?? {}, sound: (id) => this.audio()?.playSound(id) };
  }

  /** El recuadro; con `slide`, entra deslizándose tras esos fotogramas. */
  private showHud(ref: BattlerRef, mon: PokemonData, slide?: number): Promise<void> {
    const hud = this.hud(ref);
    hud?.set({
      name: this.ghost && ref.side === 'opponent' ? String(this.state?.field?.['ghostName'] ?? '') : this.nameOfMon(mon),
      gender: this.ghost && ref.side === 'opponent' ? 'genderless' : mon.gender,
      level: mon.level,
      hp: mon.currentHp,
      maxHp: mon.stats.hp,
      status: mon.status.kind,
      ...(ref.side === 'player' ? { expRatio: this.expRatio(mon) } : {}),
      indicator: this.indicatorOf(ref, mon),
      // Sin contar los fantasmas ni el combate de aprender a capturar (que no se puede ganar capturando: no lleva `capture`).
      caught: ref.side === 'opponent' && this.state?.kind === 'wild' && !this.ghost && !!this.state.capture && this.known('caught', mon),
    });
    hud?.showHpNumbers(this.hpNumbers);
    this.lowHealth(ref);
    return (slide === undefined ? null : hud?.slideIn(slide)) ?? Promise.resolve();
  }

  /** Los Pokémon del jugador con la barra en rojo. */
  private readonly lowHealthOf = new Set<string>();

  /** HandleLowHpMusicChange: mientras haya uno de los del jugador con la barra en rojo, suena el aviso en bucle. */
  private lowHealth(ref: BattlerRef, mon: PokemonData | null | undefined = this.onField.get(keyOf(ref))): void {
    if (ref.side !== 'player') return;
    const before = this.lowHealthOf.size;
    if (mon && mon.currentHp > 0 && hpBarLevel(mon) === 'red') this.lowHealthOf.add(keyOf(ref));
    else this.lowHealthOf.delete(keyOf(ref));
    if (before === 0 && this.lowHealthOf.size > 0) this.audio()?.playSound('se_low_health');
    else if (before > 0 && this.lowHealthOf.size === 0) this.audio()?.stopSound?.('se_low_health');
  }

  /**
   * Task_PlayCryWhenReleasedFromBall: cada uno grita desde su lado, más flojo si tiene pocos PS o un estado. Si salen dos
   * a la vez, el primero grita corto y el segundo, entero, al acabar.
   */
  private async sendOutCries(pair: readonly (readonly [BattlerRef, PokemonData])[]): Promise<void> {
    for (const [i, [ref, mon]] of pair.entries()) {
      const weak = mon.status.kind !== 'none' || ['yellow', 'red'].includes(hpBarLevel(mon));
      const mode = pair.length > 1 && i === 0 ? (weak ? 'weak_doubles' : 'doubles') : weak ? 'weak' : 'normal';
      await this.audio()?.playCry(mon.speciesId, { pan: ref.side === 'player' ? -25 : 25, mode });
    }
  }

  /** Retira a un combatiente a su bola. */
  private async recall(ref: BattlerRef): Promise<void> {
    this.settle();
    const key = keyOf(ref);
    const sprite = this.sprites.get(key);
    const mon = this.onField.get(key);
    this.onField.delete(key);
    if (!sprite) return;
    const base = this.baseSpot(ref);
    await recallMon(await this.ballFx(String(mon?.caughtBall ?? 'poke_ball')), sprite, base.x, base.y);
    sprite.destroy();
    this.sprites.delete(key);
    this.hud(ref)?.hide();
  }

  /**
   * gBattleAnimGeneral_PokeblockThrow: SE_M_JUMP_KICK a las 22 imágenes; el Pokécubo (ANIM_TAG_POKEBLOCK) sale del
   * jugador (-18, +12) y cae en arco (amplitud -32, 30 imágenes) a los pies del salvaje (0, +32); a las 50 imágenes,
   * SE_M_TAIL_WHIP dos veces (cada 19) mientras el salvaje da dos saltitos (AnimTask_SwayMon 1, 8, 1536, 2).
   */
  private async throwPokeblock(rock = false): Promise<void> {
    // gBattleAnimGeneral_SafariRockThrow: el mismo vuelo con una roca, y al llegar, el golpe.
    const key = rock ? 'battle:safari_rock' : 'battle_anims:pokeblock';
    if (!this.textures.exists(key)) await this.loadImages([[key, rock ? 'battle/safari_rock.png' : 'battle_anims/pokeblock.png']]);
    const frame = 1000 / 60;
    await this.wait(22 * frame);
    this.audio()?.playSound('se_m_jump_kick');
    const from = SINGLES_SPOT['player:0'] ?? { x: 72, y: 80 };
    const to = SINGLES_SPOT['opponent:0'] ?? TRAINER_SPOT;
    const start = { x: from.x - 18, y: from.y + 12 };
    const end = { x: to.x, y: to.y + 32 };
    if (this.textures.exists(key)) {
      const block = this.add.sprite(start.x, start.y, key, 0).setDepth(5);
      await new Promise<void>((resolve) => {
        let f = 0;
        const timer = this.time.addEvent({
          delay: frame,
          loop: true,
          callback: () => {
            f++;
            const t = Math.min(1, f / 30);
            // TranslateAnimHorizontalArc: recta de un punto a otro más el arco (seno) en vertical.
            block.setPosition(start.x + (end.x - start.x) * t, start.y + (end.y - start.y) * t + Math.sin(Math.PI * t) * -32);
            if (t >= 1) {
              timer.remove();
              block.destroy();
              resolve();
            }
          },
        });
      });
    }
    if (rock) {
      if (getOptions().battleScene) await this.playAnim({ kind: 'general', id: 'mon_hit' }, { side: 'player', slot: 0 }, OPPONENT);
      return;
    }
    await this.wait(20 * frame);
    const target = this.sprites.get(keyOf(OPPONENT));
    const baseY = target?.y ?? 0;
    const sway = target
      ? new Promise<void>((resolve) => {
          let index = 0;
          const timer = this.time.addEvent({
            delay: frame,
            loop: true,
            callback: () => {
              index += 1536;
              const wave = (index >> 8) & 0xff;
              target.setY(baseY - Math.abs(Math.round(Math.sin((wave / 256) * Math.PI * 2) * 8)));
              if (index >> 8 >= 256) {
                timer.remove();
                target.setY(baseY);
                resolve();
              }
            },
          });
        })
      : Promise.resolve();
    this.audio()?.playSound('se_m_tail_whip');
    await this.wait(19 * frame);
    this.audio()?.playSound('se_m_tail_whip');
    await sway;
  }

  /** La animación de un golpe: la del original, con su turno, su daño y su potencia. */
  private async animateMove(e: Extract<DomainEvent, { type: 'battle.move_animation' }>): Promise<void> {
    const move = this.catalog?.moves.get(e.moveId);
    // B_SECRET_POWER_ANIMATION: la del motor compilado es la de la 9.ª; con otra, se ve la del movimiento que tocaba en ese sitio.
    const old = this.catalog && move?.effect.kind === 'secret_power' && gen(this.catalog, 'secretPowerAnimation') < LATEST_GENERATION && Number(this.state?.field?.['terrainTurns'] ?? 0) === 0;
    const shown = old && this.catalog ? environmentValue(this.catalog, String(this.state?.field?.['environment'] ?? ''), 'secretPowerAnimation', 'secretPowerAnimation') : null;
    await this.playAnim({
      kind: 'move', id: shown ?? String(e.moveId), turn: e.turn, damage: e.damage, power: e.power, friendship: e.friendship, type: e.moveType, category: e.category,
      moveTarget: MOVE_TARGETS[move?.target ?? ''] ?? 'selected', weather: WEATHER_FLAG[e.weather] ?? null, item: this.onField.get(keyOf(e.user))?.heldItemId ?? null,
    }, e.user, e.target);
  }

  /** Parpadea al recibir un golpe. */
  private async blink(ref: BattlerRef): Promise<void> {
    this.settle();
    const sprite = this.sprites.get(keyOf(ref));
    if (!sprite) return;
    for (let i = 0; i < 3; i++) {
      sprite.setVisible(false);
      await this.wait(60);
      sprite.setVisible(true);
      await this.wait(60);
    }
  }

  /** Se debilita: grita, cae y se va su recuadro. */
  private async faint(ref: BattlerRef): Promise<void> {
    this.settle();
    const key = keyOf(ref);
    const sprite = this.sprites.get(key);
    if (sprite) {
      await this.tween({ targets: sprite, y: sprite.y + 48, alpha: 0, duration: 400, ease: 'Quad.easeIn' });
      sprite.destroy();
      this.sprites.delete(key);
    }
    this.onField.delete(key);
    this.hud(ref)?.hide();
    // B_ANIMATE_MON_AFTER_KO: los del otro lado hacen su animación y gritan.
    for (const [other, mon] of this.onField) {
      const at = refOf(other);
      if (at.side === ref.side || mon.currentHp <= 0) continue;
      void this.animate(at);
      void this.audio()?.playCry(mon.speciesId, { pan: panOf(at.side) > 0 ? 25 : -25 });
    }
  }

  /** Llena la barra de experiencia. `message`: si lo dice de todo el equipo o de nadie. */
  private async gainExp(uid: string, amount: number, before: number, after: number, message?: 'team' | 'none'): Promise<void> {
    const mon = this.playerMon(uid);
    if (message === 'team') for (const page of textPages('STRINGID_TEAMGAINEDEXP')) await this.say(page);
    if (!message) await this.say(tr('battle.gained_exp', { pokemon: mon ? this.nameOfMon(mon) : '', amount }));
    const key = this.fieldKeyOf('player', uid);
    if (!mon || !key) return;
    const species = this.catalog?.species.get(mon.speciesId);
    if (!species) return;
    const base = expForLevel(species.growthRate, mon.level);
    const next = expForLevel(species.growthRate, mon.level + 1);
    const ratio = (exp: number) => (next > base ? (exp - base) / (next - base) : 1);
    this.audio()?.playSound('se_exp');
    await this.huds.get(key)?.animateExp(Math.max(0, ratio(before)), ratio(after));
    this.audio()?.stopSound?.('se_exp');
  }

  /** El sprite de la bola lanzada (graphics/balls/<bola>.png: fotogramas de 16×16, el 0 cerrada y el 2 abierta). */
  private async ballSprite(ballId: string): Promise<string | null> {
    const file = ballId.replace(/_ball$/, '');
    const key = `battle:ball:${file}`;
    if (this.textures.exists(key)) return key;
    await new Promise<void>((resolve) => {
      this.load.spritesheet(key, `balls/${file}.png`, { frameWidth: 16, frameHeight: 16 });
      this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      this.load.start();
    });
    return this.textures.exists(key) ? key : null;
  }

  /** La bola del capturado, que se queda a la vista hasta que se desvanece. */
  private async throwBall(ballId: string, result: { readonly shakes: number; readonly success: boolean; readonly critical?: boolean; readonly blocked?: boolean }): Promise<void> {
    const state = this.state;
    if (!result.blocked && !this.safariHud) rememberThrownBall(ballId);
    // GetCatchingBattler: el primero en pie.
    const ref = this.onField.has(keyOf(OPPONENT)) ? OPPONENT : ({ side: 'opponent', slot: 1 } as const);
    const target = this.sprites.get(keyOf(ref)) ?? null;
    this.settle();
    // BattleScript_BallThrow / BattleScript_SafariBallThrow: STRINGID_PLAYERUSEDITEM ("You used X!"); en la Zona
    // Safari el recuadro descuenta la bola al lanzarla.
    await this.say(tr('STRINGID_PLAYERUSEDITEM', { B_LAST_ITEM: this.catalog?.items.get(ballId as never)?.name ?? ballId }));
    if (this.safariHud) this.safariHud.setBalls(Math.max(0, Number(state?.field?.['safariBalls'] ?? 1) - 1));
    const ball = await throwToCatch(await this.ballFx(ballId), {
      shakes: result.shakes, success: result.success, critical: result.critical ?? false, blocked: result.blocked ?? false,
      mon: result.blocked ? null : target, spot: this.baseSpot(ref), depth: DEPTH.ui - 1,
      ...(this.safariHud ? { from: { x: 55, y: 85 } } : {}),
    });
    // B_ANIMATE_MON_AFTER_FAILED_POKEBALL: si se escapa, se anima y grita (y, si es variocolor, brilla).
    const escaped = this.onField.get(keyOf(ref));
    if (!result.success && !result.blocked && escaped) {
      void this.animate(ref);
      void this.audio()?.playCry(escaped.speciesId, { pan: 25 });
      void this.shine(ref, escaped);
    }
    // SpriteCB_Ball_Capture_Step: 220 fotogramas después, la bola se desvanece (mientras, sigue el combate).
    if (ball) this.time.delayedCall((220 * 1000) / 60, () => void fadeCaughtBall(this, ball));
  }

  // ---- recién capturado (ficha de la Pokédex, nombre y caja)

  /** La ficha de la Pokédex del recién capturado. */
  async battleDexPage(speciesId: string, number: string, shiny: boolean): Promise<void> {
    await openMenu(this.game, { kind: 'caughtDexPage', speciesId, number, shiny });
    await this.showCaughtAlone();
  }

  /** Cmd_displaydexinfo: tras la ficha solo quedan el capturado, que se desliza al centro, y el fondo sin plataformas. */
  private async showCaughtAlone(): Promise<void> {
    const caught = this.sprites.get(keyOf({ side: 'opponent', slot: 0 }));
    const key = 'battle:env_slide_' + this.backdrop;
    if (!caught) return;
    await this.loadImages(this.textures.exists(key) ? [] : [[key, `battle/${key.slice('battle:'.length)}.png`]]);
    for (const o of this.children.list as unknown as { depth: number; setVisible?(v: boolean): unknown }[]) if (o.depth < DEPTH.ui) o.setVisible?.(false);
    this.add.image(-256, 0, this.textures.exists(key) ? key : '__DEFAULT').setOrigin(0).setDepth(-10);
    // SpriteCB_SlideCaughtMonToCenter: 2 píxeles por fotograma, y 1 en vertical; la ficha ya se ha comido la mitad.
    const mon = this.add.sprite(80, 72, caught.texture.key, 0).setDepth(2);
    this.tweens.add({ targets: mon, x: 120, duration: (20 * 1000) / 60 });
    this.tweens.add({ targets: mon, y: 80, duration: (8 * 1000) / 60 });
  }

  /** Pide el mote del recién capturado. */
  battleAskName(options: { readonly maxLength: number; readonly speciesId: string; readonly speciesName: string; readonly gender: 'male' | 'female' | 'genderless' }): Promise<string> {
    return openMenu(this.game, { kind: 'monName', ...options });
  }

  /** Pide a quién mandar a la caja para hacerle sitio. */
  battleChooseForBox(party: readonly PokemonData[], locked: readonly number[]): Promise<number> {
    return openMenu(this.game, { kind: 'battleParty', request: { party, activeUid: null, mustChoose: false, forBox: { locked } } });
  }

  // --------------------------------------------------------------- texto

  /** Escribe el texto letra a letra en el cuadro de mensaje; A/B o un toque lo completan y avanzan. */
  private say(raw: string): Promise<void> {
    return this.text.say(raw.split('\n\n'));
  }

  /** Páginas en el cuadro del combate (aprender un movimiento: BattleScript_AskToLearnMove). */
  async battleMessage(pages: readonly string[]): Promise<void> {
    await this.ready;
    await this.text.say(pages);
  }

  /** Pregunta con el cuadro SÍ/NO del combate: la última página se queda escrita mientras se elige. */
  async battleAsk(asked: readonly string[]): Promise<boolean> {
    await this.ready;
    return this.text.ask(asked);
  }

  // ------------------------------------------------------------ utilidades

  /** El sonido de elegir. */
  private selectSound(): void {
    this.audio()?.playSfx('select');
  }

  /** El recuadro de ese combatiente. */
  private hud(ref: BattlerRef): BattleHud | undefined {
    return this.huds.get(keyOf(ref));
  }

  /**
   * Centro del sprite (GetBattlerSpriteCoord): sBattlerCoords más backPicYOffset (jugador) o
   * frontPicYOffset menos la altura a la que flota (rival).
   */
  private spotOf(ref: BattlerRef, mon: PokemonData): { x: number; y: number } {
    const pic = this.catalog?.species.get(this.looksLike(mon) as never)?.battlePic;
    const base = (this.state?.format === 'double' ? DOUBLES_SPOT : SINGLES_SPOT)[keyOf(ref)] ?? TRAINER_SPOT;
    if (!pic) return base;
    return ref.side === 'player' ? { x: base.x, y: base.y + pic.backY } : { x: base.x, y: base.y + pic.frontY - pic.elevation };
  }

  /** Los sitios ocupados de los dos lados. */
  private activeRefs(state: BattleState): BattlerRef[] {
    return (['player', 'opponent'] as const).flatMap((side) => state.sides[side].active.map((b, slot) => (b ? [{ side, slot }] : [])).flat());
  }

  /** El Pokémon de ese sitio en ese estado. */
  private activeOf(state: BattleState, ref: BattlerRef): PokemonData | null {
    const uid = state.sides[ref.side].active[ref.slot]?.pokemonUid;
    return uid ? state.sides[ref.side].party.find((p) => p.uid === uid) ?? null : null;
  }

  /** El Pokémon de ese sitio tal y como se le ve: con su Ilusión, y si se ha transformado, con el nombre de siempre. */
  private shownAt(state: BattleState, ref: BattlerRef): PokemonData | null {
    const mon = shownPokemon(state, ref);
    const original = mon && !mon.nickname ? state.field?.[`original:${ref.side}:${mon.uid}`] : undefined;
    if (!mon || typeof original !== 'string') return mon;
    const { speciesId } = JSON.parse(original) as Pick<PokemonData, 'speciesId'>;
    return { ...mon, nickname: this.catalog?.species.get(speciesId)?.name ?? null };
  }

  /** Hueco del campo en el que está el Pokémon con ese uid. */
  private fieldKeyOf(side: SideId, uid: string): string | null {
    for (const [key, mon] of this.onField) if (key.startsWith(side) && mon.uid === uid) return key;
    return null;
  }

  /** Un Pokémon del jugador por su identificador. */
  private playerMon(uid: string): PokemonData | undefined {
    const key = this.fieldKeyOf('player', uid);
    return this.state?.sides.player.party.find((p) => p.uid === uid) ?? (key ? this.onField.get(key) : undefined);
  }

  /** Pone esos PS, sin animar. */
  private updateHp(ref: BattlerRef, hp: number): void {
    const key = keyOf(ref);
    const mon = this.onField.get(key);
    if (mon) this.onField.set(key, { ...mon, currentHp: hp });
  }

  /** El nombre de un Pokémon. */
  private nameOfMon(mon: PokemonData): string {
    return mon.nickname ?? this.catalog?.species.get(mon.speciesId)?.name ?? mon.speciesId;
  }

  /** El nombre de quien ocupa ese sitio. */
  private nameOf(ref: BattlerRef): string {
    const mon = this.onField.get(keyOf(ref));
    return mon ? this.nameOfMon(mon) : '';
  }

  /** "TORCHIC" / "The wild POOCHYENA" / "The opposing POOCHYENA" (a principio de frase). */
  private who(ref: BattlerRef): string {
    return prefixedName(this.nameOf(ref), ref.side, this.state?.kind === 'wild' ? 'wild' : 'trainer', false);
  }

  /** Lo llena que está su barra de experiencia, de 0 a 1. */
  private expRatio(mon: PokemonData): number {
    const species = this.catalog?.species.get(mon.speciesId);
    if (!species) return 0;
    const base = expForLevel(species.growthRate, mon.level);
    const next = expForLevel(species.growthRate, mon.level + 1);
    return next > base ? Math.max(0, Math.min(1, (mon.experience - base) / (next - base))) : 1;
  }

  /** Bola genérica original (no reproduce ningún diseño de marca). */
  private ensureBallTexture(): void {
    if (this.textures.exists(BALL_TEXTURE)) return;
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x1d1d2b, 1).fillCircle(6, 6, 6);
    g.fillStyle(0x2a9d8f, 1).fillCircle(6, 6, 5);
    g.fillStyle(0xf4d35e, 1).fillCircle(6, 6, 2);
    g.fillStyle(0xffffff, 0.8).fillCircle(4, 4, 1);
    g.generateTexture(BALL_TEXTURE, 12, 12);
    g.destroy();
  }

  /** Un cambio gradual, como promesa. */
  private tween(config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    return new Promise((resolve) => this.tweens.add({ ...config, onComplete: () => resolve() }));
  }

  /** Espera ese tiempo. */
  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => this.time.delayedCall(ms, () => resolve()));
  }
}
