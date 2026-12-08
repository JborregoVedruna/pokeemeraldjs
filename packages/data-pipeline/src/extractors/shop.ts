import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { pngPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba } from '../lib/png';

const DIR = 'graphics/shop';

/**
 * Tienda (shop.c): el fondo del menú de compra (gShopMenu_Tilemap sobre gShopMenu_Gfx, con las casillas vacías
 * transparentes para que se vea el mapa debajo, como BuyMenuCopyMenuBgToBg1TilemapBuffer) y la etiqueta MONEY
 * de la ventana de dinero (gShopMenuMoney_Gfx con gShopMenu_Pal, AddMoneyLabelObject).
 */
export const shopExtractor: Extractor = {
  name: 'shop',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const file = (n: string): string => join(ctx.source.root, DIR, n);
    if (!existsSync(file('menu.png'))) return { name: 'shop', outputs: [], count: 0, warnings: ['Sin gráficos de la tienda'] };
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'shop', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const pal = pngPalette(file('menu.png'));
    const menu = decodeIndexed(readFileSync(file('menu.png')));
    const perRow = menu.header.width / 8;
    const map = readFileSync(file('menu.bin'));
    const bg: RgbaImage = { width: 240, height: 160, rgba: new Uint8Array(240 * 160 * 4) };
    for (let ty = 0; ty < 20; ty++)
      for (let tx = 0; tx < 30; tx++) {
        const offset = (ty * 32 + tx) * 2;
        if (offset + 1 >= map.length) continue;
        const e = map.readUInt16LE(offset);
        // Las entradas 0 no se copian: ahí se ve el mapa.
        if (e === 0) continue;
        const tile = e & 0x3ff;
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 8; x++) {
            const sx = (tile % perRow) * 8 + (e & 0x400 ? 7 - x : x);
            const sy = Math.floor(tile / perRow) * 8 + (e & 0x800 ? 7 - y : y);
            const px = (menu.pixels[sy * menu.header.width + sx] ?? 0) & 0xf;
            if (px === 0) continue;
            const c = pal[px] ?? [0, 0, 0];
            bg.rgba.set([c[0], c[1], c[2], 255], ((ty * 8 + y) * 240 + tx * 8 + x) * 4);
          }
      }
    save('menu.png', bg);
    save('money_label.png', spriteRgba(file('money.png'), pal));
    return { name: 'shop', outputs, count: outputs.length, warnings: [] };
  },
};
