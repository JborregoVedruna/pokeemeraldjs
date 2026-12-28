import Phaser from 'phaser';
import { text as tr, type MajorStatusKind } from '@pokejs/core';
import { everyFrame } from '../menus/screenFx';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { rightAligned } from '../gba/MoneyText';
import { GIMMICK_IMAGES } from './GimmickTrigger';

/** Datos de battle_interface.json (los extrae el data-pipeline). */
export interface TrainerBack {
  readonly image: string;
  readonly idle: number;
  readonly throw: readonly (readonly [number, number])[];
}

export interface BattleInterfaceData {
  readonly message: TextColors & { fill: number };
  readonly menu: TextColors & { fill: number };
  readonly pp: readonly TextColors[];
  readonly healthbox: TextColors & { fill: number };
  /** Los entrenadores de espaldas: su hoja (64×64), el dibujo quieto y los del lanzamiento ([dibujo, fotogramas]). */
  readonly trainerBacks?: Readonly<Record<string, TrainerBack>>;
  /** Color de cada teratipo. */
  readonly teraColors?: Readonly<Record<string, number>>;
  /** Recuadro de habilidad: colores del nombre y de la habilidad. */
  readonly abilityPopUp?: { readonly name: TextColors; readonly ability: TextColors };
}
export const BATTLE_UI_KEY = 'battle:interface';

/** Dónde se combate en cada juego (battle_setting.json): sus fondos (`battle/env_*.png`) y sus personajes. */
export interface BattleSettingData {
  readonly environments: readonly string[];
  /** BattleIntroSlide1-3 de cada entorno. */
  readonly environmentSlides: Readonly<Record<string, number>>;
  /** El entrenador de espaldas de cada personaje jugable. */
  readonly playerBacks: Readonly<Record<'male' | 'female', string>>;
}
/** Dónde queda en la caché. */
export const BATTLE_SETTING_KEY = 'battle:setting';

/** Texturas de la interfaz de combate (battle/*.png del data-pipeline). */
export const BATTLE_IMAGES = [
  'textbox_msg', 'textbox_action', 'textbox_move', 'cursor', 'healthbox_player', 'healthbox_opponent', 'healthbox_safari',
  'healthbox_doubles_player', 'healthbox_doubles_opponent', 'healthbox_opponent_large', 'healthbox_end_player', 'healthbox_end_opponent', 'type_icons',
  'hp_label', 'hp_black', 'hp_empty', 'hp_green', 'hp_yellow', 'hp_red', 'hp_frame_end', 'caught_ball', 'exp_empty', 'exp_full',
  'status_poison', 'status_paralysis', 'status_sleep', 'status_freeze', 'status_burn', 'status_frostbite',
  'last_ball_window', 'last_ball_window_arrows', 'move_info_window',
  'substitute_front', 'substitute_back', 'ability_pop_up', 'ball_status_bar',
  ...['rain', 'heavy_rain', 'sun', 'harsh_sun', 'sandstorm', 'hail', 'snow', 'fog', 'strong_winds'].map((w) => `weather_${w}`),
  ...GIMMICK_IMAGES,
  'indicator_mega', 'indicator_alpha', 'indicator_omega', 'indicator_dynamax',
  ...['normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel', 'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark', 'fairy', 'stellar'].map((t) => `indicator_tera_${t}`),
] as const;

const HP_WIDTH = 48;
const EXP_WIDTH = 64;

export interface HudData {
  readonly name: string;
  readonly gender: 'male' | 'female' | 'genderless';
  readonly level: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly status: MajorStatusKind;
  /** Progreso de experiencia hacia el siguiente nivel (0-1); solo para el jugador. */
  readonly expRatio?: number;
  /** Indicador junto al nivel (GetIndicatorSpriteSrc): mega, alpha, omega, dynamax o tera_<tipo>. */
  readonly indicator?: string | null;
  /** Un salvaje de una especie ya capturada: lleva una Poké Ball junto a la barra. */
  readonly caught?: boolean;
}

/**
 * SpriteCB_BounceEffect: cada fotograma y2 = Sin(índice, amplitud) + amplitud, con el índice avanzando `delta`
 * (de 0 a 255). Sin() es gSineTable (256·seno) por la amplitud >> 8. Devuelve la función que lo para.
 */
