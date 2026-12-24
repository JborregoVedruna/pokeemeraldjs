import { readFileSync } from 'node:fs';
import type { RgbaImage } from '../lib/gbaGraphics';
import { decodeIndexed, type Rgb } from '../lib/png';

export type InterfaceSprite = readonly [name: string, start: number, width: number, height: number];
/** Sprites de la interfaz (pokedex.c: anims de interface.png): casilla inicial y tamaño. */
export const INTERFACE: readonly InterfaceSprite[] = [
  ['menu_cursor', 4, 8, 16], ['scroll_bar', 3, 8, 8], ['scroll_arrow', 1, 16, 8], ['rotating_ball', 16, 32, 32],
  ['start_button', 48, 32, 16], ['search_text', 40, 32, 16], ['select_button', 32, 32, 16], ['menu_text', 56, 32, 16],
  ['seen_text', 64, 64, 32], ['own_text', 96, 64, 32], ['regional_text', 160, 32, 16], ['national_text', 168, 32, 16],
  ...Array.from({ length: 10 }, (_, d) => [`regional_digit_${d}`, 128 + d * 2, 8, 16] as [string, number, number, number]),
  ...Array.from({ length: 10 }, (_, d) => [`national_digit_${d}`, 176 + d * 2, 8, 16] as [string, number, number, number]),
];

/** Una hoja de casillas de 8×8 con sus colores por número. */
export type Tiles = { readonly width: number; readonly pixels: Uint8Array };

/** Lee una hoja de casillas. */
export const readTiles = (file: string): Tiles => {
  const { header, pixels } = decodeIndexed(readFileSync(file));
  return { width: header.width, pixels };
};

/** Una imagen de ese tamaño, transparente o de un color. */
export const blank = (width: number, height: number, color?: Rgb): RgbaImage => {
  const rgba = new Uint8Array(width * height * 4);
  if (color) for (let i = 0; i < width * height; i++) rgba.set([color[0], color[1], color[2], 255], i * 4);
  return { width, height, rgba };
};

/** Un mapa de casillas de 32 de ancho sobre una imagen (el color 0 deja ver lo de debajo). */
export const drawMap = (target: RgbaImage, tiles: Tiles, map: Buffer, palette: readonly Rgb[]): void => {
  const perRow = tiles.width / 8;
  for (let ty = 0; ty < target.height / 8; ty++)
    for (let tx = 0; tx < target.width / 8; tx++) {
      const offset = (ty * 32 + tx) * 2;
      if (offset + 1 >= map.length) continue;
      const e = map.readUInt16LE(offset);
      const tile = e & 0x3ff;
      const pal = e >> 12;
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          const sx = (tile % perRow) * 8 + (e & 0x400 ? 7 - x : x);
          const sy = Math.floor(tile / perRow) * 8 + (e & 0x800 ? 7 - y : y);
          const px = (tiles.pixels[sy * tiles.width + sx] ?? 0) & 0xf;
          if (px === 0) continue;
          const c = palette[pal * 16 + px] ?? [0, 0, 0];
          target.rgba.set([c[0], c[1], c[2], 255], ((ty * 8 + y) * target.width + tx * 8 + x) * 4);
        }
    }
};

/** El mapa con la paleta cambiada en las casillas que diga `palette` (null: la suya). */
export const repaint = (map: Buffer, palette: (x: number, y: number) => number | null): Buffer => {
  const out = Buffer.from(map);
  for (let i = 0; i * 2 + 1 < out.length; i++) {
    const p = palette(i % 32, Math.floor(i / 32));
    if (p !== null) out.writeUInt16LE((out.readUInt16LE(i * 2) & 0xfff) | (p << 12), i * 2);
  }
  return out;
};

/** Un sprite de la interfaz: se arma con sus casillas seguidas (memoria de sprites en 1D). */
export const interfaceSprite = (sheet: Tiles, [, start, w, h]: InterfaceSprite, palette: readonly Rgb[]): RgbaImage => {
  const img = blank(w, h);
  const cols = w / 8;
  const strip = Buffer.alloc(32 * (h / 8) * 2);
  for (let k = 0; k < cols * (h / 8); k++) strip.writeUInt16LE(start + k, (Math.floor(k / cols) * 32 + (k % cols)) * 2);
  drawMap(img, sheet, strip, palette);
  return img;
};
