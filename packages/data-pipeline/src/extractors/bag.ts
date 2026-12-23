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
      // SwitchBagPocket: la lista se borra con la casilla 11 y vuelve fila a fila con la 17.
      save(`list_row_${gender}.png`, renderTiles(sheet, [11, 17], 2, pal.slice(0, 16)));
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
    // Mochila de la Pirámide (battle_pyramid_bag.c): el mismo dibujo con su mapa y su paleta, y su mochila con dos colores
    // (LoadPyramidBagPalette: el modo de nivel).
    const pyramidPal = loadPalette(file('menu_pyramid.pal'));
    save('bg_pyramid.png', composeTilemap({ tiles: file('menu.png'), map: file('menu_pyramid.bin'), palette: new PaletteRam().load(pyramidPal, 0), mapWidth: 32, widthTiles: 30, heightTiles: 20 }));
    const pyramidBagPal = loadPalette(file('bag_pyramid.pal'));
    [0, 1].forEach((lvl) => save(`bag_pyramid_${lvl}.png`, spriteRgba(file('bag_pyramid.png'), pyramidBagPal.slice(lvl * 16, lvl * 16 + 16))));
    // La línea que marca dónde va el objeto que se mueve (gSwapLineGfx): la punta y el trazo, de 16×16.
    save('swap_line.png', spriteRgba(join(root, 'graphics/interface/swap_line.png')));
    // Los datos de la MT elegida (sMenuInfoIcons con gMenuInfoElements2_Pal): los rótulos y los tipos.
    const info = spriteRgba(join(root, 'graphics/interface/menu_info.png'), loadPalette(join(root, 'graphics/interface/menu_info2.pal')));
    const icons = new Map([...ctx.source.read('src/menu.c').matchAll(/\[(\w+?)(?: \+ 1)?\]\s*=\s*\{\s*(\d+),\s*(\d+),\s*(0x[0-9A-F]+)\s*\}/gi)].map((m) => [m[1] ?? '', { w: Number(m[2]), h: Number(m[3]), tile: Number(m[4]) }]));
    const strip = (names: readonly string[], width: number): RgbaImage => {
      const rgba = new Uint8Array(width * 12 * names.length * 4);
      names.forEach((n, i) => {
        const icon = icons.get(n);
        if (!icon) return;
        for (let y = 0; y < icon.h; y++) {
          const from = (((icon.tile >> 4) * 8 + y) * info.width + (icon.tile & 15) * 8) * 4;
          rgba.set(info.rgba.subarray(from, from + Math.min(width, icon.w) * 4), (i * 12 + y) * width * 4);
        }
      });
      return { width, height: 12 * names.length, rgba };
    };
    save('info_labels.png', strip(['MENU_INFO_ICON_TYPE', 'MENU_INFO_ICON_POWER', 'MENU_INFO_ICON_ACCURACY', 'MENU_INFO_ICON_PP'], 42));
    const typeNames = [...icons.keys()].filter((k) => k.startsWith('TYPE_'));
    save('info_types.png', strip(typeNames, 32));
    // COLORID_TMHM_INFO: TEXT_DYNAMIC_COLOR_5 sobre TEXT_DYNAMIC_COLOR_1 de la misma paleta.
    const infoPal = loadPalette(join(root, 'graphics/interface/menu_info2.pal'));
    const infoColors = { fg: rgbInt(infoPal[0xe] ?? [0, 0, 0]), shadow: rgbInt(infoPal[0xa] ?? [0, 0, 0]) };
    const arrows = join(root, 'graphics/interface/scroll_indicator.png');
    if (existsSync(arrows)) {
      writeBinary(join(ctx.assetsDir, 'ui', 'scroll_indicator.png'), encodeRgba(16, 32, spriteRgba(arrows).rgba));
      outputs.push(join(ctx.assetsDir, 'ui', 'scroll_indicator.png'));
    }
    void readFileSync;
    const out = join(ctx.dataDir, 'bag.json');
    writeJson(out, { colors: texts, info: { types: typeNames.map((t) => t.slice(5).toLowerCase()), colors: infoColors } });
    outputs.push(out);
    return { name: 'bag', outputs, count: outputs.length, warnings: [] };
  },
};
