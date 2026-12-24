import Phaser from 'phaser';
import { KEYPAD_TEXTURE, fontHeight, fontKey, gbaUiReady, keypadIconOf, measureText, placeClears, toFontText, wrapText, type GbaFontId } from './GbaFonts';

/** Colores de un texto del original: la letra y su sombra (el fondo lo pone la ventana). */
export interface TextColors {
  readonly fg: number;
  readonly shadow: number;
}

/** Combinaciones de std_menu.pal que usa el original (TEXT_COLOR_* de las ventanas). */
export const TEXT_COLORS = {
  /** DARK_GRAY sobre WHITE con sombra LIGHT_GRAY: el texto normal de menús y diálogos. */
  dark: { fg: 0x626262, shadow: 0xd5d5cd },
  /** WHITE con sombra DARK_GRAY (títulos sobre fondos de color). */
  white: { fg: 0xffffff, shadow: 0x626262 },
  /** WHITE con sombra LIGHT_GRAY. */
  whiteLight: { fg: 0xffffff, shadow: 0xd5d5cd },
  red: { fg: 0xe60808, shadow: 0xffbd73 },
  green: { fg: 0x209c08, shadow: 0x94f694 },
  blue: { fg: 0x3152cd, shadow: 0xa4c5f6 },
  /** LIGHT_GRAY (opciones desactivadas). */
  gray: { fg: 0xd5d5cd, shadow: 0xffffff },
  /** Sin sombra (TEXT_COLOR_TRANSPARENT). */
  darkNoShadow: { fg: 0x626262, shadow: -1 },
} as const satisfies Record<string, TextColors>;

export interface GbaTextStyle {
  readonly font?: GbaFontId;
  readonly colors?: TextColors;
  /** Separación extra entre líneas (además del alto de la fuente). */
  readonly lineSpacing?: number;
  /** Ancho en píxeles para partir líneas (0: no se parte). */
  readonly wrapWidth?: number;
  /** Alineación de cada línea dentro del bloque. */
  readonly align?: 'left' | 'center' | 'right';
  /** Píxeles extra entre letras (letterSpacing de AddTextPrinterParameterized4). */
  readonly letterSpacing?: number;
}

/**
 * Texto con la fuente del original: dos capas (sombra y letra) del glifo de 16×16, teñidas con los colores de
 * la ventana. Se usa como un objeto de texto de Phaser (setText, setOrigin, setDepth, setVisible…).
 */
export class GbaText extends Phaser.GameObjects.Container {
  private readonly shadowLayer: Phaser.GameObjects.BitmapText;
  private readonly fgLayer: Phaser.GameObjects.BitmapText;
  private value = '';
  private font: GbaFontId;
  private colors: TextColors;
  private wrapWidth: number;
  private lineSpacing: number;
  private letterSpacing: number;
  private align: 'left' | 'center' | 'right';
  private ox = 0;
  private oy = 0;
  private textWidth = 0;
  private textHeight = 0;
  /** Iconos de botones ({A_BUTTON}…) colocados sobre sus huecos, con su posición dentro del texto. */
  private icons: { image: Phaser.GameObjects.Image; x: number; y: number }[] = [];

  constructor(scene: Phaser.Scene, x: number, y: number, value: string, style: GbaTextStyle = {}) {
    super(scene, x, y);
    this.font = style.font ?? 'normal';
    this.colors = style.colors ?? TEXT_COLORS.dark;
    this.wrapWidth = style.wrapWidth ?? 0;
    this.lineSpacing = style.lineSpacing ?? 0;
    this.letterSpacing = style.letterSpacing ?? 0;
    this.align = style.align ?? 'left';
    const ready = gbaUiReady();
    this.shadowLayer = scene.make.bitmapText({ x: 0, y: 0, font: ready ? fontKey(this.font, 'shadow') : '', text: '' }, false);
    this.fgLayer = scene.make.bitmapText({ x: 0, y: 0, font: ready ? fontKey(this.font, 'fg') : '', text: '' }, false);
    this.add([this.shadowLayer, this.fgLayer]);
    scene.add.existing(this);
    this.applyColors();
    this.setText(value);
  }

  /** El texto escrito. */
  get text(): string {
    return this.value;
  }

