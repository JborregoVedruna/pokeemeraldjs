import Phaser from 'phaser';

/** Fuentes del original (FONT_NORMAL, FONT_SHORT, FONT_SMALL, FONT_NARROW…). */
export type GbaFontId = 'normal' | 'short' | 'small' | 'narrow' | 'small_narrow' | 'short_narrow' | 'narrower' | 'small_narrower' | 'short_narrower';

/** Lo que exporta el pipeline en data/ui.json. */
export interface GbaUiData {
  readonly charmap: Readonly<Record<string, number>>;
  readonly named: Readonly<Record<string, readonly number[]>>;
  readonly fonts: Readonly<Record<string, { readonly height: number; readonly widths: readonly number[] }>>;
  readonly frames: readonly number[];
  readonly stdPalette: readonly number[];
  /** La letra y la sombra del recuadro del nombre (name_box). */
  readonly nameBox?: { readonly fg: number; readonly shadow: number };
  /** Iconos de botones de los textos ({A_BUTTON}, {DPAD_NONE}…): su recuadro en ui/keypad_icons.png. */
  readonly keypadIcons?: Readonly<Record<string, KeypadIcon>>;
}

/** Un icono de botón (sKeypadIcons de text.c). */
export interface KeypadIcon {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Textura de los iconos de botones; cada icono es un fotograma con su nombre (A_BUTTON…). */
export const KEYPAD_TEXTURE = 'gba:keypad_icons';

export const UI_DATA_KEY = 'gba:ui';
const FONT_IDS: readonly GbaFontId[] = ['normal', 'short', 'small', 'narrow', 'small_narrow', 'short_narrow', 'narrower', 'small_narrower', 'short_narrower'];

/** sNarrowerFontIds de text.c: la siguiente fuente más estrecha (sin ella, la última). */
const NARROWER: Partial<Record<GbaFontId, GbaFontId>> = {
  small: 'small_narrow', normal: 'narrow', short: 'short_narrow', narrow: 'narrower', small_narrow: 'small_narrower', short_narrow: 'short_narrower',
};

/** GetFontIdToFit: la fuente (desde `font`, cada vez más estrecha) con la que el texto cabe en `width`. */
export const fontToFit = (text: string, font: GbaFontId, width: number): GbaFontId => {
  for (;;) {
    const next = NARROWER[font];
    if (!next || measureText(font, text) <= width) return font;
    font = next;
  }
};

/** Primer carácter de uso privado: U+E000 + n es el glifo n del original (los especiales como {LV} o {PK}). */
export const GLYPH_BASE = 0xe000;
/** U+E400 + n es el icono de botón n (CHAR_KEYPAD_ICON): en la fuente ocupa su ancho y GbaText pone encima el icono. */
export const KEYPAD_BASE = 0xe400;

let ui: GbaUiData | null = null;
const glyphOf = new Map<string, number>();
/** Nombres de los iconos de botones en orden (el índice n es el carácter KEYPAD_BASE + n). */
let keypadNames: string[] = [];

/** Encola lo necesario para las ventanas y los textos del original (fuentes, marcos, datos). */
export const preloadGbaUi = (load: Phaser.Loader.LoaderPlugin): void => {
  load.json(UI_DATA_KEY, '../data/ui.json');
  for (const id of FONT_IDS) for (const layer of ['fg', 'shadow']) load.image(`gba:font:${id}:${layer}:img`, `ui/fonts/${id}_${layer}.png`);
  for (let n = 1; n <= 20; n++) load.image(`gba:frame:${n}`, `ui/frame_${n}.png`);
  load.image('gba:message_box', 'ui/message_box.png');
  load.image('gba:signpost', 'ui/signpost.png');
  load.image('gba:name_box', 'ui/name_box.png');
  load.image('gba:down_arrow', 'ui/down_arrow.png');
  load.image(KEYPAD_TEXTURE, 'ui/keypad_icons.png');
  load.spritesheet('gba:scroll_indicator', 'ui/scroll_indicator.png', { frameWidth: 16, frameHeight: 16 });
  load.image('gba:money_label', 'shop/money_label.png');
};

/** Crea las fuentes de mapa de bits (una para la letra y otra para la sombra) a partir de lo cargado. */
export const installGbaUi = (game: Phaser.Game): void => {
  ui = game.cache.json.get(UI_DATA_KEY) as GbaUiData | null;
  if (!ui) return;
  glyphOf.clear();
  for (const [ch, g] of Object.entries(ui.charmap)) glyphOf.set(ch, g);
  // El Pokédólar del original es el glifo de ¥; ₽ y ¥ se escriben igual.
  const yen = ui.charmap['¥'];
  if (yen !== undefined) glyphOf.set('₽', yen);
  // Las comillas ASCII usan la comilla de cierre (como CHAR_DBL_QUOTE_RIGHT en las pulgadas).
  const dq = ui.charmap['”'];
  if (dq !== undefined && !glyphOf.has('"')) glyphOf.set('"', dq);
  keypadNames = Object.keys(ui.keypadIcons ?? {});
  const keypad = game.textures.exists(KEYPAD_TEXTURE) ? game.textures.get(KEYPAD_TEXTURE) : null;
  for (const name of keypadNames) {
    const icon = ui.keypadIcons?.[name];
    if (keypad && icon && !keypad.has(name)) keypad.add(name, 0, icon.x, icon.y, icon.width, icon.height);
  }
  for (const id of FONT_IDS) {
    const font = ui.fonts[id];
    if (!font) continue;
    for (const layer of ['fg', 'shadow'] as const) {
      const key = fontKey(id, layer);
      if (game.cache.bitmapFont.exists(key)) continue;
      const texture = game.textures.get(`gba:font:${id}:${layer}:img`);
      const source = texture.source[0];
      if (!source) continue;
      const chars: Record<number, unknown> = {};
      const addGlyph = (code: number, glyph: number): void => {
        const width = font.widths[glyph] ?? 0;
        const x = (glyph % 16) * 16;
        const y = Math.floor(glyph / 16) * 16;
        const w = Math.max(1, width);
        const h = 16;
        chars[code] = {
          x, y, width: w, height: h, centerX: Math.floor(w / 2), centerY: 8, xOffset: 0, yOffset: 0, xAdvance: width,
          data: {}, kerning: {},
          u0: x / source.width, v0: y / source.height, u1: (x + w) / source.width, v1: (y + h) / source.height,
        };
      };
      for (const [ch, g] of glyphOf) addGlyph(ch.codePointAt(0) ?? 0, g);
      for (let g = 0; g < font.widths.length; g++) addGlyph(GLYPH_BASE + g, g);
      // Los iconos de botones: un hueco transparente (el glifo del espacio) del ancho del icono.
      const space = glyphOf.get(' ') ?? 0;
      keypadNames.forEach((name, i) => {
        addGlyph(KEYPAD_BASE + i, space);
        const c = chars[KEYPAD_BASE + i] as { xAdvance: number };
        c.xAdvance = ui?.keypadIcons?.[name]?.width ?? 8;
      });
      addGlyph(CLEAR_PIXEL.codePointAt(0) ?? 0, space);
      (chars[CLEAR_PIXEL.codePointAt(0) ?? 0] as { xAdvance: number }).xAdvance = 1;
      // Phaser busca los fotogramas por letra al dibujar en WebGL: se crean sobre la textura.
      for (const [code, c] of Object.entries(chars) as [string, { x: number; y: number; width: number; height: number; u0: number; v0: number; u1: number; v1: number }][]) {
        const frame = texture.add(String.fromCodePoint(Number(code)), 0, c.x, c.y, c.width, c.height);
        frame?.setUVs(c.width, c.height, c.u0, c.v0, c.u1, c.v1);
      }
      game.cache.bitmapFont.add(key, {
        data: { font: key, size: 16, lineHeight: font.height, retroFont: true, chars },
        texture: `gba:font:${id}:${layer}:img`,
        frame: null,
      });
    }
  }
};

/** ¿Están ya las fuentes y los marcos? */
export const gbaUiReady = (): boolean => ui !== null;
/** Las fuentes, los marcos y los colores de las ventanas; `null` si no se han cargado. */
export const gbaUi = (): GbaUiData | null => ui;
/** La clave de una fuente: la letra o su sombra. */
export const fontKey = (id: GbaFontId, layer: 'fg' | 'shadow'): string => `gba:font:${id}:${layer}`;
/** El alto de una línea con esa fuente (16 si aún no se ha cargado). */
export const fontHeight = (id: GbaFontId): number => ui?.fonts[id]?.height ?? 16;

/** Un píxel de hueco (para {CLEAR n} y {CLEAR_TO n}). */
const CLEAR_PIXEL = '\uf8ff';

/**
 * Pasa un texto a los caracteres que tiene la fuente: los códigos con nombre del original ({LV}, {PK}…) a su
 * glifo, y los caracteres que no existen a "?".
 */
export const toFontText = (raw: string): string =>
  raw
    // {CLEAR n}: un hueco de n píxeles. ({CLEAR_TO n} depende de lo que hay delante: lo resuelve `placeClears`.)
    .replace(/\{CLEAR (\d+)\}/g, (_m, n: string) => CLEAR_PIXEL.repeat(Number(n)))
    .replace(/\{([A-Z_0-9]+)\}/g, (m, name: string) => {
      const icon = keypadNames.indexOf(name);
      if (icon >= 0) return String.fromCodePoint(KEYPAD_BASE + icon);
      const bytes = ui?.named[name];
      return bytes ? bytes.map((b) => String.fromCodePoint(GLYPH_BASE + b)).join('') : m;
    })
    .replace(/[^\n]/gu, (ch) => (glyphOf.size === 0 || glyphOf.has(ch) || (ch.codePointAt(0) ?? 0) >= GLYPH_BASE ? ch : glyphOf.has(ch.toUpperCase()) ? ch.toUpperCase() : '?'));

/** Ancho en píxeles de una línea con la fuente (como GetStringWidth). */
export const measureText = (font: GbaFontId, line: string): number => {
  const widths = ui?.fonts[font]?.widths;
  if (!widths) return line.length * 6;
  if (line.includes('{CLEAR_TO ')) return measureText(font, placeClears(font, line));
  let w = 0;
  for (const ch of toFontText(line)) {
    const cp = ch.codePointAt(0) ?? 0;
    if (ch === CLEAR_PIXEL) {
      w++;
      continue;
    }
    if (cp >= KEYPAD_BASE) {
      w += keypadIconOf(ch)?.icon.width ?? 0;
      continue;
    }
    const glyph = cp >= GLYPH_BASE ? cp - GLYPH_BASE : glyphOf.get(ch);
    w += glyph === undefined ? 6 : widths[glyph] ?? 0;
  }
  return w;
};

/** {CLEAR_TO n}: lo que sigue empieza en el píxel n de su renglón. */
export const placeClears = (font: GbaFontId, value: string): string =>
  value.includes('{CLEAR_TO ')
    ? value.split('\n').map((line) => {
        let out = '';
        let rest = line;
        for (let m = /\{CLEAR_TO (\d+)\}/.exec(rest); m; m = /\{CLEAR_TO (\d+)\}/.exec(rest)) {
          out += rest.slice(0, m.index);
          out += CLEAR_PIXEL.repeat(Math.max(0, Number(m[1]) - measureText(font, out)));
          rest = rest.slice(m.index + m[0].length);
        }
        return out + rest;
      }).join('\n')
    : value;

/** Parte un texto en líneas que caben en `width` píxeles (respetando los saltos que ya trae). */
export const wrapText = (font: GbaFontId, value: string, width: number): string => {
  const out: string[] = [];
  for (const paragraph of value.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && measureText(font, candidate) > width) {
        out.push(line);
        line = word;
      } else line = candidate;
    }
    out.push(line);
  }
  return out.join('\n');
};

/** El icono de botón que representa un carácter de toFontText (o null si es una letra normal). */
export const keypadIconOf = (ch: string): { readonly name: string; readonly icon: KeypadIcon } | null => {
  const n = (ch.codePointAt(0) ?? 0) - KEYPAD_BASE;
  const name = n >= 0 ? keypadNames[n] : undefined;
  const icon = name ? ui?.keypadIcons?.[name] : undefined;
  return name && icon ? { name, icon } : null;
};

/** Los colores del nombre del que habla. */
export const nameBoxColors = (): { readonly fg: number; readonly shadow: number } => ui?.nameBox ?? { fg: 0xffffff, shadow: 0x626262 };
