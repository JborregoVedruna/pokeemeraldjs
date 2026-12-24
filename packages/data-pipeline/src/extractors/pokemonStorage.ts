import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba, type Rgb } from '../lib/png';
import { rgbInt } from '../lib/tiles';

const DIR = 'graphics/pokemon_storage';
/** Orden de WALLPAPER_* (src/data/wallpapers.h). */
const WALLPAPERS = ['forest', 'city', 'desert', 'savanna', 'crag', 'volcano', 'snow', 'cave', 'beach', 'seafloor', 'river', 'sky', 'polkadot', 'pokecenter', 'machine', 'plain'] as const;

type Sheet = { width: number; pixels: Uint8Array };
/** Lee una hoja por los números de sus colores. */
const sheetOf = (file: string): Sheet => {
  const { header, pixels } = decodeIndexed(readFileSync(file));
  return { width: header.width, pixels };
};

/** Dibuja un tilemap (anchura `stride` casillas) con una función de color por paleta. */
const drawMap = (img: RgbaImage, tiles: (tile: number) => { sheet: Sheet; index: number } | null, map: Buffer, stride: number, cols: number, rows: number,
  color: (pal: number, px: number) => Rgb | null, dx = 0, dy = 0): void => {
  for (let ty = 0; ty < rows; ty++)
    for (let tx = 0; tx < cols; tx++) {
      const o = (ty * stride + tx) * 2;
      if (o + 1 >= map.length) continue;
      const e = map.readUInt16LE(o);
      const t = tiles(e & 0x3ff);
      if (!t) continue;
      const per = t.sheet.width / 8;
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          const sx = (t.index % per) * 8 + (e & 0x400 ? 7 - x : x);
          const sy = Math.floor(t.index / per) * 8 + (e & 0x800 ? 7 - y : y);
          const px = (t.sheet.pixels[sy * t.sheet.width + sx] ?? 0) & 0xf;
          if (!px) continue;
          const c = color(e >> 12, px);
          if (!c) continue;
          const X = dx + tx * 8 + x;
          const Y = dy + ty * 8 + y;
          if (X < 0 || Y < 0 || X >= img.width || Y >= img.height) continue;
          img.rgba.set([c[0], c[1], c[2], 255], (Y * img.width + X) * 4);
        }
    }
};

/** Una imagen transparente de ese tamaño. */
const blank = (w: number, h: number): RgbaImage => ({ width: w, height: h, rgba: new Uint8Array(w * h * 4) });

/**
 * Sistema de almacenamiento de Pokémon (pokemon_storage_system.c): el fondo que se desplaza (BG3), el menú de la
 * izquierda y los botones (BG1, display_menu.bin), el panel del equipo (party_menu.bin) y sus casillas, el botón de
 * cerrar, la mano y su sombra, las flechas de la caja, el selector de cajas y los 16 fondos de caja (20×18 casillas
 * con su marco y su fondo). storage.json lleva los colores de los textos.
 */
