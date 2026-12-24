import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { PaletteRam, composeTilemap, crop, hstack, loadPalette, spriteRgba } from '../lib/gbaGraphics';
import { parseJascPal } from '../lib/pal';
import { encodeRgba } from '../lib/png';

const DIR = 'graphics/naming_screen';

/** Páginas del teclado en el orden de KBPAGE_* (símbolos, mayúsculas, minúsculas). */
const PAGES = ['symbols', 'upper', 'lower'] as const;
/** KEYBOARD_* de cada página (los índices de sKeyboardChars y sus tablas). */
const KEYBOARD_OF: Record<(typeof PAGES)[number], string> = { symbols: 'KEYBOARD_SYMBOLS', upper: 'KEYBOARD_LETTERS_UPPER', lower: 'KEYBOARD_LETTERS_LOWER' };

/**
 * Pantalla de nombre del original (naming_screen.c): los fondos compuestos con sus paletas
 * (gNamingScreenMenu_Pal[6][16]), los sprites (marco y botón de página, ATRÁS, OK, cursor, flecha y guion de
 * la entrada, iconos del PC), las teclas de cada página con sus columnas, y las plantillas (cuántas letras,
 * qué icono, título). Los textos van a naming_screen-en.json.
 */
export const namingScreenExtractor: Extractor = {
  name: 'namingScreen',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const warnings: string[] = [];
    const root = source.root;
    const file = (name: string): string => join(root, DIR, name);
    if (!existsSync(file('menu.png'))) return { name: 'namingScreen', outputs: [], count: 0, warnings: ['Sin gráficos de la pantalla de nombre'] };
    const pal = (name: string) => parseJascPal(readFileSync(file(`${name}.pal`), 'utf8'));
    // gNamingScreenMenu_Pal: menú, páginas (mayúsculas, minúsculas, otros), botones y cursor.
    const palettes = [pal('menu'), pal('page_swap_upper'), pal('page_swap_lower'), pal('page_swap_others'), pal('buttons'), pal('cursor')];
    const ram = new PaletteRam();
    palettes.forEach((p, line) => p.slice(0, 16).forEach((c, i) => (ram.colors[line * 16 + i] = c)));
    const out = (name: string): string => join(ctx.assetsDir, 'naming_screen', name);
    const outputs: string[] = [];
    const save = (name: string, img: { width: number; height: number; rgba: Uint8Array }): void => {
      writeBinary(out(name), encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out(name));
    };

    // Fondos (BG3 el fondo; BG1/BG2 el teclado de cada página), 30×20 casillas.
    const tilemap = (map: string, transparentZero: boolean) =>
      composeTilemap({ tiles: file('menu.png'), map: file(map), palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20, transparentZero });
    save('background.png', tilemap('background.bin', false));
    for (const page of ['upper', 'lower', 'symbols'] as const) save(`keyboard_${page}.png`, tilemap(`keyboard_${page}.bin`, true));

    // Sprites con su paleta (sSpritePalettes / las plantillas de sprite).
    const sprite = (png: string, palette: number) => spriteRgba(file(png), palettes[palette]);
    save('page_swap_frame.png', sprite('page_swap_frame.png', 4));
    // El botón de página toma el color de la página siguiente (PALTAG_PAGE_SWAP_UPPER/LOWER/OTHERS).
    for (const [i, page] of (['upper', 'lower', 'others'] as const).entries()) {
      save(`page_swap_button_${page}.png`, sprite('page_swap_button.png', 1 + i));
      save(`page_swap_${page}.png`, sprite(`page_swap_${page}.png`, 4));
    }
    save('back_button.png', sprite('back_button.png', 4));
    save('ok_button.png', sprite('ok_button.png', 4));
    for (const c of ['cursor', 'cursor_squished', 'cursor_filled']) save(`${c}.png`, sprite(`${c}.png`, 5));
    save('input_arrow.png', sprite('input_arrow.png', 3));
    save('underscore.png', sprite('underscore.png', 3));
    // El rival (sAnim_Rival): quieto y los dos pasos, en fila.
    if (existsSync(file('rival.png'))) {
      const rival = spriteRgba(file('rival.png'), loadPalette(file('rival.pal')));
      save('rival.png', hstack([0, 3, 4].map((i) => crop(rival, 0, i * 32, 16, 32))));
    }
    for (const icon of ['pc_icon_off', 'pc_icon_on']) if (existsSync(file(`${icon}.png`))) save(`${icon}.png`, spriteRgba(file(`${icon}.png`)));

    // Teclas, columnas y plantillas (naming_screen.c).
    const c = source.read('src/naming_screen.c');
    const block = (name: string): string => new RegExp(`${name}[^=]*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(c)?.[1] ?? '';
    const sub = (text: string, key: string): string => new RegExp(`\\[${key}\\]\\s*=\\s*\\{([^}]*)\\}`).exec(text)?.[1] ?? '';
    const chars = block('sKeyboardChars');
    const counts = block('sPageColumnCounts');
    const xs = block('sPageColumnXPos');
    const keyboard: Record<string, { rows: string[]; columns: number; columnX: number[] }> = {};
    for (const page of PAGES) {
      const id = KEYBOARD_OF[page];
      const rows = [...sub(chars, id).matchAll(/__\("([^"]*)"\)/g)].map((m) => m[1] ?? '');
      const columns = Number(new RegExp(`\\[${id}\\]\\s*=\\s*(\\w+)`).exec(counts)?.[1]?.replace('KBCOL_COUNT', '8') ?? 8);
      const columnX = sub(xs, id).split(',').map((v) => Number(v.trim())).filter((v) => !Number.isNaN(v));
      keyboard[page] = { rows, columns, columnX };
      if (rows.length !== 4) warnings.push(`Teclado ${page}: ${rows.length} filas`);
    }
    // Longitudes (PLAYER_NAME_LENGTH, BOX_NAME_LENGTH, WALDA_PHRASE_LENGTH…): en sus cabeceras.
    const headers = ['include/constants/global.h', 'include/pokemon_storage_system.h', 'include/walda_phrase.h'].map((h) => source.read(h)).join('\n');
    const num = (name: string): number => Number(new RegExp(`#define\\s+${name}\\s+(\\d+)`).exec(headers)?.[1] ?? source.number(name));
    const templates: Record<string, { maxChars: number; icon: string; genderIcon: boolean; title: string }> = {};
    const texts: Record<string, string> = {};
    for (const m of c.matchAll(/static const struct NamingScreenTemplate (s(\w+?)(?:NamingScreen|Naming|WordsScreen|Screen)Template) =\s*\{([\s\S]*?)\n\};/g)) {
      const body = m[3] ?? '';
      const key = (m[2] ?? '').replace(/^PC/, '').toLowerCase();
      const maxChars = /\.maxChars\s*=\s*(\w+)/.exec(body)?.[1] ?? '0';
      const icon = Number(/\.iconFunction\s*=\s*(\d+)/.exec(body)?.[1] ?? '0');
      const titleLiteral = /\.title\s*=\s*COMPOUND_STRING\("([^"]*)"\)/.exec(body)?.[1];
      const titleSymbol = /\.title\s*=\s*(\w+)/.exec(body)?.[1];
      const title = titleLiteral ?? (titleSymbol ? new RegExp(`${titleSymbol}\\[\\]\\s*=\\s*_\\("([^"]*)"\\)`).exec(c)?.[1] : undefined) ?? '';
      texts[`title_${key}`] = title;
      templates[key] = {
        maxChars: /^\d+$/.test(maxChars) ? Number(maxChars) : num(maxChars),
        // sIconFunctions: 1 jugador, 2 caja del PC, 3 Pokémon, 4 Walda (bandeja), 5 código, 6 rival.
        icon: ['none', 'player', 'box', 'mon', 'walda', 'code', 'rival'][icon] ?? 'none',
        genderIcon: /\.addGenderIcon\s*=\s*TRUE/.test(body),
        title: `title_${key}`,
      };
    }
    texts['controls'] = /sText_MoveOkBack\[\]\s*=\s*_\("([^"]*)"\)/.exec(c)?.[1] ?? '';
    // Lo que se escribe en cada fila del teclado (sNamingScreenKeyboardText → text_input_strings.c), con sus
    // {CLEAR n}: dicen dónde va cada tecla y dependen del idioma, por eso van en el -en.json.
    // (La declaración adelantada no lleva '=': se busca la definición.)
    const keyText = /sNamingScreenKeyboardText\[KBPAGE_COUNT\]\[KBROW_COUNT\]\s*=\s*\{([\s\S]*?)\n\};/.exec(c)?.[1] ?? '';
    if (!keyText) warnings.push('Sin sNamingScreenKeyboardText');
    const inputStrings = source.read('src/text_input_strings.c');
    for (const page of PAGES) {
      const symbols = [...sub(keyText, KEYBOARD_OF[page]).matchAll(/(gText_\w+)/g)].map((m) => m[1] ?? '');
      symbols.forEach((symbol, row) => {
        const text = new RegExp(`${symbol}\\[\\]\\s*=\\s*_\\("([^"]*)"\\)`).exec(inputStrings)?.[1];
        if (text === undefined) warnings.push(`Sin texto de teclado ${symbol}`);
        else texts[`keyboard_${page}_${row}`] = text;
      });
    }
    const data = {
      // SwapKeyboardToLowerAfterFirstCapitalLetter (AUTO_LOWERCASE_KEYBOARD >= GEN_6).
      autoLowercase: ctx.source.number('AUTO_LOWERCASE_KEYBOARD') >= ctx.source.number('GEN_6'),
      pages: ['upper', 'lower', 'symbols'],
      keyboard,
      templates,
      // Posiciones de los sprites (CreateSprite en naming_screen.c).
      sprites: {
        pageSwapFrame: { x: 204, y: 88 }, pageSwapLabel: { x: 204, y: 84 }, pageSwapButton: { x: 204, y: 83 },
        backButton: { x: 204, y: 116 }, okButton: { x: 204, y: 140 }, cursor: { x: 38, y: 88 }, inputArrowY: 56, underscoreY: 60, icon: { x: 56, y: 41 },
      },
    };
    const dataFile = join(ctx.dataDir, 'naming_screen.json');
    writeJson(dataFile, data);
    const textFile = join(ctx.dataDir, 'naming_screen-en.json');
    writeJson(textFile, texts);
    void crop;
    return { name: 'namingScreen', outputs: [...outputs, dataFile, textFile], count: Object.keys(templates).length, warnings };
  },
};
