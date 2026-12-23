import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { loadPalette } from '../lib/gbaGraphics';
import { encodeSheet, readSheet, type Sheet } from '../lib/indexedLayers';
import { writeBinary } from '../lib/io';

/** `count` casillas seguidas de una hoja de una fila, en filas de `cols`. */
const tiles = (sheet: Sheet, first: number, count: number, cols: number): Sheet => {
  const width = cols * 8;
  const height = Math.ceil(count / cols) * 8;
  const pixels = new Uint8Array(width * height);
  for (let i = 0; i < count; i++)
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) pixels[(Math.floor(i / cols) * 8 + y) * width + (i % cols) * 8 + x] = sheet.pixels[y * sheet.width + (first + i) * 8 + x] ?? 0;
  return { width, height, pixels };
};

/**
 * Marcas de los Pokémon (mon_markings.c): las 16 combinaciones (32×8, una debajo de otra) con la paleta de cada pantalla
 * (PC, ficha y POKéNAV) y las piezas del menú: cada marca apagada y encendida, el cursor y OK/CANCEL.
 */
export const monMarkingsExtractor: Extractor = {
  name: 'monMarkings',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const file = (n: string): string => join(ctx.source.root, 'graphics', n);
    if (!existsSync(file('interface/mon_markings.png'))) return { name: 'monMarkings', outputs: [], count: 0, warnings: ['Sin marcas'] };
    const outputs: string[] = [];
    const save = (name: string, data: Buffer | Uint8Array): void => {
      const out = join(ctx.assetsDir, 'markings', `${name}.png`);
      writeBinary(out, data);
      outputs.push(out);
    };
    const combos = readSheet(file('interface/mon_markings.png'));
    for (const [name, pal] of [['storage', 'interface/mon_markings.png'], ['summary', 'summary_screen/markings.pal'], ['pokenav', 'pokenav/condition/mon_markings.pal']] as const) save(name, encodeSheet(combos, loadPalette(file(pal))));
    const menu = readSheet(file('interface/mon_markings_menu.png'));
    const menuPal = loadPalette(file('interface/mon_markings_menu.png'));
    save('menu_icons', encodeSheet(tiles(menu, 0, 9, 9), menuPal));
    save('menu_text', encodeSheet(tiles(menu, 9, 16, 4), menuPal));
    return { name: 'monMarkings', outputs, count: outputs.length, warnings: [] };
  },
};
