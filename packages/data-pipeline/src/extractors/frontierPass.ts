import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { PaletteRam, composeTilemap, loadPalette, pngPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';

/**
 * El Pase del Frente (frontier_pass.c), en `assets/frontier_pass/`:
 * - `bg_<estrellas>.png`: el pase (BG1, bg.bin) con la paleta 1 del color de la ficha según las estrellas
 *   (LoadPalette(gFrontierPassBg_Pal[1 + trainerStars], BG_PLTT_ID(1)));
 * - `map.png`/`map_hl.png`/`card.png`/`card_hl.png` (con el mismo sufijo de estrellas): los recuadros del mapa y de la
 *   ficha sin y con resaltar (small_map_and_card.bin, bloques de 12×7 que UpdateAreaHighlight copia en 16,3 y 16,10);
 * - `cancel.png`/`cancel_hl.png`: el botón CANCELAR (9×2 en 21,0);
 * - `zoom_map.png`/`zoom_card.png`: lo que se agranda al entrar (BG2 afín, map_and_card.png de 8 bits);
 * - `cursor.png`, `map_cursor.png`, `medals_silver.png`, `medals_gold.png`, `heads.png` (chico y chica): los sprites;
 * - `map_screen.png`: el mapa del Frente (map_screen.bin con la paleta del pase).
 */
export const frontierPassExtractor: Extractor = {
  name: 'frontierPass',
  games: ['emerald'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const dir = join(ctx.source.root, 'graphics/frontier_pass');
    const outputs: string[] = [];
    if (!existsSync(join(dir, 'bg.png'))) return { name: 'frontierPass', outputs, count: 0, warnings: ['Sin graphics/frontier_pass/bg.png'] };
    const f = (n: string) => join(dir, n);
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'frontier_pass', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    // Un trozo de un .bin (bloques guardados seguidos) a un fichero temporal para dibujarlo.
    const slice = (file: string, byteOffset: number, bytes: number, tag: string): string => {
      const out = join(tmpdir(), `pokejs_frontier_pass_${tag}.bin`);
      writeFileSync(out, readFileSync(file).subarray(byteOffset, byteOffset + bytes));
      return out;
    };
    const bgPal = pngPalette(f('bg.png'));
    const stars = [0, 1, 2, 3, 4];
    for (const s of stars) {
      const ram = new PaletteRam().load(bgPal, 0);
      ram.load(bgPal.slice((1 + s) * 16, (2 + s) * 16), 16);
      save(`bg_${s}.png`, composeTilemap({ tiles: f('bg.png'), map: f('bg.bin'), palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20 }));
      // Los cuatro bloques de 12×7 (mapa, mapa resaltado, ficha, ficha resaltada).
      ['map', 'map_hl', 'card', 'card_hl'].forEach((name, i) => {
        save(`${name}_${s}.png`, composeTilemap({ tiles: f('bg.png'), map: slice(f('small_map_and_card.bin'), i * 168, 168, `${name}_${s}`), palette: ram, mapWidth: 12, widthTiles: 12, heightTiles: 7 }));
      });
      if (s === 0) {
        save('cancel.png', composeTilemap({ tiles: f('bg.png'), map: f('cancel.bin'), palette: ram, mapWidth: 9, widthTiles: 9, heightTiles: 2 }));
        save('cancel_hl.png', composeTilemap({ tiles: f('bg.png'), map: f('cancel_highlighted.bin'), palette: ram, mapWidth: 9, widthTiles: 9, heightTiles: 2 }));
      }
    }
    // El fondo afín de 8 bits que se agranda (small_map_and_card_affine.bin: un byte por casilla, 12×7 por bloque).
    const zoomRam = new PaletteRam().load(pngPalette(f('map_and_card.png')), 0);
    ['zoom_map', 'zoom_card'].forEach((name, i) => {
      save(`${name}.png`, composeTilemap({ tiles: f('map_and_card.png'), map: slice(f('small_map_and_card_affine.bin'), i * 84, 84, name), palette: zoomRam, mapWidth: 12, widthTiles: 12, heightTiles: 7, affine: true }));
    });
    // El mapa del Frente (BG2 con map_screen.bin, la paleta del pase).
    const mapRam = new PaletteRam().load(bgPal, 0);
    save('map_screen.png', composeTilemap({ tiles: f('map_screen.png'), map: f('map_screen.bin'), palette: mapRam, mapWidth: 32, widthTiles: 30, heightTiles: 20 }));
    // Los sprites.
    save('cursor.png', spriteRgba(f('cursor.png')));
    save('map_cursor.png', spriteRgba(f('map_cursor.png')));
    save('medals_silver.png', spriteRgba(f('medals.png'), loadPalette(f('silver.pal'))));
    save('medals_gold.png', spriteRgba(f('medals.png'), loadPalette(f('gold.pal'))));
    save('heads_male.png', spriteRgba(f('map_heads.png')));
    save('heads_female.png', spriteRgba(f('map_heads.png'), loadPalette(f('map_heads_female.pal'))));
    return { name: 'frontierPass', outputs, count: outputs.length, warnings: [] };
  },
};