export const startBounce = (scene: Phaser.Scene, apply: (dy: number) => void, startIndex: number, delta: number, amplitude: number): (() => void) => {
  let index = startIndex;
  const step = (): void => {
    const sine = Math.trunc(Math.sin((index / 256) * Math.PI * 2) * 256);
    apply(((sine * amplitude) >> 8) + amplitude);
    index = (index + delta) & 0xff;
  };
  step();
  const timer = scene.time.addEvent({ delay: 1000 / 60, loop: true, callback: step });
  return () => {
    timer.remove(false);
    apply(0);
  };
};

/** CalcBarFilledPixels: píxeles llenos (al menos 1 si quedan PS). */
const filled = (value: number, max: number, width: number): number => {
  if (value <= 0 || max <= 0) return 0;
  return Math.max(1, Math.min(width, Math.floor((value * width) / max)));
};

/**
 * GetHPBarLevel: verde por encima de la mitad, amarillo por encima de la quinta parte y rojo por debajo. Desde la 5.ª generación se
 * miran los PS (B_HPBAR_COLOR_THRESHOLD); antes, los píxeles llenos de la barra.
 */
export const hpColor = (hp: number, maxHp: number, exact: boolean): 'green' | 'yellow' | 'red' => {
  const [value, max] = exact ? [hp, maxHp] : [filled(hp, maxHp, HP_WIDTH), HP_WIDTH];
  return value > Math.floor(max / 2) ? 'green' : value > Math.floor(max / 5) ? 'yellow' : 'red';
};

/**
 * Recuadro de PS del original (CreateBattlerHealthboxSprites de battle_interface.c), en individuales:
 * - el del jugador centrado en (158, 88) con el sprite de 64×64 (y el de la derecha 64 px después);
 * - el del rival en (44, 30) con el de 64×32.
 * Dentro, como lo escribe el original: el mote con su sexo (FONT_SMALL en 16,3 o 8,3), el nivel alineado a la
 * derecha (32 o 24 del sprite derecho), la barra de PS (sprite aparte: "HP" + 48 px), los PS del jugador
 * ("actual/máx" alineado a la derecha en 96, y=21), la barra de EXP (64 px en 32,32) y el estado.
 */
export class BattleHud {
  private readonly container: Phaser.GameObjects.Container;
  private readonly name: GbaText;
  private readonly level: GbaText;
  private readonly hpText: GbaText | null;
  private readonly hpFill: Phaser.GameObjects.TileSprite;
  private readonly expFill: Phaser.GameObjects.TileSprite | null;
  private readonly label: Phaser.GameObjects.Image;
  private readonly labelEnd: Phaser.GameObjects.Image | null;
  private status: Phaser.GameObjects.Image | null = null;
  private hp = 0;
  private maxHp = 1;
  private readonly colors: TextColors;
  private readonly barX: number;
  private readonly hpEmpty: Phaser.GameObjects.TileSprite;
  private readonly doublesHpText: GbaText | null;
  private readonly numbersEnd: Phaser.GameObjects.Image | null;
  private numbersShown = false;

