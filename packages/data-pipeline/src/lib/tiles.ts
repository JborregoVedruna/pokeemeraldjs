import { readFileSync } from 'node:fs';
import type { RgbaImage } from './gbaGraphics';
import { decodeIndexed, type Rgb } from './png';

/** Hoja de tiles de 8×8 (PNG indexado) con acceso por número de tile. */
export class TileSheet {
  readonly width: number;
  readonly pixels: Uint8Array;
  readonly count: number;
  constructor(file: string) {
    const { header, pixels } = decodeIndexed(readFileSync(file));
    this.width = header.width;
    this.pixels = pixels;
    this.count = (header.width / 8) * (header.height / 8);
  }

  /** Índice de color (0..15 en 4bpp) del píxel (x, y) del tile. */
  pixel(tile: number, x: number, y: number): number {
    const perRow = this.width / 8;
    const sx = (tile % perRow) * 8 + x;
    const sy = Math.floor(tile / perRow) * 8 + y;
    return (this.pixels[sy * this.width + sx] ?? 0) & 0xf;
  }
}

/**
 * Dibuja una rejilla de tiles (como BlitBitmapToWindow con tiles de un fondo) con una paleta de 16 colores.
 * `tiles` va por filas; el color 0 es transparente si `transparentZero`.
 */
export const renderTiles = (sheet: TileSheet, tiles: readonly number[], widthTiles: number, palette: readonly Rgb[], transparentZero = false): RgbaImage => {
  const heightTiles = Math.ceil(tiles.length / widthTiles);
  const width = widthTiles * 8;
  const height = heightTiles * 8;
  const rgba = new Uint8Array(width * height * 4);
  tiles.forEach((tile, i) => {
    const tx = i % widthTiles;
    const ty = Math.floor(i / widthTiles);
    if (tile < 0 || tile >= sheet.count) return;
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const px = sheet.pixel(tile, x, y);
        if (px === 0 && transparentZero) continue;
        const c = palette[px] ?? [0, 0, 0];
        rgba.set([c[0], c[1], c[2], 255], ((ty * 8 + y) * width + tx * 8 + x) * 4);
      }
  });
  return { width, height, rgba };
};

/** Color GBA (u16 BGR555) a RGB de 8 bits, como lo convierte gbagfx (x << 3 | x >> 2). */
export const rgb555 = (value: number): Rgb => {
  const c = (v: number) => ((v & 31) << 3) | ((v & 31) >> 2);
  return [c(value), c(value >> 5), c(value >> 10)];
};

/** Rgb a entero 0xRRGGBB. */
export const rgbInt = (c: Rgb): number => (c[0] << 16) | (c[1] << 8) | c[2];
