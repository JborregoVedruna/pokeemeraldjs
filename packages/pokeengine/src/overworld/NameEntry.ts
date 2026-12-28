import Phaser from 'phaser';
import type { GameApplication } from '@pokejs/core';
import { DEPTH, REGISTRY_KEYS, SCREEN_WIDTH } from '../constants';
import { helpIsOpen } from '../help/enterHelp';
import type { PadButton } from '../input/VirtualPad';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { measureText } from '../gba/GbaFonts';
import { keyboardRowLayout } from './namingLayout';

/** Para quién es la pantalla (las plantillas de naming_screen.c). */
export type NamingKind = 'player' | 'box' | 'mon' | 'walda' | 'code' | 'rival';

/** Qué se nombra: el icono de la pantalla y el título. */
export interface NamingTarget {
  readonly kind: NamingKind;
  /** Pokémon: la especie (su icono y su nombre en el título). */
  readonly speciesId?: string;
  readonly speciesName?: string;
  readonly gender?: 'male' | 'female' | 'genderless';
  /** Jugador: su sexo (el sprite que aparece). */
  readonly playerGender?: 'male' | 'female';
  /** Rutas (relativas a /assets) del icono a mostrar, si lo hay. */
  readonly iconPath?: string;
}

/** naming_screen.json (layout) y naming_screen-en.json (textos) del pipeline. */
interface NamingData {
  /** Tras la primera mayúscula el teclado pasa a minúsculas (AUTO_LOWERCASE_KEYBOARD >= GEN_6). */
  readonly autoLowercase?: boolean;
  readonly pages: readonly ('upper' | 'lower' | 'symbols')[];
  readonly keyboard: Readonly<Record<string, { readonly rows: readonly string[]; readonly columns: number; readonly columnX: readonly number[] }>>;
  readonly templates: Readonly<Record<string, { readonly maxChars: number; readonly icon: string; readonly genderIcon: boolean; readonly title: string }>>;
  readonly sprites: {
    readonly pageSwapFrame: { x: number; y: number };
    readonly pageSwapLabel: { x: number; y: number };
    readonly pageSwapButton: { x: number; y: number };
    readonly backButton: { x: number; y: number };
    readonly okButton: { x: number; y: number };
    readonly cursor: { x: number; y: number };
    readonly inputArrowY: number;
    readonly underscoreY: number;
    readonly icon: { x: number; y: number };
  };
}

/** La clave de un dibujo del teclado de nombres. */
const KEY = (name: string): string => `naming:${name}`;
const DATA_KEY = 'naming:data';
const TEXT_KEY = 'naming:text';
const IMAGES = [
  'background', 'keyboard_upper', 'keyboard_lower', 'keyboard_symbols', 'page_swap_frame', 'back_button', 'ok_button', 'cursor',
  'input_arrow', 'underscore', 'page_swap_button_upper', 'page_swap_button_lower', 'page_swap_button_others',
  'page_swap_upper', 'page_swap_lower', 'page_swap_others',
] as const;
/** Etiqueta del botón de página: la de la página a la que se pasa (sPageToNextGfxId). */
const NEXT_LABEL: Readonly<Record<string, string>> = { upper: 'lower', lower: 'others', symbols: 'upper' };
/** sKeyRowToButtonRow: en la columna de botones, filas 0 → PÁGINA, 1-2 → ATRÁS, 3 → OK. */
const BUTTON_ROW = [0, 1, 1, 2] as const;
/** Colores de los textos (naming_screen.c): teclas blancas con sombra gris oscura, entrada y título en gris. */
const KEY_COLORS: TextColors = { fg: 0xffffff, shadow: 0x626262 };
/** WIN_KB_PAGE_1/2: la ventana de las teclas empieza en la casilla (3, 10). */
const KEYS_X = 3 * 8;
const KEYS_Y = 10 * 8;
/** El cursor es de 16×16 (sOam_16x16) con el origen en el centro; cursor.png trae más filas debajo. */
const CURSOR_SIZE = 16;

/**
 * Pantalla de nombre del original (naming_screen.c): el fondo y los tres teclados (MAYÚSCULAS, minúsculas,
 * otros), el marco del botón de página, ATRÁS y OK, el cursor, la flecha y los guiones de la entrada, el icono
 * de quien se nombra y el título. Cruceta mueve, A escribe (o pulsa el botón), B borra, SELECT cambia de
 * página y START lleva el cursor a OK. Con el teclado físico también se escriben letras, números y signos.
 */