  /**
   * `slot` (solo en dobles): 0 izquierda, 1 derecha. En dobles (sBattlerHealthboxCoords[BATTLE_COORDS_DOUBLES]) los
   * recuadros son de 64×32 (healthbox_doubles_*), sin los PS en números ni la barra de EXP del jugador.
   */
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly isPlayer: boolean,
    depth: number,
    slot: number | null = null,
    /** Los PS del rival en tanto por ciento (`battleUi.foeHpPercent`). */
    percent = false,
    /** El color de la barra según los PS y no según los píxeles (B_HPBAR_COLOR_THRESHOLD, 5.ª generación en adelante). */
    private readonly exactColors = true,
  ) {
    const data = scene.cache.json.get(BATTLE_UI_KEY) as BattleInterfaceData | undefined;
    this.colors = data?.healthbox ?? TEXT_COLORS.dark;
    const doubles = slot !== null;
    const DOUBLES_CENTER = isPlayer ? [[159, 76], [171, 101]] : [[44, 19], [32, 44]];
    const center = doubles ? (DOUBLES_CENTER[slot] ?? DOUBLES_CENTER[0]!) : isPlayer ? [158, 88] : [44, percent ? 22 : 30];
    // Esquina del sprite izquierdo (centro menos centerToCornerVec de un 64×32).
    const x = (center[0] ?? 0) - 32;
    const y = (center[1] ?? 0) - 16;
    const image = doubles ? (isPlayer ? 'battle:healthbox_doubles_player' : 'battle:healthbox_doubles_opponent') : isPlayer ? 'battle:healthbox_player' : percent ? 'battle:healthbox_opponent_large' : 'battle:healthbox_opponent';
    const parts: Phaser.GameObjects.GameObject[] = [scene.add.image(0, 0, image).setOrigin(0)];
    // Barra de PS: el jugador en 32,16 ("HP" y 48 px); el rival en 24,16.
    const labelX = isPlayer ? 32 : 24;
    this.barX = labelX + 16;
    this.label = scene.add.image(labelX, 16, 'battle:hp_label').setOrigin(0);
    this.labelEnd = isPlayer ? null : scene.add.image(labelX + 8, 16, 'battle:hp_frame_end').setOrigin(0).setVisible(false);
    const empty = scene.add.tileSprite(this.barX, 16, HP_WIDTH, 8, 'battle:hp_empty').setOrigin(0);
    this.hpEmpty = empty;
    this.hpFill = scene.add.tileSprite(this.barX, 16, HP_WIDTH, 8, 'battle:hp_green').setOrigin(0);
    parts.push(this.label, empty, this.hpFill);
    if (this.labelEnd) parts.push(this.labelEnd);
    const text = (tx: number, ty: number): GbaText => new GbaText(scene, tx, ty, '', { font: 'small', colors: this.colors });
    this.name = text(isPlayer ? 16 : 8, 3);
    this.level = text(0, 3);
    parts.push(this.name, this.level);
    this.doublesHpText = (isPlayer || percent) && doubles ? text(0, 13).setVisible(false) : null;
    this.numbersEnd = this.doublesHpText ? scene.add.image(isPlayer ? 96 : 88, 16, `battle:healthbox_end_${isPlayer ? 'player' : 'opponent'}`).setOrigin(0).setVisible(false) : null;
    if (this.numbersEnd) parts.push(this.numbersEnd);
    if (this.doublesHpText) parts.push(this.doublesHpText);
    if (isPlayer && !doubles) {
      this.hpText = text(0, 21);
      parts.push(this.hpText, scene.add.tileSprite(32, 32, EXP_WIDTH, 8, 'battle:exp_empty').setOrigin(0));
      this.expFill = scene.add.tileSprite(32, 32, EXP_WIDTH, 8, 'battle:exp_full').setOrigin(0).setVisible(false);
      parts.push(this.expFill);
    } else {
      // PrintHPPercentageOnHealthbox: debajo de la barra.
      this.hpText = percent && !doubles && !isPlayer ? text(0, 21) : null;
      if (this.hpText) parts.push(this.hpText);
      this.expFill = null;
    }
    this.container = scene.add.container(x, y, parts).setDepth(depth).setVisible(false);
    this.homeX = x;
    this.homeY = y;
  }

  private readonly homeX: number;
  private readonly homeY: number;
  private stopBounce: (() => void) | null = null;

  /** DoBounceEffect(BOUNCE_HEALTHBOX, delta, 1) mientras se elige; false (EndBounceEffect) lo para. */
  bounce(on: boolean, delta = 7): void {
    this.stopBounce?.();
    this.stopBounce = null;
    this.container.setY(this.homeY);
    if (on) this.stopBounce = startBounce(this.scene, (dy) => this.container.setY(this.homeY + dy), 128, delta, 1);
  }

  /** Quita el recuadro. */
  destroy(): void {
    this.stopBounce?.();
    this.container.destroy();
  }

  /**
   * Dobles: con START los PS del jugador se ven en números (PrintHpOnHealthbox con yOffset 8) en vez de la barra.
   */
  /** Por encima de lo oscurecido (el profesor señala este recuadro). */
  raise(on: boolean): void {
    this.restDepth ??= this.container.depth;
    this.container.setDepth(on ? this.restDepth + 100 : this.restDepth);
  }
  private restDepth: number | null = null;

  /** B_HIDE_HEALTHBOX_IN_ANIMS: mientras dura la animación de un movimiento no se ve. */
  conceal(on: boolean): void {
    this.container.setAlpha(on ? 0 : 1);
  }

  /** En dobles, enseña los PS con números o con la barra. */
  showHpNumbers(on: boolean): void {
    if (!this.doublesHpText) return;
    this.numbersShown = on;
    this.doublesHpText.setVisible(on);
    this.numbersEnd?.setVisible(on);
    this.label.setVisible(!on);
    this.hpEmpty.setVisible(!on);
    this.drawHp(this.hp);
  }

  /** Pone todos los datos del Pokémon. */
  set(data: HudData): void {
    const symbol = data.gender === 'male' ? '♂' : data.gender === 'female' ? '♀' : '';
    this.name.setText(data.name);
    this.gender?.destroy();
    this.gender = null;
    if (symbol) {
      this.gender = new GbaText(this.scene, this.name.x + this.name.width, 3, symbol, { font: 'small', colors: data.gender === 'male' ? TEXT_COLORS.blue : TEXT_COLORS.red });
      this.container.add(this.gender);
    }
    if (data.indicator !== undefined) this.setIndicator(data.indicator);
    this.setLevel(data.level);
    this.hp = data.hp;
    this.maxHp = Math.max(1, data.maxHp);
    this.drawHp(data.hp);
    this.caught = data.caught === true;
    this.setStatus(data.status);
    if (data.expRatio !== undefined) this.setExp(data.expRatio);
    this.container.setVisible(true);
  }

  private gender: GbaText | null = null;
  private caught = false;
  private caughtBall: Phaser.GameObjects.Image | null = null;

  /** El recuadro alto del rival, con sitio para los PS y el estado debajo de la barra. */
  private get tall(): boolean {
    return !this.isPlayer && this.hpText !== null;
  }

  /** Lo que el vaivén lo tiene ahora fuera de su sitio. */
  get dy(): number {
    return this.container.y - this.homeY;
  }

  /** Pone el icono de su problema de estado. */
  setStatus(status: MajorStatusKind): void {
    this.status?.destroy();
    this.status = null;
    const key = `battle:status_${status === 'toxic' ? 'poison' : status}`;
    const shown = status !== 'none' && this.scene.textures.exists(key);
    if (shown) {
      // UpdateStatusIconInHealthbox: jugador en 16,24 (0x1A); rival en 8,16 (0x11), que tapa el "HP" con negro y el final.
      this.status = this.scene.add.image(this.isPlayer ? 16 : 8, this.isPlayer || this.tall ? 24 : 16, key).setOrigin(0);
      this.container.add(this.status);
    }
    // TryAddPokeballIconToHealthbox: la tapa el estado, salvo en el recuadro alto.
    this.caughtBall?.destroy();
    this.caughtBall = this.caught && (!shown || this.tall) && this.scene.textures.exists('battle:caught_ball') ? this.scene.add.image(8, 16, 'battle:caught_ball').setOrigin(0) : null;
    if (this.caughtBall) this.container.add(this.caughtBall);
    if (!this.isPlayer && !this.tall) {
      this.label.setTexture(shown ? 'battle:hp_black' : 'battle:hp_label');
      this.labelEnd?.setVisible(shown);
    }
  }

  private indicator: Phaser.GameObjects.Image | null = null;
  private shownLevel = 1;

  /** Centro del recuadro en pantalla (gHealthboxSpriteIds). */
  get center(): { x: number; y: number } {
    return { x: this.container.x + 32, y: this.homeY + 16 };
  }

  /** CreateIndicatorSprite: el símbolo de la mecánica activa ocupa el sitio de "Nv" (sIndicatorPositions). */
  setIndicator(id: string | null): void {
    this.indicator?.destroy();
    this.indicator = null;
    if (id && this.scene.textures.exists(`battle:indicator_${id}`)) {
      this.indicator = this.scene.add.image(0, 7, `battle:indicator_${id}`);
      this.container.add(this.indicator);
    }
    this.setLevel(this.shownLevel);
  }

  /** Pone el nivel, colocado según sus cifras. */
  setLevel(level: number): void {
    this.shownLevel = level;
    // UpdateIndicatorLevelData: se aparta según las cifras del nivel, que entonces va sin "Nv".
    this.indicator?.setX((this.isPlayer ? 81 : 72) + (level >= 100 ? -4 : level < 10 ? 5 : 0));
    // UpdateLvlInHealthbox: "{LV_2}nivel" alineado a la derecha del sprite derecho (32 jugador, 24 rival).
    this.level.setText(this.indicator ? String(level) : `{LV_2}${level}`);
    this.level.setX((this.isPlayer ? 96 : 88) - this.level.width);
  }

  /** Esconde el recuadro. */
  hide(): void {
    this.container.setVisible(false);
  }

  /** StartHealthboxSlideIn: entra desde su lado, 5 píxeles por fotograma (el derecho del jugador, 20 fotogramas después). */
  async slideIn(delay: number): Promise<void> {
    const from = this.isPlayer ? 115 : -115;
    this.container.setX(this.homeX + from);
    await everyFrame(this.scene, (n) => {
      if (!this.container.active) return true;
      if (n < delay) return false;
      const left = 115 - 5 * (n - delay + 1);
      this.container.setX(this.homeX + Math.sign(from) * Math.max(0, left));
      return left <= 0;
    }).done;
  }

  /** Anima la barra de PS hasta `to` (un píxel por fotograma, como MoveBattleBar). */
  animateHp(to: number, maxHp = this.maxHp): Promise<void> {
    this.maxHp = Math.max(1, maxHp);
    const from = this.hp;
    this.hp = to;
    // MoveBattleBar con B_FAST_HP_DRAIN: la barra entera en 24 fotogramas (con menos de 48 PS, un píxel por fotograma).
    const perFrame = this.maxHp < HP_WIDTH ? this.maxHp / HP_WIDTH : Math.max(1, Math.floor(this.maxHp / (HP_WIDTH / 2)));
    const duration = (Math.max(1, Math.ceil(Math.abs(to - from) / perFrame)) * 1000) / 60;
    return new Promise((resolve) => {
      this.scene.tweens.addCounter({
        from,
        to,
        duration,
        onUpdate: (t) => this.drawHp(Math.round(t.getValue() ?? to)),
        onComplete: () => {
          this.drawHp(to);
          resolve();
        },
      });
    });
  }

  /** Anima la barra de experiencia. */
  animateExp(fromRatio: number, toRatio: number): Promise<void> {
    if (!this.expFill) return Promise.resolve();
    return new Promise((resolve) => {
      this.scene.tweens.addCounter({
        from: Math.max(0, fromRatio),
        to: Math.min(1, toRatio),
        // B_FAST_EXP_GROW (GetScaledExpFraction): la barra entera en 16 fotogramas.
        duration: (Math.max(1, Math.round(Math.abs(toRatio - fromRatio) * 16)) * 1000) / 60,
        onUpdate: (t) => this.setExp(t.getValue() ?? toRatio),
        onComplete: () => resolve(),
      });
    });
  }

  /** Barra de EXP: 64 px llenos según el progreso (las piezas de expbar.png). */
  private setExp(ratio: number): void {
    const px = Math.round(EXP_WIDTH * Math.min(1, Math.max(0, ratio)));
    this.expFill?.setVisible(px > 0);
    if (px > 0) this.expFill?.setSize(px, 8);
  }

  /** Dibuja la barra con esos PS. */
  private drawHp(hp: number): void {
    const px = filled(hp, this.maxHp, HP_WIDTH);
    this.hpFill.setVisible(px > 0 && !this.numbersShown);
    if (this.doublesHpText) {
      this.doublesHpText.setText(this.hpLabel(hp));
      this.doublesHpText.setX((this.isPlayer ? 96 : 88) - this.doublesHpText.width);
    }
    if (px > 0) this.hpFill.setTexture(`battle:hp_${hpColor(hp, this.maxHp, this.exactColors)}`).setSize(px, 8);
    if (this.hpText) {
      this.hpText.setText(this.hpLabel(hp));
      this.hpText.setX((this.isPlayer ? 96 : 88) - this.hpText.width);
    }
  }

  /** "actual/máx" en los del jugador y "N%" en los del rival (al menos un 1 % si le quedan PS). */
  private hpLabel(hp: number): string {
    if (this.isPlayer) return `${rightAligned(Math.max(0, hp), 4)}/${this.maxHp}`;
    return `${hp <= 0 ? 0 : Math.max(1, Math.floor((hp * 100) / this.maxHp))}%`;
  }
}

