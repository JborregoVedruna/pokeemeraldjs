import { readFileSync } from 'node:fs';
import { decodeIndexed, encodeRgba } from './png';

/**
 * Capas cuyo color cambia en el juego: PNG con el índice de color en el rojo (índice × 16; el 0, transparente) para que
 * se les ponga la paleta de cada momento.
 */
export type Sheet = { readonly width: number; readonly height: number; readonly pixels: Uint8Array };

/** Una hoja 4bpp. gbagfx da la vuelta a las que están en escala de grises: el blanco es el color 0. */
export const readSheet = (file: string): Sheet => {
  const { header, pixels } = decodeIndexed(readFileSync(file));
  return { width: header.width, height: header.height, pixels: pixels.map((p) => (header.colorType === 0 ? 15 - (p & 0xf) : p & 0xf)) };
};

/** Un tilemap de `cols` casillas de ancho; `tileBase`, la casilla donde se carga la hoja. */
export const composeSheet = (tiles: Sheet, map: Buffer, cols: number, rows: number, tileBase = 0): Sheet => {
  const pixels = new Uint8Array(cols * rows * 64);
  const per = tiles.width / 8;
  for (let i = 0; i < cols * rows && i * 2 + 1 < map.length; i++) {
    const e = map.readUInt16LE(i * 2);
    const t = (e & 0x3ff) - tileBase;
    if (t < 0) continue;
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const sx = (t % per) * 8 + (e & 0x400 ? 7 - x : x);
        const sy = Math.floor(t / per) * 8 + (e & 0x800 ? 7 - y : y);
        pixels[(Math.floor(i / cols) * 8 + y) * cols * 8 + (i % cols) * 8 + x] = tiles.pixels[sy * tiles.width + sx] ?? 0;
      }
  }
  return { width: cols * 8, height: rows * 8, pixels };
};

/** PNG con el índice en el rojo o, con `palette` ([r, g, b] por color), ya coloreado. */
export const encodeSheet = ({ width, height, pixels }: Sheet, palette?: readonly (readonly number[])[]): Buffer | Uint8Array => {
  const rgba = new Uint8Array(width * height * 4);
  pixels.forEach((p, i) => {
    const c = palette?.[p];
    if (p) rgba.set(palette ? [c?.[0] ?? 0, c?.[1] ?? 0, c?.[2] ?? 0, 255] : [p * 16, 0, 0, 255], i * 4);
  });
  return encodeRgba(width, height, rgba);
};