export class NameEntry {
  /** Carga (una vez) los datos y los gráficos de la pantalla. Devuelve false si no están. */
  static async load(scene: Phaser.Scene): Promise<boolean> {
    if (scene.cache.json.exists(DATA_KEY) && IMAGES.every((i) => scene.textures.exists(KEY(i)))) return true;
    if (!scene.cache.json.exists(DATA_KEY)) {
      const app = scene.registry.get(REGISTRY_KEYS.app) as GameApplication | undefined;
      const naming = await app?.queries.namingScreen();
      if (!naming) return false;
      scene.cache.json.add(DATA_KEY, naming.layout);
      scene.cache.json.add(TEXT_KEY, naming.texts);
    }
    for (const i of IMAGES) if (!scene.textures.exists(KEY(i))) scene.load.image(KEY(i), `naming_screen/${i}.png`);
    await new Promise<void>((resolve) => {
      scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
      scene.load.start();
    });
    return scene.cache.json.exists(DATA_KEY) && scene.textures.exists(KEY('background'));
  }

  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly data: NamingData;
  private readonly texts: Readonly<Record<string, string>>;
  private readonly maxLength: number;
  private page: 'upper' | 'lower' | 'symbols' = 'upper';
  private x = 0;
  private y = 0;
  private value: string;
  private resolve: ((value: string) => void) | null = null;
  private readonly onKey: (e: KeyboardEvent) => void;
  private keyboardImage!: Phaser.GameObjects.Image;
  private readonly keyLabels: GbaText[] = [];
  private pageButton!: Phaser.GameObjects.Image;
  private pageLabel!: Phaser.GameObjects.Image;
  private readonly buttons: Phaser.GameObjects.Image[] = [];
  private cursor!: Phaser.GameObjects.Image;
  private readonly entry: GbaText[] = [];
  private readonly underscores: Phaser.GameObjects.Image[] = [];
  private arrow!: Phaser.GameObjects.Image;
  private flash = 0;
  private readonly timer: Phaser.Time.TimerEvent;
  private walker: Phaser.GameObjects.Sprite | null = null;
  private readonly baseX: number;

