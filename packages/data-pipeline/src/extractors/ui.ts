import { rgbInt } from '../lib/tiles';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba } from '../lib/png';

/** Fuentes latinas del original (src/fonts.c, gFontInfos de text.c): fichero, tabla de anchos y alto de línea. */
const FONTS = [
  { id: 'normal', file: 'latin_normal', widths: 'gFontNormalLatinGlyphWidths', height: 16 },
  { id: 'short', file: 'latin_short', widths: 'gFontShortLatinGlyphWidths', height: 14 },
  { id: 'small', file: 'latin_small', widths: 'gFontSmallLatinGlyphWidths', height: 12 },
  { id: 'narrow', file: 'latin_narrow', widths: 'gFontNarrowLatinGlyphWidths', height: 16 },
  { id: 'small_narrow', file: 'latin_small_narrow', widths: 'gFontSmallNarrowLatinGlyphWidths', height: 12 },
  { id: 'short_narrow', file: 'latin_short_narrow', widths: 'gFontShortNarrowLatinGlyphWidths', height: 14 },
  { id: 'narrower', file: 'latin_narrower', widths: 'gFontNarrowerLatinGlyphWidths', height: 16 },
  { id: 'small_narrower', file: 'latin_small_narrower', widths: 'gFontSmallNarrowerLatinGlyphWidths', height: 12 },
  { id: 'short_narrower', file: 'latin_short_narrower', widths: 'gFontShortNarrowerLatinGlyphWidths', height: 14 },
] as const;

/**
 * Interfaz común del original: las fuentes, los marcos de ventana y la paleta de texto.
 *  - Fuentes (graphics/fonts/latin_*.png, 512 glifos de 16×16): dos máscaras por fuente, `<id>_fg.png` (color 1,
 *    la letra) y `<id>_shadow.png` (color 2, la sombra); la interfaz las tiñe con los colores de cada ventana.
 *  - charmap.txt: qué glifo es cada carácter; los glifos extra (`F9 xx`) son el 0x100 + xx.
 *  - Marcos (graphics/text_window): los 20 de OPCIONES (`frame_<n>.png`, 3×3 casillas) y el del cuadro de
 *    diálogo (`message_box.png`), con su paleta.
 *  - std_menu.pal: los colores de texto de las ventanas (blanco, gris oscuro, gris claro, rojo, verde, azul…).
 */
