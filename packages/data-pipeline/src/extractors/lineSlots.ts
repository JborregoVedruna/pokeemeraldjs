import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { hstack, loadPalette, type RgbaImage } from '../lib/gbaGraphics';
import { composeBg, objFrame, readTiles } from '../lib/introMovie';
import { writeBinary } from '../lib/io';
import { encodeRgba } from '../lib/png';

const [WIDTH, HEIGHT] = [30, 20];
/** Las paletas del fondo que se cambian: la de las luces del premio y la de las líneas con apuesta. */
const [LIGHTS, LINES] = [1, 5];

/** Un mapa de fondo con solo esas casillas del que se le da, y con otra paleta si se dice. */
const only = (map: Buffer, wanted: (index: number, entry: number) => boolean, palette?: number): Buffer => {
  const out = Buffer.alloc(map.length, 0);
  for (let i = 0; i < map.length / 2; i++) {
    const entry = map.readUInt16LE(i * 2);
    if (wanted(i, entry)) out.writeUInt16LE(palette === undefined ? entry : (entry & 0xfff) | (palette << 12), i * 2);
  }
  return out;
};

/** Los números en hexadecimal de un trozo de tabla. */
const hex = (text: string): number[] => [...text.matchAll(/0x[0-9a-f]+/gi)].map((m) => Number(m[0]));

/**
 * La pantalla de la tragaperras de Rojo Fuego (slot_machine.c de pokefirered) -> assets/line_slots/: la máquina, cada línea encendida (y su
 * sombra, para el parpadeo), las luces del premio, el botón pulsado, los símbolos, las cifras, los Clefairy y la tabla de combinaciones.
 */
export const lineSlotsExtractor: Extractor = {
  name: 'lineSlots',
  games: ['firered'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { original } = ctx;
    // Sin el decompilado de Rojo Fuego no hay de dónde sacarla.
    if (!original) return { name: 'lineSlots', outputs: [], count: 0, warnings: ['Falta el decompilado de Rojo Fuego (POKEFIRERED_PATH)'] };
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const path = `line_slots/${name}.png`;
      writeBinary(join(ctx.assetsDir, path), encodeRgba(img.width, img.height, img.rgba));
      outputs.push(path);
    };
    const shared = (name: string): string => original.path(`graphics/slot_machine/${name}`);
    const own = (name: string): string => shared(`firered/${name}`);
    const code = original.read('src/slot_machine.c');
    // El fondo de la máquina, con sus paletas.
    const tiles = readTiles(own('bg.png'), 4);
    const map = Buffer.from(readFileSync(own('bg.bin')));
    const base = loadPalette(own('bg.png'));
    const lit = loadPalette(own('match_lines.pal'));
    /** Las paletas del fondo, con una cambiada. */
    const withPalette = (slot: number, colors: readonly (readonly [number, number, number])[]): [number, number, number][] => {
      const all = Array.from({ length: 256 }, (_, i): [number, number, number] => [...(base[i] ?? [0, 0, 0])] as [number, number, number]);
      colors.slice(0, 16).forEach((c, i) => { all[slot * 16 + i] = [...c] as [number, number, number]; });
      return all;
    };
    const draw = (entries: Buffer, palette: readonly (readonly [number, number, number])[]): RgbaImage =>
      composeBg({ tiles, map: entries, palette: palette as [number, number, number][], widthTiles: WIDTH, heightTiles: HEIGHT });
    save('machine', draw(map, base));

    // SetLineState: las casillas de cada línea pasan a la paleta de las encendidas.
    const lines = ['TLBR', 'TopRow', 'MiddleRow', 'BottomRow', 'BLTR'].map((name) => new Set(hex(new RegExp(String.raw`sLineTiles_${name}\[\]\s*=\s*\{([^}]*)\}`).exec(code)?.[1] ?? '')));
    // BlendPalettes la oscurece entera menos dos colores (sWinningLineFlashPalIdxs).
    const steady = new Set((/sWinningLineFlashPalIdxs\[2\]\s*=\s*\{([^}]*)\}/.exec(code)?.[1] ?? '').split(',').map(Number));
    const shadow = (tile: Uint8Array): Uint8Array => tile.map((v) => (steady.has(v) ? 0 : v));
    const black = Array.from({ length: 256 }, (): [number, number, number] => [0, 0, 0]);
    lines.forEach((cells, i) => {
      const entries = only(map, (index) => cells.has(index), LINES);
      save(`line_${i}`, draw(entries, withPalette(LINES, lit)));
      save(`line_${i}_shade`, composeBg({ tiles: tiles.map(shadow), map: entries, palette: black, widthTiles: WIDTH, heightTiles: HEIGHT }));
    });
    // Task_FlashWinningLine: las luces van cambiando de paleta.
    const lights = loadPalette(own('payout_lights.pal'));
    const bulbs = only(map, (_, entry) => entry >> 12 === LIGHTS);
    for (let i = 0; i * 16 < lights.length; i++) save(`lights_${i}`, draw(bulbs, withPalette(LIGHTS, lights.slice(i * 16, i * 16 + 16))));

    // El botón hundido, que se pone encima del suelto.
    const button = readTiles(own('button_pressed.png'), 4);
    save('button', objFrame(button, base, 0, 16, 16));
    // Cada símbolo, con su paleta (sReelIconPaletteTags, la parte de Rojo Fuego).
    const tags = [...(/sReelIconPaletteTags\[\]\s*=\s*\{\s*#if defined\(FIRERED\)([\s\S]*?)#elif/.exec(code)?.[1] ?? '').matchAll(/PALTAG_REEL_ICONS_(\d)/g)].map((m) => Number(m[1]));
    const icons = readTiles(own('reel_icons.png'), 4);
    const colors = loadPalette(own('reel_icons.png'));
    save('symbols', hstack(tags.map((tag, i) => objFrame(icons, colors.slice(tag * 16, tag * 16 + 16), i * 16, 32, 32))));
    // Las tiras de fotogramas: las cifras y los Clefairy.
    const strip = (file: string, count: number, w: number, h: number): RgbaImage => {
      const sprite = readTiles(file, 4);
      const palette = loadPalette(file);
      return hstack(Array.from({ length: count }, (_, i) => objFrame(sprite, palette, (i * w * h) / 64, w, h)));
    };
    save('digits', strip(shared('digits.png'), 10, 8, 16));
    save('mascot', strip(own('clefairy.png'), 6, 32, 32));
    // La tabla de combinaciones usa las paletas de la 7 en adelante.
    const window = loadPalette(own('combos_window.png'));
    const palette = Array.from({ length: 256 }, (_, i): [number, number, number] => [...(window[i - 7 * 16] ?? [0, 0, 0])] as [number, number, number]);
    save('combos', composeBg({ tiles: readTiles(own('combos_window.png'), 4), map: Buffer.from(readFileSync(own('combos_window.bin'))), palette, widthTiles: 32, heightTiles: HEIGHT }));
    return { name: 'lineSlots', outputs, count: outputs.length, warnings: lines.some((l) => l.size === 0) || tags.length === 0 ? ['La tragaperras de Rojo Fuego está incompleta'] : [] };
  },
};