  constructor(private readonly scene: Phaser.Scene, target: NamingTarget, initial: string, maxLength: number) {
    this.data = scene.cache.json.get(DATA_KEY) as NamingData;
    this.texts = (scene.cache.json.get(TEXT_KEY) as Record<string, string> | undefined) ?? {};
    const template = this.data.templates[target.kind] ?? this.data.templates['player'];
    this.maxLength = Math.min(maxLength, template?.maxChars ?? maxLength);
    // copyExistingString solo en la frase de Walda; el resto empieza vacío salvo que se pase un nombre.
    this.value = initial.slice(0, this.maxLength);
    // inputCharBaseXPos = (DISPLAY_WIDTH - maxChars * 8) / 2 + 6
    this.baseX = (SCREEN_WIDTH - this.maxLength * 8) / 2 + 6;
    const depth = DEPTH.ui + 20;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      this.objects.push(o);
      return o;
    };
    const img = (name: string, x: number, y: number, d = depth + 1) => add(this.scene.add.image(x, y, KEY(name)).setScrollFactor(0).setDepth(d));
    add(scene.add.image(0, 0, KEY('background')).setOrigin(0).setScrollFactor(0).setDepth(depth).setInteractive());
    this.keyboardImage = add(scene.add.image(0, 0, KEY('keyboard_upper')).setOrigin(0).setScrollFactor(0).setDepth(depth + 1));
    const s = this.data.sprites;
    // Marco y botón de página, ATRÁS y OK (sSubsprites_*: el origen es el centro del sprite).
    img('page_swap_frame', s.pageSwapFrame.x, s.pageSwapFrame.y);
    this.pageButton = img('page_swap_button_lower', s.pageSwapButton.x, s.pageSwapButton.y, depth + 2);
    this.pageLabel = add(scene.add.image(s.pageSwapLabel.x - 12, s.pageSwapLabel.y - 4, KEY('page_swap_lower')).setOrigin(0).setCrop(0, 0, 24, 8).setScrollFactor(0).setDepth(depth + 3));
    this.buttons.push(this.pageButton, img('back_button', s.backButton.x, s.backButton.y), img('ok_button', s.okButton.x, s.okButton.y));
    // Origen arriba a la izquierda: con el recorte, el centro de la imagen entera (16×24) lo subiría 4 px.
    this.cursor = add(scene.add.image(0, 0, KEY('cursor')).setOrigin(0).setCrop(0, 0, CURSOR_SIZE, CURSOR_SIZE).setScrollFactor(0).setDepth(depth + 4));
    // Título (WIN_TEXT_ENTRY_BOX en la casilla 8,4) y controles (WIN_BANNER).
    const title = (this.texts[template?.title ?? ''] ?? '').replace(/\{STR_VAR_1\}/g, target.speciesName ?? '');
    add(new GbaText(scene, 64 + 8, 32 + 1, title, { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 2));
    // PrintControls: WIN_BANNER (casilla 0,0), FONT_SMALL en (2, 1), blanco con sombra gris oscura; los
    // {DPAD_NONE}, {A_BUTTON} y {B_BUTTON} son los iconos de botones del texto (GbaText).
    add(new GbaText(scene, 2, 1, this.texts['controls'] ?? '', { font: 'small', colors: KEY_COLORS }).setScrollFactor(0).setDepth(depth + 2));
    // Icono de quien se nombra (sIconFunctions) y, si es un Pokémon, su sexo al final de la entrada.
    if (target.iconPath && scene.textures.exists(`naming:icon:${target.iconPath}`)) {
      const icon = add(scene.add.sprite(s.icon.x, s.icon.y, `naming:icon:${target.iconPath}`, 0).setScrollFactor(0).setDepth(depth + 2));
      // Las personas andan sin moverse del sitio (ANIM_STD_GO_SOUTH).
      if (target.kind === 'player' || target.kind === 'rival') this.walker = icon;
    }
    if (template?.genderIcon && target.gender && target.gender !== 'genderless') {
      const symbol = target.gender === 'male' ? '♂' : '♀';
      add(new GbaText(scene, this.baseX + this.maxLength * 8 + 2, 48, symbol, { colors: target.gender === 'male' ? TEXT_COLORS.blue : TEXT_COLORS.red }).setScrollFactor(0).setDepth(depth + 2));
    }
    // La entrada: una letra por casilla de 8 px, con su guion debajo y la flecha en la siguiente.
    for (let i = 0; i < this.maxLength; i++) {
      this.entry.push(add(new GbaText(scene, this.baseX + i * 8, 48, '', { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 2)));
      this.underscores.push(img('underscore', this.baseX + i * 8 + 3 + 4, s.underscoreY + 4));
    }
    this.arrow = img('input_arrow', this.baseX + 4, s.inputArrowY + 4);
    this.drawKeyboard();
    // El cursor parpadea (SpriteCB_Cursor) y el botón elegido destella.
    this.timer = scene.time.addEvent({
      delay: 1000 / 30,
      loop: true,
      callback: () => {
        this.flash = (this.flash + 1) % 32;
        this.walker?.setFrame([1, 0, 2, 0][this.flash >> 2 & 3] ?? 0);
        this.render();
      },
    });
    this.onKey = (e: KeyboardEvent) => {
      if (helpIsOpen(scene)) return;
      // Solo las teclas que escriben; Intro, Retroceso y las demás siguen siendo sus botones (START, SELECT…).
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && /[\p{L}\p{N}.,!?'/\-♂♀…“”‘]/u.test(e.key)) this.type(e.key);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', this.onKey, true);
    this.render();
  }

  /** Resuelve con el texto al aceptar. */
  result(): Promise<string> {
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  /** Botones del mando. */
  handle(button: PadButton): void {
    const columns = this.layout().columns;
    if (button === 'up') this.y = (this.y + 3) % 4;
    else if (button === 'down') this.y = (this.y + 1) % 4;
    else if (button === 'left') this.x = this.x === 0 ? columns : this.x - 1;
    else if (button === 'right') this.x = this.x >= columns ? 0 : this.x + 1;
    else if (button === 'a') this.press();
    else if (button === 'b') this.erase();
    else if (button === 'select') this.swapPage();
    else if (button === 'start') this.x = columns;
    if (button === 'start') this.y = 3;
    this.render();
  }

  /** Quita el teclado. */
  destroy(): void {
    window.removeEventListener('keydown', this.onKey, true);
    this.timer.remove();
    for (const o of this.objects) o.destroy();
    this.objects.length = 0;
  }

  /** Las teclas de la página que se ve. */
  private layout() {
    return this.data.keyboard[this.page] ?? { rows: [], columns: 8, columnX: [] };
  }

  /**
   * Las teclas de la página actual (PrintKeyboardKeys): cada fila es un texto de sNamingScreenKeyboardText en
   * (0, fila × 16 + 1) de la ventana, y sus {CLEAR n} avanzan n píxeles tras cada letra (que avanza su ancho).
   */
  private drawKeyboard(): void {
    for (const t of this.keyLabels) t.destroy();
    this.keyLabels.length = 0;
    this.keyboardImage.setTexture(KEY(`keyboard_${this.page}`));
    const { rows, columnX, columns } = this.layout();
    const s = this.data.sprites;
    const label = (ch: string, x: number, y: number): void => {
      const t = new GbaText(this.scene, x, y, ch, { colors: KEY_COLORS }).setScrollFactor(0).setDepth(DEPTH.ui + 22);
      this.keyLabels.push(t);
      this.objects.push(t);
    };
    rows.forEach((row, r) => {
      const y = KEYS_Y + r * 16 + 1;
      const text = this.texts[`keyboard_${this.page}_${r}`];
      if (text !== undefined) {
        for (const key of keyboardRowLayout(text, (ch) => measureText('normal', ch))) if (key.ch !== ' ') label(key.ch, KEYS_X + key.x, y);
        return;
      }
      // Sin el texto del original: cada tecla centrada en su columna.
      [...row].slice(0, columns).forEach((ch, c) => {
        if (ch !== ' ') label(ch, (columnX[c] ?? 0) + s.cursor.x - Math.floor(measureText('normal', ch) / 2), y);
      });
    });
    const next = NEXT_LABEL[this.page] ?? 'lower';
    this.pageButton.setTexture(KEY(`page_swap_button_${next}`));
    this.pageLabel.setTexture(KEY(`page_swap_${next}`)).setCrop(0, 0, 24, 8);
  }

  /** SELECT o el botón de página: mayúsculas → minúsculas → otros → mayúsculas (KBPAGE_*). */
  private swapPage(): void {
    const order = ['upper', 'lower', 'symbols'] as const;
    this.page = order[(order.indexOf(this.page) + 1) % order.length] ?? 'upper';
    this.x = Math.min(this.x, this.layout().columns);
    this.drawKeyboard();
  }

  /** Pulsa la tecla del cursor. */
  private press(): void {
    const { rows, columns } = this.layout();
    if (this.x === columns) {
      const button = BUTTON_ROW[this.y] ?? 0;
      if (button === 0) this.swapPage();
      else if (button === 1) this.erase();
      else this.finish();
      return;
    }
    const ch = rows[this.y]?.[this.x];
    if (ch === undefined) return;
    this.type(ch);
    // SwapKeyboardToLowerAfterFirstCapitalLetter: con la primera letra en mayúsculas, a la página de minúsculas.
    if (this.data.autoLowercase && this.page === 'upper' && this.value.length === 1) this.swapPage();
  }

  /** Escribe una letra, si cabe. */
  private type(ch: string): void {
    if (this.value.length >= this.maxLength) return;
    this.value += ch;
    // Lleno: el cursor salta a OK (MainState_MoveToOKButton).
    if (this.value.length >= this.maxLength) {
      this.x = this.layout().columns;
      this.y = 3;
    }
    this.render();
  }

  /** Borra la última letra. */
  private erase(): void {
    this.value = this.value.slice(0, -1);
    this.render();
  }

  /** Acaba con el nombre escrito. */
  private finish(): void {
    const resolve = this.resolve;
    this.resolve = null;
    resolve?.(this.value.trimEnd());
  }

  /** Escribe el nombre y las teclas. */
  private render(): void {
    const { columns, columnX } = this.layout();
    const s = this.data.sprites;
    [...this.value.padEnd(this.maxLength, ' ')].forEach((ch, i) => this.entry[i]?.setText(ch === ' ' ? '' : ch));
    const next = Math.min(this.value.length, this.maxLength - 1);
    this.arrow.setX(this.baseX + next * 8 + 4).setVisible(this.value.length < this.maxLength);
    // En la columna de botones el cursor se esconde y el botón destella.
    const onButtons = this.x === columns;
    this.cursor.setVisible(!onButtons);
    // SetCursorPos: el centro en (sPageColumnXPos + 38, fila × 16 + 88).
    const half = CURSOR_SIZE / 2;
    if (!onButtons) this.cursor.setPosition((columnX[this.x] ?? 0) + s.cursor.x - half, s.cursor.y + this.y * 16 - half).setAlpha(this.flash < 16 ? 1 : 0.6);
    this.buttons.forEach((b, i) => {
      const selected = onButtons && (BUTTON_ROW[this.y] ?? 0) === i;
      // Task_UpdateButtonFlash: el botón elegido se aclara y oscurece.
      if (selected && this.flash < 16) b.setTint(0xfff8b0);
      else b.clearTint();
    });
  }
}

