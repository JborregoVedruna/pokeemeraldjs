import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { PaletteRam, composeTilemap, loadPalette, pngPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';

/**
 * Las pantallas de alquiler y cambio de la Fábrica Batalla (battle_factory_screen.c), en `assets/factory/`:
 * - `menu.png`: el fondo (BG1, gFrontierFactoryMenu con sus dos paletas), 240×160;
 * - `mon_pic_bg.png`: el marco del Pokémon (sMonPicBg_Tilemap, 8×8 casillas, paleta 2) y `mon_pic_bg_anim.png`, el que
 *   se abre y se cierra (sprite con la misma paleta);
 * - `ball_gray.png` / `ball_selected.png`: las Poké Balls (gPokeballSelection_Gfx de starter_choose, 32×32 por fotograma)
 *   con sPokeballGray_Pal y sPokeballSelected_Pal;
 * - la flecha, los resaltes del menú y los botones de la pantalla de cambio, con sInterface_Pal.
 */
export const factoryScreenExtractor: Extractor = {
  name: 'factoryScreen',
  games: ['emerald'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const dir = join(root, 'graphics/battle_frontier/factory_screen');
    const outputs: string[] = [];
    if (!existsSync(join(dir, 'menu.png'))) return { name: 'factoryScreen', outputs, count: 0, warnings: ['Sin graphics/battle_frontier/factory_screen'] };
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'factory', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const f = (name: string) => join(dir, name);
    // LoadPalette(gFrontierFactoryMenu_Pal, 0, 2 paletas) y sMonPicBg_Pal en la 2.
    const ram = new PaletteRam().load(pngPalette(f('menu.png')).slice(0, 32), 0).load(pngPalette(f('mon_pic_bg.png')).slice(0, 16), 32);
    save('menu.png', composeTilemap({ tiles: f('menu.png'), map: f('menu.bin'), palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20 }));
    save('mon_pic_bg.png', composeTilemap({ tiles: f('mon_pic_bg.png'), map: f('mon_pic_bg.bin'), palette: ram, mapWidth: 8, widthTiles: 8, heightTiles: 8, transparentZero: true }));
    save('mon_pic_bg_anim.png', spriteRgba(f('mon_pic_bg_anim.png'), pngPalette(f('mon_pic_bg.png'))));
    const balls = join(root, 'graphics/starter_choose/pokeball_selection.png');
    save('ball_gray.png', spriteRgba(balls, loadPalette(f('pokeball_gray.pal'))));
    save('ball_selected.png', spriteRgba(balls, loadPalette(f('pokeball_selected.pal'))));
    const ui = loadPalette(f('interface.pal'));
    for (const name of ['arrow', 'menu_highlight_left', 'menu_highlight_right', 'action_box_left', 'action_box_right', 'action_highlight_left', 'action_highlight_middle', 'action_highlight_right']) {
      save(`${name}.png`, spriteRgba(f(`${name}.png`), ui));
    }
    return { name: 'factoryScreen', outputs, count: outputs.length, warnings: [] };
  },
};