export const pokemonStorageExtractor: Extractor = {
  name: 'pokemonStorage',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const file = (n: string): string => join(root, DIR, n);
    if (!existsSync(file('menu.png'))) return { name: 'pokemonStorage', outputs: [], count: 0, warnings: ['Sin gráficos del PC'] };
    const outputs: string[] = [];
    const warnings: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'storage', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };

    // Paletas de BG (InitPalettesAndSprites e InitSupplementalTilemaps).
    const bgPal: Rgb[][] = [];
    bgPal[0] = loadPalette(file('interface.pal'));
    bgPal[1] = loadPalette(file('party_menu.pal'));
    bgPal[2] = loadPalette(file('pkmn_data_gray.pal'));
    bgPal[3] = loadPalette(file('scrolling_bg.pal'));
    bgPal[15] = loadPalette(file('text_windows.pal'));
    const bgColor = (pal: number, px: number): Rgb | null => bgPal[pal]?.[px] ?? null;

    // Fondo que se desplaza: 32×32 casillas (se repite).
    const scroll = sheetOf(file('scrolling_bg.png'));
    const scrollImg = blank(256, 256);
    drawMap(scrollImg, (t) => ({ sheet: scroll, index: t }), readFileSync(file('scrolling_bg.bin')), 32, 32, 32, (_p, px) => bgPal[3]?.[px] ?? null);
    save('scrolling_bg.png', scrollImg);
    const moveItemsPal = loadPalette(file('scrolling_bg_move_items.pal'));
    const scrollItems = blank(256, 256);
    drawMap(scrollItems, (t) => ({ sheet: scroll, index: t }), readFileSync(file('scrolling_bg.bin')), 32, 32, 32, (_p, px) => moveItemsPal[px] ?? null);
    save('scrolling_bg_items.png', scrollItems);

    // Menú (BG1): gStorageSystemMenu_Gfx con display_menu.bin.
    const menu = sheetOf(file('menu.png'));
    // El menú se carga detrás de las 256 casillas de las ventanas: el tilemap cuenta desde 0x100.
    const menuTile = (t: number) => (t >= 0x100 ? { sheet: menu, index: t - 0x100 } : null);
    const display = blank(240, 160);
    drawMap(display, menuTile, readFileSync(file('display_menu.bin')), 32, 30, 20, bgColor);
    save('display_menu.png', display);
    // "DATOS PKMN" en color (pkmn_data.bin, 8×4: arriba en color y abajo en gris).
    const data = blank(64, 16);
    drawMap(data, menuTile, readFileSync(file('pkmn_data.bin')), 8, 8, 2, bgColor);
    save('pkmn_data.png', data);
    // Panel del equipo (12×22) y casillas (llena/vacía, 4×3) y el botón de cerrar caja (9×4, dos estados de 9×2).
    const party = blank(96, 176);
    drawMap(party, menuTile, readFileSync(file('party_menu.bin')), 12, 12, 22, bgColor);
    save('party_menu.png', party);
    for (const name of ['party_slot_filled', 'party_slot_empty']) {
      const img = blank(32, 24);
      drawMap(img, menuTile, readFileSync(file(`${name}.bin`)), 4, 4, 3, bgColor);
      save(`${name}.png`, img);
    }
    const close = blank(72, 32);
    drawMap(close, menuTile, readFileSync(file('close_box_button.bin')), 9, 9, 4, bgColor);
    save('close_box_button.png', close);

    // Sprites: la mano (4 fotogramas de 32×32) y su sombra, y las flechas, con la paleta de waveform (PALTAG_MISC_2).
    const misc2 = loadPalette(file('waveform.png'));
    save('hand_cursor.png', spriteRgba(file('hand_cursor.png'), misc2));
    save('hand_cursor_shadow.png', spriteRgba(file('hand_cursor_shadow.png'), misc2));
    save('arrow.png', spriteRgba(file('arrow.png'), misc2));
    // Selector de cajas (con la paleta de la mano, PALTAG_MISC_1).
    const misc1 = loadPalette(file('hand_cursor.png'));
    const popup = loadPalette(file('box_selection_popup.pal'));
    save('box_selection_center.png', spriteRgba(file('box_selection_popup_center.png'), popup));
    save('box_selection_sides.png', spriteRgba(file('box_selection_popup_sides.png'), popup));
    // La mano amarilla: la de actuar sin menú (SELECT).
    save('hand_cursor_auto.png', spriteRgba(file('hand_cursor.png'), misc1));

    // Fondos de caja: tiles = frame (con -num_tiles) + bg; paleta 1 del tilemap = la del marco, 2 = la del fondo.
    const rules = readFileSync(join(root, 'graphics_file_rules.mk'), 'utf8');
    WALLPAPERS.forEach((name, id) => {
      const dir = join(root, DIR, 'wallpapers', name);
      if (!existsSync(join(dir, 'tilemap.bin'))) {
        warnings.push(`Sin fondo ${name}`);
        return;
      }
      const frame = sheetOf(join(dir, 'frame.png'));
      const bg = sheetOf(join(dir, 'bg.png'));
      const m = new RegExp(`WALLPAPERGFXDIR\\)/${name}/frame\\.4bpp:[^\\n]*\\n\\t[^\\n]*-num_tiles (\\d+)`).exec(rules);
      const frameTiles = m ? Number(m[1]) : (frame.width / 8) * (frame.pixels.length / frame.width / 8);
      const framePal = loadPalette(join(dir, 'frame.png'));
      const bgPalette = loadPalette(join(dir, 'bg.png'));
      const img = blank(160, 144);
      drawMap(img, (t) => (t < frameTiles ? { sheet: frame, index: t } : { sheet: bg, index: t - frameTiles }), readFileSync(join(dir, 'tilemap.bin')), 20, 20, 18,
        (p, px) => (p === 1 ? framePal[px] : p === 2 ? bgPalette[px] : framePal[px]) ?? null);
      save(`wallpaper_${id}.png`, img);
    });

    const text = bgPal[15] ?? [];
    const out = join(ctx.dataDir, 'storage.json');
    writeJson(out, {
      // Ventana de mensajes (paleta 15): letra 2? no; la del original DARK_GRAY sobre blanco: 1 fondo, 2 letra, 3 sombra.
      message: { fill: rgbInt(text[1] ?? [255, 255, 255]), fg: rgbInt(text[2] ?? [0, 0, 0]), shadow: rgbInt(text[3] ?? [200, 200, 200]) },
      // Datos del Pokémon (WIN_DISPLAY_INFO, paleta 3 del fondo que se desplaza): 1 fondo, 2 letra, 3 sombra.
      display: { fill: rgbInt(bgPal[3]?.[1] ?? [255, 255, 255]), fg: rgbInt(bgPal[3]?.[2] ?? [0, 0, 0]), shadow: rgbInt(bgPal[3]?.[3] ?? [200, 200, 200]) },
      // Título de la caja (sBoxTitleColors: sombra RGB(7,7,7) y letra blanca).
      title: { fg: 0xffffff, shadow: rgbInt([57, 57, 57]) },
    });
    outputs.push(out);
    return { name: 'pokemonStorage', outputs, count: outputs.length, warnings };
  },
};
