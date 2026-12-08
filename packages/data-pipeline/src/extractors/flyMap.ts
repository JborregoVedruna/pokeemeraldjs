import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { loadPalette, type RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba, type Rgb } from '../lib/png';

const DIR = 'graphics/pokenav/region_map';

/**
 * Mapa de Vuelo (region_map.c): el cursor pequeño (cursor_small.png, dos fotogramas de 16×16 con cursor.pal) y
 * los iconos de destino (fly_target_icons.png, sprites 1D: 8×8 en la casilla 0, 16×8 en la 1, 8×16 en la 3 y,
 * sin visitar, 5, 6 y 8).
 */
export const flyMapExtractor: Extractor = {
  name: 'flyMap',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const file = (n: string): string => join(ctx.source.root, DIR, n);
    if (!existsSync(file('fly_target_icons.png'))) return { name: 'flyMap', outputs: [], count: 0, warnings: ['Sin gráficos del mapa de Vuelo'] };
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'fly_map', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const render = (png: string, pal: readonly Rgb[], tiles: readonly [number, number, number][], w: number, h: number): RgbaImage => {
      const src = decodeIndexed(readFileSync(file(png)));
      const per = src.header.width / 8;
      const img: RgbaImage = { width: w, height: h, rgba: new Uint8Array(w * h * 4) };
      for (const [t, tx, ty] of tiles)
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 8; x++) {
            const px = (src.pixels[(Math.floor(t / per) * 8 + y) * src.header.width + (t % per) * 8 + x] ?? 0) & 0xf;
            if (!px) continue;
            const c = pal[px] ?? [0, 0, 0];
            img.rgba.set([c[0], c[1], c[2], 255], ((ty * 8 + y) * w + tx * 8 + x) * 4);
          }
      return img;
    };
    const iconPal = loadPalette(file('fly_target_icons.png'));
    for (const [name, base] of [['can', 0], ['cant', 5]] as const) {
      save(`${name}_8x8.png`, render('fly_target_icons.png', iconPal, [[base, 0, 0]], 8, 8));
      save(`${name}_16x8.png`, render('fly_target_icons.png', iconPal, [[base + 1, 0, 0], [base + 2, 1, 0]], 16, 8));
      save(`${name}_8x16.png`, render('fly_target_icons.png', iconPal, [[base + (name === 'can' ? 3 : 3), 0, 0], [base + 4, 0, 1]], 8, 16));
    }
    // Cursor: 2 fotogramas de 16×16 (casillas 0-3 y 4-7) en una tira de 32×16.
    const cursorPal = loadPalette(file('cursor.pal'));
    save('cursor_small.png', render('cursor_small.png', cursorPal, [[0, 0, 0], [1, 1, 0], [2, 0, 1], [3, 1, 1], [4, 2, 0], [5, 3, 0], [6, 2, 1], [7, 3, 1]], 32, 16));
    return { name: 'flyMap', outputs, count: outputs.length, warnings: [] };
  },
};