/**
 * Recuadro del jugador en la Zona Safari (healthbox_safari, en el sitio del de individuales):
 * gText_SafariBalls en 16,3 y "Left: N" (gText_SafariBallLeft) en 55,19 (UpdateSafariBallsTextOnHealthbox).
 */
export class SafariHud {
  private readonly container: Phaser.GameObjects.Container;
  private readonly left: GbaText;

  constructor(scene: Phaser.Scene, depth: number) {
    const data = scene.cache.json.get(BATTLE_UI_KEY) as BattleInterfaceData | undefined;
    const colors = data?.healthbox ?? TEXT_COLORS.dark;
    const title = new GbaText(scene, 16, 3, tr('gText_SafariBalls'), { font: 'small', colors });
    this.left = new GbaText(scene, 55, 19, '', { font: 'small', colors });
    this.container = scene.add.container(158 - 32, 88 - 16, [scene.add.image(0, 0, 'battle:healthbox_safari').setOrigin(0), title, this.left]).setDepth(depth);
  }

  /** Pone las bolas que quedan. */
  setBalls(balls: number): void {
    this.left.setText(`${tr('gText_SafariBallLeft').replace(/\$$/, '')}${balls}`);
  }

  /** Quita el recuadro. */
  destroy(): void {
    this.container.destroy();
  }
}
