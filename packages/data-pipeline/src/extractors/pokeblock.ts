import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { PaletteRam, composeTilemap, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';
import { TileSheet, renderTiles } from '../lib/tiles';

const DIR = 'graphics/pokeblock';

/**
 * Estuche de Pokécubos (pokeblock.c): el fondo (menu.png + menu.bin con las 6 paletas de menu.pal), el estuche
 * (device.png, el sprite de 64×64 que se agita), las casillas que marcan la fila (tile 0x5 con la paleta 0, 1 azul
 * o 2 roja), el icono de cada sabor (tiles 0x17/0x18 con la paleta del sabor), la casilla vacía (0xF), la línea de
 * intercambio (swap_line.png) y el Pokécubo (pokeblock.png) de cada color, para lanzarlo y dárselo a un Pokémon.
 */
export const pokeblockExtractor: Extractor = {
  name: 'pokeblock',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const file = (name: string): string => join(root, DIR, name);
    if (!existsSync(file('menu.png'))) return { name: 'pokeblock', outputs: [], count: 0, warnings: ['Sin gráficos del Estuche de Pokécubos'] };
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'pokeblock', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const pal = loadPalette(file('menu.pal'));
    const ram = new PaletteRam().load(pal, 0);
    save('menu_bg.png', composeTilemap({ tiles: file('menu.png'), map: file('menu.bin'), palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20 }));
    const sheet = new TileSheet(file('menu.png'));
    const line = (n: number) => pal.slice(n * 16, n * 16 + 16);
    // TILE_HIGHLIGHT_NONE / BLUE / RED: la casilla 0x5 con la paleta 0, 1 o 2.
    for (const [name, n] of [['highlight_none', 0], ['highlight_blue', 1], ['highlight_red', 2]] as const) save(`${name}.png`, renderTiles(sheet, [0x5], 1, line(n)));
    // Icono de cada sabor (picante, seco, dulce, amargo, ácido): (i << 12) + 0x17 y 0x18, una debajo de otra.
    for (let i = 0; i < 5; i++) save(`flavor_${i}.png`, renderTiles(sheet, [0x17, 0x18], 1, line(i)));
    save('flavor_none.png', renderTiles(sheet, [0xf, 0xf], 1, line(0)));
    save('case.png', spriteRgba(file('device.png')));
    const swap = join(root, 'graphics/interface/swap_line.png');
    if (existsSync(swap)) save('swap_line.png', spriteRgba(swap));
    // gPokeblock_Gfx con la paleta de cada color (gPokeblocksPals: red.pal, blue.pal…), por PBLOCK_CLR_*.
    const colors = ['red', 'blue', 'pink', 'green', 'yellow', 'purple', 'indigo', 'brown', 'liteblue', 'olive', 'gray', 'black', 'white', 'gold'];
    colors.forEach((c, i) => {
      if (existsSync(file(`${c}.pal`))) save(`pokeblock_${i + 1}.png`, spriteRgba(file('pokeblock.png'), loadPalette(file(`${c}.pal`))));
    });
    return { name: 'pokeblock', outputs, count: outputs.length, warnings: [] };
  },
};
