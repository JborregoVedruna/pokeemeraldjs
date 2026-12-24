import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { PaletteRam, composeTilemap, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';
import { TileSheet, renderTiles } from '../lib/tiles';

const DIR = 'graphics/berry_blender';

/**
 * Licuadora de bayas (berry_blender.c): el fondo exterior (outer.png + outer_map.bin con la paleta 8), el centro que
 * gira (center.png 8bpp + center_map.bin, fondo afín de 32×32 casillas), las casillas de la barra de progreso
 * (0xE1–0xE9 y 0xF1–0xF9) y de las cifras de las RPM (0x72–0x7B), las flechas de los jugadores (arrow.png), los
 * símbolos de acierto, las chispas, la cuenta atrás y "START" (misc.pal), y el dibujo de cada baya
 * (graphics/berries, el que cae en la licuadora).
 */
export const berryBlenderExtractor: Extractor = {
  name: 'berryBlender',
  games: ['emerald'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const file = (name: string): string => join(root, DIR, name);
    if (!existsSync(file('outer.png'))) return { name: 'berryBlender', outputs: [], count: 0, warnings: ['Sin gráficos de la licuadora'] };
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const outerPal = loadPalette(file('outer.png'));
    const outerRam = new PaletteRam().load(outerPal, 8 * 16);
    save('berry_blender/outer.png', composeTilemap({ tiles: file('outer.png'), map: file('outer_map.bin'), palette: outerRam, mapWidth: 32, widthTiles: 30, heightTiles: 20, transparentZero: true }));
    const centerPal = loadPalette(file('center.png'));
    save('berry_blender/center.png', composeTilemap({ tiles: file('center.png'), map: file('center_map.bin'), palette: new PaletteRam().load(centerPal, 0), affine: true, transparentZero: true }));
    const outerSheet = new TileSheet(file('outer.png'));
    const range = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + i);
    // Barra: la casilla vacía (0xE1/0xF1), las 7 parciales y la llena (0xE9/0xF9), arriba y abajo.
    save('berry_blender/progress.png', renderTiles(outerSheet, [...range(0xe1, 9), ...range(0xf1, 9)], 9, outerPal.slice(0, 16)));
    save('berry_blender/rpm_digits.png', renderTiles(outerSheet, range(0x72, 10), 10, outerPal.slice(0, 16)));
    save('berry_blender/arrow.png', spriteRgba(file('arrow.png')));
    const misc = loadPalette(file('misc.pal'));
    for (const name of ['score_symbols', 'particles', 'countdown_numbers', 'start']) save(`berry_blender/${name}.png`, spriteRgba(file(`${name}.png`), misc));
    // Dibujo de cada baya (gBerryPicTable, 48×48 con su paleta).
    const berriesDir = join(root, 'graphics/berries');
    if (existsSync(berriesDir)) {
      for (const f of readdirSync(berriesDir).filter((n) => n.endsWith('.png'))) save(`berries/${f}`, spriteRgba(join(berriesDir, f)));
    }
    return { name: 'berryBlender', outputs, count: outputs.length, warnings: [] };
  },
};