  /** Cambia el texto; una lista son varias líneas. */
  setText(value: string | readonly string[]): this {
    this.value = Array.isArray(value) ? value.join('\n') : String(value);
    const shown = this.wrapWidth > 0 ? wrapText(this.font, this.value, this.wrapWidth) : this.value;
    const lines = toFontText(placeClears(this.font, shown)).split('\n');
    this.textWidth = Math.max(0, ...lines.map((l) => measureText(this.font, l) + this.letterSpacing * [...l].length));
    const lineHeight = fontHeight(this.font) + this.lineSpacing;
    this.textHeight = lines.length * lineHeight - this.lineSpacing;
    this.setSize(this.textWidth, this.textHeight);
    for (const layer of [this.shadowLayer, this.fgLayer]) {
      layer.setLineSpacing(this.lineSpacing);
      layer.setLetterSpacing(this.letterSpacing);
      layer.setCenterAlign();
      if (this.align === 'left') layer.setLeftAlign();
      else if (this.align === 'right') layer.setRightAlign();
      layer.setText(lines);
    }
    this.placeIcons(lines, lineHeight);
    this.layout();
    return this;
  }

  /** Cambia los colores de la letra y de la sombra. */
  setColors(colors: TextColors): this {
    this.colors = colors;
    this.applyColors();
    return this;
  }

  /** Compatibilidad con Phaser.GameObjects.Text: solo cambia el color de la letra. */
  setColor(color: string | number): this {
    const fg = typeof color === 'number' ? color : Number.parseInt(color.replace('#', ''), 16);
    return this.setColors({ fg, shadow: this.colors.shadow });
  }

  /** Cambia la fuente. */
  setFont(font: GbaFontId): this {
    this.font = font;
    this.shadowLayer.setFont(fontKey(font, 'shadow'));
    this.fgLayer.setFont(fontKey(font, 'fg'));
    return this.setText(this.value);
  }

  /** Parte las líneas en ese ancho; `null`, sin partir. */
  setWordWrapWidth(width: number | null): this {
    this.wrapWidth = width ?? 0;
    return this.setText(this.value);
  }

  /** Desde qué punto se coloca: 0, la esquina; 0,5, el centro. */
  setOrigin(x = 0, y = x): this {
    this.ox = x;
    this.oy = y;
    this.layout();
    return this;
  }

  /** Coloca las letras según el origen y la alineación. */
  private layout(): void {
    const dx = -Math.round(this.textWidth * this.ox);
    const dy = -Math.round(this.textHeight * this.oy);
    this.shadowLayer.setPosition(dx, dy);
    this.fgLayer.setPosition(dx, dy);
    for (const icon of this.icons) icon.image.setPosition(dx + icon.x, dy + icon.y);
  }

  /** DrawKeypadIcon: cada icono se dibuja con sus colores (sin teñir) arriba del renglón, donde va su hueco. */
  private placeIcons(lines: readonly string[], lineHeight: number): void {
    for (const icon of this.icons) icon.image.destroy();
    this.icons = [];
    if (!this.scene.textures.exists(KEYPAD_TEXTURE)) return;
    lines.forEach((line, row) => {
      const width = measureText(this.font, line);
      const start = this.align === 'center' ? Math.floor((this.textWidth - width) / 2) : this.align === 'right' ? this.textWidth - width : 0;
      let x = start;
      for (const ch of line) {
        const icon = keypadIconOf(ch);
        if (icon) {
          const image = this.scene.make.image({ x: 0, y: 0, key: KEYPAD_TEXTURE, frame: icon.name }, false).setOrigin(0);
          this.add(image);
          this.icons.push({ image, x, y: row * lineHeight });
        }
        x += measureText(this.font, ch);
      }
    });
  }

  /** Pinta la letra y la sombra con sus colores. */
  private applyColors(): void {
    this.fgLayer.setTint(this.colors.fg);
    this.shadowLayer.setVisible(this.colors.shadow >= 0);
    if (this.colors.shadow >= 0) this.shadowLayer.setTint(this.colors.shadow);
  }
}

/** Crea un texto del original. */
export const gbaText = (scene: Phaser.Scene, x: number, y: number, value: string, style: GbaTextStyle = {}): GbaText =>
  new GbaText(scene, x, y, value, style);