export const uiExtractor: Extractor = {
  name: 'ui',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const root = source.root;
    const warnings: string[] = [];
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const file = join(ctx.assetsDir, 'ui', name);
      writeBinary(file, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(file);
    };

    // Charmap: carácter -> glifo.
    const charmap: Record<string, number> = {};
    for (const line of source.read('charmap.txt').split('\n')) {
      const m = /^'(.+)'\s*=\s*([0-9A-F]{2})(?:\s+([0-9A-F]{2}))?\s*(?:@.*)?$/.exec(line.trim());
      if (!m) continue;
      const ch = (m[1] ?? '').replace(/^\\'$/, "'").replace(/^\\\\$/, '\\');
      if ([...ch].length !== 1 || ch in charmap) continue;
      const a = parseInt(m[2] ?? '0', 16);
      const b = m[3] ? parseInt(m[3], 16) : null;
      if (b === null) charmap[ch] = a;
      else if (a === 0xf9) charmap[ch] = 0x100 + b;
    }
    // Códigos con nombre (glifos especiales): {LV}, {PK}, {MN}, {ID}, {NO}, flechas…
    const named: Record<string, number[]> = {};
    for (const line of source.read('charmap.txt').split('\n')) {
      const m = /^([A-Z_0-9]+)\s*=\s*((?:[0-9A-F]{2}\s*)+)$/.exec(line.trim());
      if (!m) continue;
      const bytes = (m[2] ?? '').trim().split(/\s+/).map((h) => parseInt(h, 16));
      // EMOJI_DIZZYEGG (F7) es una letra más de la fuente.
      if (bytes.every((b) => b < 0xf7) || (bytes.length === 1 && (m[1] ?? '').startsWith('EMOJI_'))) named[m[1] ?? ''] = bytes;
      else if (bytes.length === 2 && bytes[0] === 0xf9) named[m[1] ?? ''] = [0x100 + (bytes[1] ?? 0)];
    }

    // Fuentes.
    const fontsC = source.read('src/fonts.c');
    const fonts: Record<string, { height: number; widths: number[] }> = {};
    for (const font of FONTS) {
      const file = join(root, 'graphics/fonts', `${font.file}.png`);
      if (!existsSync(file)) {
        warnings.push(`Sin fuente ${font.file}`);
        continue;
      }
      const body = new RegExp(`${font.widths}\\[\\]\\s*=\\s*\\{([\\s\\S]*?)\\};`).exec(fontsC)?.[1] ?? '';
      const widths = body.split(',').map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n));
      const { header, pixels } = decodeIndexed(readFileSync(file));
      for (const [suffix, index] of [['fg', 1], ['shadow', 2]] as const) {
        const rgba = new Uint8Array(header.width * header.height * 4);
        for (let i = 0; i < pixels.length; i++) if (pixels[i] === index) rgba.set([255, 255, 255, 255], i * 4);
        save(`fonts/${font.id}_${suffix}.png`, { width: header.width, height: header.height, rgba });
      }
      fonts[font.id] = { height: font.height, widths };
    }
    // FONT_BRAILLE (braille.png: 64 glifos de 16×16, 16 por fila): con sus colores (fg DARK_GRAY en los puntos en
    // relieve, 1; shadow LIGHT_GRAY en los planos, 2); el resto, el blanco de la ventana (transparente).
    const brailleFile = join(root, 'graphics/fonts/braille.png');
    if (existsSync(brailleFile)) {
      const { header, pixels } = decodeIndexed(readFileSync(brailleFile));
      const rgba = new Uint8Array(header.width * header.height * 4);
      for (let i = 0; i < pixels.length; i++) {
        if (pixels[i] === 1) rgba.set([98, 98, 98, 255], i * 4);
        else if (pixels[i] === 2) rgba.set([213, 213, 205, 255], i * 4);
      }
      save('fonts/braille.png', { width: header.width, height: header.height, rgba });
    }

    // Marcos de ventana.
    const frames: number[] = [];
    for (let n = 1; n <= 20; n++) {
      const file = join(root, 'graphics/text_window', `${n}.png`);
      if (!existsSync(file)) continue;
      save(`frame_${n}.png`, spriteRgba(file));
      frames.push(n);
    }
    const messageBox = join(root, 'graphics/text_window/message_box.png');
    if (existsSync(messageBox)) save('message_box.png', spriteRgba(messageBox));
    // El marco de los carteles (LoadSignBoxGfx), con la paleta 1 de sTextWindowPalettes.
    const signpost = join(root, 'graphics/text_window/signpost.png');
    const signColors = join(root, 'graphics/text_window/text_pal1.pal');
    if (existsSync(signpost)) save('signpost.png', spriteRgba(signpost, existsSync(signColors) ? loadPalette(signColors) : undefined));
    // El recuadro con el nombre del que habla: con la paleta del cuadro de diálogo, su letra 1 y su sombra 2.
    const dialogPalette = existsSync(messageBox) ? loadPalette(messageBox) : [];
    const nameBoxFile = join(root, 'graphics/text_window/name_box.png');
    if (existsSync(nameBoxFile)) save('name_box.png', spriteRgba(nameBoxFile, dialogPalette));
    const nameBox = { fg: rgbInt(dialogPalette[1] ?? [255, 255, 255]), shadow: rgbInt(dialogPalette[2] ?? [98, 98, 98]) };
    // Flecha de "sigue" de los textos (sDownArrowTiles), con sus colores de std_menu.pal.
    const arrow = join(root, 'graphics/fonts/down_arrow.png');
    if (existsSync(arrow)) save('down_arrow.png', spriteRgba(arrow));
    // La flecha del cartel en braille de Kanto (sDoubleArrowTiles1), con la paleta de los menús.
    save('text_cursor.png', spriteRgba(join(root, 'graphics/fonts/down_arrow_3.png'), loadPalette(join(root, 'graphics/interface/std_menu.pal'))));

    // Iconos de botones de los textos ({A_BUTTON}, {DPAD_NONE}… = F8 xx en charmap.txt): sKeypadIcons de text.c
    // (casilla de 8×8 en una hoja de 16 casillas de ancho, ancho y alto) sobre keypad_icons.png.
    const keypadIcons: Record<string, { x: number; y: number; width: number; height: number }> = {};
    const keypadFile = join(root, 'graphics/fonts/keypad_icons.png');
    if (existsSync(keypadFile)) {
      save('keypad_icons.png', spriteRgba(keypadFile));
      const table = /sKeypadIcons\[\]\s*=\s*\{([\s\S]*?)\};/.exec(source.read('src/text.c'))?.[1] ?? '';
      for (const line of source.read('charmap.txt').split('\n')) {
        const m = /^([A-Z_0-9]+)\s*=\s*F8\s+[0-9A-F]{2}\s*$/.exec(line.trim());
        if (!m?.[1]) continue;
        const entry = new RegExp(`\\[CHAR_${m[1]}\\]\\s*=\\s*\\{\\s*(\\w+),\\s*(\\d+),\\s*(\\d+)\\s*\\}`).exec(table);
        if (!entry) continue;
        const tile = Number(entry[1]);
        keypadIcons[m[1]] = { x: (tile % 16) * 8, y: Math.floor(tile / 16) * 8, width: Number(entry[2]), height: Number(entry[3]) };
      }
      if (Object.keys(keypadIcons).length === 0) warnings.push('Sin iconos de botones (sKeypadIcons)');
    }

    const std = loadPalette(join(root, 'graphics/interface/std_menu.pal')).map(([r, g, b]) => (r << 16) | (g << 8) | b);
    const data = { charmap, named, fonts, frames, nameBox, stdPalette: std, keypadIcons };
    const out = join(ctx.dataDir, 'ui.json');
    writeJson(out, data);
    outputs.push(out);
    return { name: 'ui', outputs, count: Object.keys(fonts).length, warnings };
  },
};
