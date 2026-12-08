import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeJson } from '../lib/io';
import { loadPalette, type RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, encodeRgba, type Rgb } from '../lib/png';
import { rgbInt } from '../lib/tiles';

const DIR = 'graphics/pokedex';

/** Sprites de la interfaz (pokedex.c: anims de interface.png): casilla inicial y tamaño. */
const INTERFACE: readonly [string, number, number, number][] = [
  ['scroll_bar', 3, 8, 8], ['scroll_arrow', 1, 16, 8], ['rotating_ball', 16, 32, 32],
  ['start_button', 48, 32, 16], ['search_text', 40, 32, 16], ['select_button', 32, 32, 16], ['menu_text', 56, 32, 16],
  ['seen_text', 64, 64, 32], ['own_text', 96, 64, 32], ['hoenn_text', 160, 32, 16], ['national_text', 168, 32, 16],
  ...Array.from({ length: 10 }, (_, d) => [`hoenn_digit_${d}`, 128 + d * 2, 8, 16] as [string, number, number, number]),
  ...Array.from({ length: 10 }, (_, d) => [`national_digit_${d}`, 176 + d * 2, 8, 16] as [string, number, number, number]),
];

/** Composición de un mapa de casillas de 32 de ancho sobre una imagen (las casillas con color 0 dejan ver lo de debajo). */
const drawMap = (target: RgbaImage, tiles: { width: number; pixels: Uint8Array }, map: Buffer, palette: readonly Rgb[]): void => {
  const perRow = tiles.width / 8;
  for (let ty = 0; ty < 20; ty++)
    for (let tx = 0; tx < 30; tx++) {
      const offset = (ty * 32 + tx) * 2;
      if (offset + 1 >= map.length) continue;
      const e = map.readUInt16LE(offset);
      const tile = e & 0x3ff;
      const pal = e >> 12;
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          const sx = (tile % perRow) * 8 + ((e & 0x400) ? 7 - x : x);
          const sy = Math.floor(tile / perRow) * 8 + ((e & 0x800) ? 7 - y : y);
          const px = (tiles.pixels[sy * tiles.width + sx] ?? 0) & 0xf;
          if (px === 0) continue;
          const c = palette[pal * 16 + px] ?? [0, 0, 0];
          target.rgba.set([c[0], c[1], c[2], 255], ((ty * 8 + y) * 240 + tx * 8 + x) * 4);
        }
    }
};

/**
 * Pokédex (pokedex.c): el fondo de la lista (BG3 list_underlay y BG1 list sobre el color de fondo), los sprites de
 * la interfaz (flechas, barra, VISTOS/CAPTURADOS, sus cifras, botones START/SELECT…), la Poké Ball de capturado y
 * el color de los textos de la lista.
 */
export const pokedexScreenExtractor: Extractor = {
  name: 'pokedexScreen',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const root = ctx.source.root;
    const file = (n: string): string => join(root, DIR, n);
    if (!existsSync(file('menu.png'))) return { name: 'pokedexScreen', outputs: [], count: 0, warnings: ['Sin gráficos de la Pokédex'] };
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const out = join(ctx.assetsDir, 'pokedex', name);
      writeBinary(out, encodeRgba(img.width, img.height, img.rgba));
      outputs.push(out);
    };
    const menu = decodeIndexed(readFileSync(file('menu.png')));
    const tiles = { width: menu.header.width, pixels: menu.pixels };
    for (const dex of ['hoenn', 'national'] as const) {
      const pal = loadPalette(file(`bg_${dex}.pal`));
      const bg: RgbaImage = { width: 240, height: 160, rgba: new Uint8Array(240 * 160 * 4) };
      const back = pal[0] ?? [0, 0, 0];
      for (let i = 0; i < 240 * 160; i++) bg.rgba.set([back[0], back[1], back[2], 255], i * 4);
      drawMap(bg, tiles, readFileSync(file('list_underlay.bin')), pal);
      drawMap(bg, tiles, readFileSync(file('list.bin')), pal);
      save(`list_${dex}.png`, bg);
      // Ficha (INFO): info_screen.bin con la barra de pantallas (INFO/ÁREA/GRITO/TAMAÑO/SALIR) encima.
      const info: RgbaImage = { width: 240, height: 160, rgba: new Uint8Array(240 * 160 * 4) };
      for (let i = 0; i < 240 * 160; i++) info.rgba.set([back[0], back[1], back[2], 255], i * 4);
      drawMap(info, tiles, readFileSync(file('info_screen.bin')), pal);
      drawMap(info, tiles, readFileSync(file('screen_select_bar_main.bin')), pal);
      save(`info_${dex}.png`, info);
    }
    // Interfaz: cada imagen se arma con sus casillas seguidas (memoria de sprites en 1D).
    const pal = loadPalette(file('bg_hoenn.pal'));
    const iface = decodeIndexed(readFileSync(file('interface.png')));
    const tile = (t: number, x: number, y: number): number => {
      const perRow = iface.header.width / 8;
      return (iface.pixels[(Math.floor(t / perRow) * 8 + y) * iface.header.width + (t % perRow) * 8 + x] ?? 0) & 0xf;
    };
    for (const [name, start, w, h] of INTERFACE) {
      const img: RgbaImage = { width: w, height: h, rgba: new Uint8Array(w * h * 4) };
      const cols = w / 8;
      for (let k = 0; k < (w / 8) * (h / 8); k++)
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 8; x++) {
            const px = tile(start + k, x, y);
            if (px === 0) continue;
            const c = pal[px] ?? [0, 0, 0];
            img.rgba.set([c[0], c[1], c[2], 255], ((Math.floor(k / cols) * 8 + y) * w + (k % cols) * 8 + x) * 4);
          }
      save(`${name}.png`, img);
    }
    // Poké Ball de capturado (sCaughtBall_Gfx, 8×16) con la paleta de la ventana (línea 0).
    const ball = decodeIndexed(readFileSync(file('caught_ball.png')));
    const ballImg: RgbaImage = { width: 8, height: 16, rgba: new Uint8Array(8 * 16 * 4) };
    for (let i = 0; i < 128; i++) {
      const px = (ball.pixels[i] ?? 0) & 0xf;
      if (px) ballImg.rgba.set([...(pal[px] ?? [0, 0, 0]), 255], i * 4);
    }
    save('caught_ball.png', ballImg);
    const out = join(ctx.dataDir, 'pokedex_screen.json');
    // PrintMonDexNum/PrintMonName: TEXT_DYNAMIC_COLOR_6 (15) con sombra LIGHT_GRAY (3).
    writeJson(out, { listText: { fg: rgbInt(pal[15] ?? [0, 0, 0]), shadow: rgbInt(pal[3] ?? [0, 0, 0]) } });
    outputs.push(out);
    return { name: 'pokedexScreen', outputs, count: outputs.length, warnings: [] };
  },
};
