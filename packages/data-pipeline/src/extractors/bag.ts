import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { PaletteRam, composeTilemap, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';
import { TileSheet, renderTiles, rgbInt } from '../lib/tiles';

const DIR = 'graphics/bag';

/**
 * Mochila (item_menu.c): el fondo para él y para ella (menu.bin con gBagScreenMale/Female_Pal), el sprite de la
 * mochila (cerrada y abierta por bolsillo), la bola que gira al cambiar de bolsillo, el icono de MO, los cuadros
 * que marcan el bolsillo y los colores de los textos (sFontColorTable con la paleta 1 de la mochila).
 */
export const bagExtractor: Extractor = {
  name: 'bag',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const file = (name: string): string => join(root, DIR, name);
    if (!existsSync(file('menu.png'))) return { name: 'bag', outputs: [], count: 0, warnings: ['Sin gráficos de la mochila'] };
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'bag', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const sheet = new TileSheet(file('menu.png'));
    const texts: Record<string, unknown> = {};
    for (const gender of ['male', 'female'] as const) {
      const pal = loadPalette(file(`menu_${gender}.pal`));
      const ram = new PaletteRam().load(pal, 0);
      save(`bg_${gender}.png`, composeTilemap({ tiles: file('menu.png'), map: file('menu.bin'), palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20 }));
      // DrawPocketIndicatorSquare: el cuadro 0x17 (otro bolsillo) y 0x2B (el actual), con la paleta 1.
      const line1 = pal.slice(16, 32);
      save(`pocket_square_${gender}.png`, renderTiles(sheet, [0x17, 0x2b], 2, line1));
      const c = (i: number): number => rgbInt(line1[i] ?? [0, 0, 0]);
      // TEXT_COLOR_WHITE = 1, DARK_GRAY = 2, LIGHT_GRAY = 3, RED = 4, GREEN = 6 (de la línea 1).
      texts[gender] = { normal: { fg: c(1), shadow: c(3) }, pocketName: { fg: c(1), shadow: c(4) }, grayCursor: { fg: c(3), shadow: c(6) } };
    }
    const bagPal = loadPalette(file('bag.pal'));
    save('bag_male.png', spriteRgba(file('bag_male.png'), bagPal));
    save('bag_female.png', spriteRgba(file('bag_female.png'), bagPal));
    save('rotating_ball.png', spriteRgba(file('rotating_ball.png'), bagPal));
    // El icono de MO se pinta en la ventana de la lista (paleta 1 de la mochila).
    save('hm.png', spriteRgba(file('hm.png'), loadPalette(file('menu_male.pal')).slice(16, 32)));
    const arrows = join(root, 'graphics/interface/scroll_indicator.png');
    if (existsSync(arrows)) {
      writeBinary(join(ctx.assetsDir, 'ui', 'scroll_indicator.png'), encodeRgba(16, 32, spriteRgba(arrows).rgba));
      outputs.push(join(ctx.assetsDir, 'ui', 'scroll_indicator.png'));
    }
    void readFileSync;
    const out = join(ctx.dataDir, 'bag.json');
    writeJson(out, { colors: texts });
    outputs.push(out);
    return { name: 'bag', outputs, count: outputs.length, warnings: [] };
  },
};
