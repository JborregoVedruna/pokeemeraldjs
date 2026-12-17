import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary } from '../lib/io';
import { PaletteRam, composeTilemap, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { encodeRgba } from '../lib/png';
import { TileSheet, renderTiles, rgb555 } from '../lib/tiles';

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
    // Pantalla de dar un Pokécubo (use_pokeblock.c): el fondo del gráfico (BG1: graph.png en la casilla 640 con la
    // paleta 2, y la ventana de la naturaleza, que el original copia de nature.pal usada como tilemap en 0,13 de
    // 12×4), los datos del gráfico (BG2: graph_data.bin con la paleta 3 de graph_data.pal) y el marco del Pokémon
    // (BG3: mon_frame con mon_frame_pal.bin en la paleta 13).
    const use = (n: string): string => join(root, DIR, 'use_screen', n);
    if (existsSync(use('graph.png'))) {
      const graphPal = loadPalette(use('graph.png'));
      const dataPal = loadPalette(join(root, 'graphics/pokenav/condition/graph_data.pal'));
      const textPal = loadPalette(join(root, 'graphics/pokenav/condition/text.pal'));
      const ram = new PaletteRam().load(graphPal, 2 * 16).load(dataPal, 3 * 16).load(textPal, 15 * 16);
      // nature.pal: 48 colores que en realidad son entradas de tilemap (BGR555).
      const natureEntries = readFileSync(use('nature.pal'), 'utf8').split(/\r?\n/).slice(3).filter((l) => l.trim()).map((l) => {
        const [r = 0, g = 0, b = 0] = l.trim().split(/\s+/).map(Number);
        return (r >> 3) | ((g >> 3) << 5) | ((b >> 3) << 10);
      });
      const graphMap = Buffer.from(readFileSync(use('graph.bin')));
      natureEntries.forEach((entry, i) => graphMap.writeUInt16LE(entry, ((13 + Math.floor(i / 12)) * 32 + (i % 12)) * 2));
      const tmp = join(ctx.assetsDir, 'pokeblock', '.graph_patched.bin');
      writeBinary(tmp, graphMap);
      save('use_graph.png', composeTilemap({ tiles: use('graph.png'), map: tmp, palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20, tileBase: 640, transparentZero: true }));
      rmSync(tmp);
      save('use_graph_data.png', composeTilemap({ tiles: use('graph.png'), map: use('graph_data.bin'), palette: ram, mapWidth: 32, widthTiles: 30, heightTiles: 20, tileBase: 640, transparentZero: true }));
      const frameRam = new PaletteRam();
      const framePal = readFileSync(use('mon_frame_pal.bin'));
      const frameColors = Array.from({ length: 16 }, (_, i) => rgb555(framePal.readUInt16LE(i * 2)));
      frameRam.load(frameColors, 13 * 16);
      save('use_mon_frame.png', composeTilemap({ tiles: use('mon_frame.png'), map: use('mon_frame.bin'), palette: frameRam, mapWidth: 32, widthTiles: 30, heightTiles: 20, transparentZero: true }));
      save('use_condition.png', spriteRgba(use('condition.png')));
      save('use_updown.png', spriteRgba(use('updown.png')));
      // Iconos de la lista (LoadConditionSelectionIcons): la Poké Ball de cada Pokémon (dos imágenes: normal y
      // elegida), el hueco vacío y CANCEL, con cancel.pal (la línea 0 para las bolas y la 1 para CANCEL).
      const cond = (n: string): string => join(root, 'graphics/pokenav/condition', n);
      const cancelPal = loadPalette(cond('cancel.pal'));
      save('cond_pokeball.png', spriteRgba(cond('pokeball.png'), cancelPal.slice(0, 16)));
      save('cond_placeholder.png', spriteRgba(cond('pokeball_placeholder.png'), cancelPal.slice(0, 16)));
      save('cond_cancel.png', spriteRgba(cond('cancel.png'), cancelPal.slice(16, 32)));
      // Escena de comer (pokeblock_feed.c): las casillas del entorno "edificio" con feeding_bg.bin y la paleta de
      // la Frontera Batalla en las líneas 2–4.
      const building = join(root, 'graphics/battle_environment/building/tiles.png');
      const frontier = join(root, 'graphics/battle_environment/stadium/battle_frontier.pal');
      if (existsSync(building) && existsSync(frontier) && existsSync(join(root, DIR, 'feeding_bg.bin'))) {
        save('feeding_bg.png', composeTilemap({ tiles: building, map: join(root, DIR, 'feeding_bg.bin'), palette: new PaletteRam().load(loadPalette(frontier), 2 * 16), mapWidth: 32, widthTiles: 30, heightTiles: 20 }));
      }
      const sparkle = join(root, 'graphics/pokenav/condition/sparkle.png');
      if (existsSync(sparkle)) save('sparkle.png', spriteRgba(sparkle));
    }
    return { name: 'pokeblock', outputs, count: outputs.length, warnings: [] };
  },
};
