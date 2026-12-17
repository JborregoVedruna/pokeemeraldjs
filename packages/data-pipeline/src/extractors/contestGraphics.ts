import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { PaletteRam, composeTilemap, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';

const DIR = 'graphics/contest';

/**
 * Concursos (contest.c, SetupContestGraphics): la interfaz (BG2: interface.png + interface.bin, las dos pantallas:
 * la del concurso y la de describir movimientos) y el público (BG3: audience.png en la casilla 256 + audience.bin),
 * todo con la paleta de interface.png; y los sprites (juez, símbolos del juez, medidor de aplausos, turno siguiente,
 * corazones, caras del público) con la suya. También la pantalla de resultados (results_screen).
 */
export const contestGraphicsExtractor: Extractor = {
  name: 'contestGraphics',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const file = (name: string): string => join(root, DIR, name);
    if (!existsSync(file('interface.png'))) return { name: 'contestGraphics', outputs: [], count: 0, warnings: ['Sin gráficos de concursos'] };
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'contest', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const ram = new PaletteRam().load(loadPalette(file('interface.png')), 0);
    save('interface.png', composeTilemap({ tiles: file('interface.png'), map: file('interface.bin'), palette: ram, mapWidth: 32, widthTiles: 32, heightTiles: 64, transparentZero: true }));
    save('audience.png', composeTilemap({ tiles: file('audience.png'), map: file('audience.bin'), palette: ram, mapWidth: 32, widthTiles: 32, heightTiles: 32, tileBase: 256 }));
    if (existsSync(file('curtain.bin'))) save('curtain.png', composeTilemap({ tiles: file('interface.png'), map: file('curtain.bin'), palette: ram, mapWidth: 32, widthTiles: 32, heightTiles: 32, transparentZero: true }));
    for (const name of ['judge', 'judge_symbols', 'applause', 'applause_meter', 'nextturn', 'nextturn_numbers', 'nextturn_random', 'slider_heart', 'faces']) {
      if (existsSync(file(`${name}.png`))) save(`${name}.png`, spriteRgba(file(`${name}.png`)));
    }
    // Resultados (contest_util.c): tiles.png con sus tilemaps.
    const results = (n: string): string => join(root, DIR, 'results_screen', n);
    if (existsSync(results('tiles.png'))) {
      const rram = new PaletteRam().load(loadPalette(results('tiles.png')), 0);
      for (const bin of readdirSync(join(root, DIR, 'results_screen')).filter((n) => n.endsWith('.bin'))) {
        save(`results_${bin.replace('.bin', '')}.png`, composeTilemap({ tiles: results('tiles.png'), map: results(bin), palette: rram, mapWidth: 32, transparentZero: true }));
      }
    }
    return { name: 'contestGraphics', outputs, count: outputs.length, warnings: [] };
  },
};
