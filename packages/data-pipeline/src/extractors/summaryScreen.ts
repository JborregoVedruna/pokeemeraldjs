import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { PaletteRam, composeTilemap, loadPalette, pngPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { encodeRgba, type Rgb } from '../lib/png';
import { TileSheet, renderTiles, rgbInt } from '../lib/tiles';

const DIR = 'graphics/summary_screen';
const PAGES = ['page_info', 'page_info_egg', 'page_skills', 'page_battle_moves', 'page_contest_moves'] as const;
/** Paleta de cada tipo (gTypesInfo[].palette: 13, 14 o 15 -> move_types_1/2/3.pal). */
const TYPE_FILES: Readonly<Record<string, string>> = {
  normal: 'normal', fighting: 'fight', flying: 'flying', poison: 'poison', ground: 'ground', rock: 'rock', bug: 'bug', ghost: 'ghost',
  steel: 'steel', mystery: 'mystery', fire: 'fire', water: 'water', grass: 'grass', electric: 'electric', psychic: 'psychic', ice: 'ice',
  dragon: 'dragon', dark: 'dark', fairy: 'fairy', stellar: 'stellar',
};

/**
 * Datos de un Pokémon (pokemon_summary_screen.c): el fondo de cada página (INFO, INFO de huevo, HABILIDADES,
 * MOVIMIENTOS de combate y de concurso) con gSummaryScreen_Pal, las casillas de las pestañas de arriba, el
 * cuadro de selección de movimiento, los iconos de tipo (graphics/types con su paleta de gTypesInfo) y los colores
 * de los textos (sTextColors en la paleta 6 y la del PP en la 8).
 */
export const summaryScreenExtractor: Extractor = {
  name: 'summaryScreen',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source } = ctx;
    const root = source.root;
    const file = (name: string): string => join(root, DIR, name);
    if (!existsSync(file('tiles.png'))) return { name: 'summaryScreen', outputs: [], count: 0, warnings: ['Sin gráficos de los datos'] };
    const outputs: string[] = [];
    const save = (dir: string, name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, dir, name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const pal = pngPalette(file('tiles.png'));
    const ram = new PaletteRam().load(pal, 0);
    // gPPTextPalette en la línea 8 (desde el color 1).
    const pp = loadPalette(join(root, 'graphics/battle_interface/text_pp.pal'));
    for (let i = 1; i < 16; i++) ram.colors[8 * 16 + i] = pp[i - 1] ?? [0, 0, 0];
    // Las páginas van con el color 0 transparente: debajo se ve la columna izquierda de la página INFO (el retrato,
    // como en el original, donde la página INFO queda en el fondo de atrás). En las de movimientos, el cuadro EFFECT
    // (casillas 0..9 × 13..19) solo sale al mirar un movimiento (sPowerAccSlidingWindow lo borra si no).
    for (const page of PAGES) {
      // En las de INFO, la ventana STATUS va tapada con la casilla 1: solo sale si tiene un problema de estado.
      const covered = Buffer.from(readFileSync(file(`${page}.bin`)));
      if (page === 'page_info' || page === 'page_info_egg') for (const y of [18, 19]) for (let x = 0; x < 10; x++) covered.writeUInt16LE(1, (y * 32 + x) * 2);
      const map = join(tmpdir(), `pokejs_summary_${page}.bin`);
      writeFileSync(map, covered);
      const img = composeTilemap({ tiles: file('tiles.png'), map, palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20, transparentZero: page !== 'page_info' && page !== 'page_info_egg' });
      if (page === 'page_battle_moves' || page === 'page_contest_moves') {
        for (let y = 13 * 8; y < 20 * 8; y++) for (let x = 0; x < 10 * 8; x++) img.rgba[(y * img.width + x) * 4 + 3] = 0;
      }
      save('summary', `${page}.png`, img);
    }
    // Pestañas (DrawPagination): casillas 0x40..0x5C con la paleta 1 (16 casillas de 8×8 en una fila de 2 alturas).
    const sheet = new TileSheet(file('tiles.png'));
    const line = (n: number): Rgb[] => ram.colors.slice(n * 16, n * 16 + 16) as Rgb[];
    const tabTiles = [0x40, 0x41, 0x42, 0x43, 0x44, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x4b, 0x4c];
    // La paleta es la de la cabecera de cada página (la casilla 11,0 de su mapa).
    for (const page of PAGES) {
      const map = readFileSync(file(`${page}.bin`));
      const palette = (map.readUInt16LE((0 * 32 + 11) * 2) >> 12) & 0xf;
      save('summary', `tabs_${page}.png`, renderTiles(sheet, [...tabTiles, ...tabTiles.map((t) => t + 0x10)], tabTiles.length, line(palette), true));
    }
    // ChangeStatLabel (P_SUMMARY_SCREEN_IV_EV_TILESET): STATS, IVs o EVs en la página de habilidades.
    if (existsSync(file('iv_ev_tiles.png'))) {
      for (const [mode, tile, length] of [['stats', 169, 4], ['ivs', 221, 3], ['evs', 218, 3]] as const) {
        const map = Buffer.from(readFileSync(file('page_skills.bin')));
        const put = (x: number, t: number): void => void map.writeUInt16LE(t | 0x2000, (6 * 32 + x) * 2);
        for (let i = 0; i < 4; i++) put(15 + i, 1241);
        for (let i = 0; i < length; i++) put(12 + i, tile + i);
        const tmp = join(tmpdir(), `pokejs_summary_skills_${mode}.bin`);
        writeFileSync(tmp, map);
        save('summary', `page_skills_${mode}.png`, composeTilemap({ tiles: file('iv_ev_tiles.png'), map: tmp, palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20, transparentZero: true }));
      }
    }
    // La ventana STATUS (sStatusSlidingWindow1) y el puntito de quien ya ha pasado el Pokérus (DrawPokerusCuredSymbol).
    save('summary', 'status_window.png', composeTilemap({ tiles: file('tiles.png'), map: file('status_tilemap.bin'), palette: ram, mapWidth: 10, widthTiles: 10, heightTiles: 2 }));
    save('summary', 'pokerus_cured.png', renderTiles(sheet, [0x2c], 1, line(0), true));
    save('summary', 'move_select.png', spriteRgba(file('move_select.png')));
    // Modo olvidar movimiento: la ventana de POTENCIA/PRECISIÓN que se desliza sobre la columna izquierda
    // (sPowerAccSlidingWindow: effect_battle.bin, 10×7 casillas en 0,13) y el quinto hueco de la lista
    // (TilemapFiveMovesDisplay: filas 0, 0 y 1 de effect_cancel.bin con la paleta 3, 20×3 casillas en 10,11).
    for (const effect of ['effect_battle', 'effect_contest']) save('summary', `${effect}.png`, composeTilemap({ tiles: file('tiles.png'), map: file(`${effect}.bin`), palette: ram, mapWidth: 10, widthTiles: 10, heightTiles: 7 }));
    {
      const cancel = readFileSync(file('effect_cancel.bin'));
      const five = Buffer.alloc(60 * 2);
      for (let i = 0; i < 20; i++) {
        const top = cancel.readUInt16LE(i * 2) + 0x3000;
        five.writeUInt16LE(top, i * 2);
        five.writeUInt16LE(top, (20 + i) * 2);
        five.writeUInt16LE(cancel.readUInt16LE((20 + i) * 2) + 0x3000, (40 + i) * 2);
      }
      const tmp = join(tmpdir(), 'pokejs_summary_five_moves.bin');
      writeFileSync(tmp, five);
      save('summary', 'five_moves.png', composeTilemap({ tiles: file('tiles.png'), map: tmp, palette: ram, mapWidth: 20, widthTiles: 20, heightTiles: 3 }));
    }
    // Corazones de APPEAL y JAM de la página de concursos (DrawContestMoveHearts): vacío y lleno de cada uno
    // (TILE_EMPTY_APPEAL_HEART 0x1039, _FILLED 0x103A, TILE_FILLED_JAM_HEART 0x103C, _EMPTY 0x103D).
    {
      const hearts = Buffer.alloc(4 * 2);
      [0x1039, 0x103a, 0x103d, 0x103c].forEach((e, i) => hearts.writeUInt16LE(e, i * 2));
      const tmp = join(tmpdir(), 'pokejs_summary_contest_hearts.bin');
      writeFileSync(tmp, hearts);
      save('summary', 'contest_hearts.png', composeTilemap({ tiles: file('tiles.png'), map: tmp, palette: ram, mapWidth: 4, widthTiles: 4, heightTiles: 1 }));
    }
    // Icono de la categoría del movimiento (B_SHOW_CATEGORY_ICON): físico, especial y de estado, 16×16 cada uno.
    const categoryIcons = join(root, 'graphics/interface/category_icons.png');
    if (existsSync(categoryIcons)) save('summary', 'category_icons.png', spriteRgba(categoryIcons));
    // Barra de EXP (DrawExperienceProgressBar): casillas 0x62..0x6A con la paleta 2.
    save('summary', 'exp_bar.png', renderTiles(sheet, [0x62, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a], 9, line(2), true));
    // Botones A y B de las indicaciones de arriba a la derecha (paleta 7 de las ventanas).
    save('summary', 'a_button.png', spriteRgba(file('a_button.png'), line(7)));
    save('summary', 'b_button.png', spriteRgba(file('b_button.png'), line(7)));
    // Iconos de tipo.
    const info = source.read('src/data/types_info.h');
    // (La fila del tipo en la tabla de eficacias va antes: su ficha es la que empieza por el nombre.)
    const palOf = (type: string): number => Number(new RegExp(`\\[TYPE_${type.toUpperCase()}\\]\\s*=\\s*\\{\\s*\\.name[\\s\\S]*?\\.palette\\s*=\\s*(\\d+)`).exec(info)?.[1] ?? 13);
    const typePals = [1, 2, 3].map((n) => loadPalette(join(root, `graphics/types/move_types_${n}.pal`)));
    for (const [type, png] of Object.entries(TYPE_FILES)) {
      const f = join(root, 'graphics/types', `${png}.png`);
      if (existsSync(f)) save('ui/types', `${type}.png`, spriteRgba(f, typePals[palOf(type) - 13] ?? typePals[0]));
      const tera = join(root, 'graphics/types/tera', `${png}.png`);
      if (existsSync(tera)) save('ui/types', `tera_${type}.png`, spriteRgba(tera, typePals[palOf(type) - 13] ?? typePals[0]));
    }
    for (const c of ['cool', 'beauty', 'cute', 'smart', 'tough']) {
      const f = join(root, 'graphics/types', `contest_${c}.png`);
      const n = Number(new RegExp(`CONTEST_CATEGORY_${c.toUpperCase()}\\]\\s*=\\s*\\{[^}]*\\.palette\\s*=\\s*(\\d+)`).exec(source.read('src/data/contest_moves.h'))?.[1] ?? 13);
      if (existsSync(f)) save('ui/types', `contest_${c}.png`, spriteRgba(f, typePals[n - 13] ?? typePals[0]));
    }
    // Poké Balls (graphics/balls, 16×16 × 3 imágenes): la de captura se ve en los datos y en los combates.
    const balls = join(root, 'graphics/balls');
    if (existsSync(balls)) {
      for (const f of readdirSync(balls).filter((n) => n.endsWith('.png'))) {
        const palFile = join(balls, f.replace('.png', '.pal'));
        save('balls', f, spriteRgba(join(balls, f), existsSync(palFile) ? loadPalette(palFile) : undefined));
      }
    }
    // sTextColors: {fondo, letra, sombra} como índices de la paleta de la ventana (línea 6; la 7 para el número).
    const color = (l: number, i: number): number => rgbInt(ram.colors[l * 16 + i] ?? [0, 0, 0]);
    const textColors = [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10], [11, 12], [13, 14], [7, 8]].map(([fg, sh]) => ({ fg: color(6, fg ?? 1), shadow: color(6, sh ?? 2) }));
    const data = {
      text: textColors,
      dexNumber: { normal: { fg: color(7, 1), shadow: color(7, 2) }, shiny: { fg: color(7, 7), shadow: color(7, 8) } },
      // PP: normal, un tercio, un cuarto, sin PP (sTextColors 9..12 con la paleta 8 de gPPTextPalette).
      pp: [[1, 2], [3, 4], [5, 6], [7, 8]].map(([fg, sh]) => ({ fg: color(8, fg ?? 1), shadow: color(8, sh ?? 2) })),
    };
    void pal;
    const out = join(ctx.dataDir, 'summary_screen.json');
    writeJson(out, data);
    outputs.push(out);
    return { name: 'summaryScreen', outputs, count: outputs.length, warnings: [] };
  },
};
