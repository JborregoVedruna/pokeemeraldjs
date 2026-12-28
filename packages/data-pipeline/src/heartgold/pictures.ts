/** Los dibujos planos de DS (NCGR y NCLR): entrenadores, iconos de objeto y demás. */
import { rgb15, type Texture } from './textures';

/** Los colores de un NCLR, de 16 en 16. */
export const readPalette = (file: Buffer): (readonly [number, number, number])[] =>
  Array.from({ length: Math.floor((file.length - 0x28) / 2) }, (_, i) => rgb15(file.readUInt16LE(0x28 + i * 2)));

/** Los puntos (de 4 bits) de un NCGR por casillas de 8×8, puestas en filas de `columns`. El color 0 no se ve. */
export const paintTiles = (ncgr: Buffer, palette: readonly (readonly [number, number, number])[], columns: number): Texture => {
  const data = ncgr.subarray(0x30);
  const tiles = Math.floor(data.length / 32);
  const [width, height] = [columns * 8, Math.ceil(tiles / columns) * 8];
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < tiles * 64; i++) {
    const color = ((data[i >> 1] ?? 0) >> ((i & 1) * 4)) & 15;
    const tile = i >> 6;
    const [x, y] = [(tile % columns) * 8 + (i & 7), Math.floor(tile / columns) * 8 + ((i >> 3) & 7)];
    if (color) rgba.set([...(palette[color] ?? [0, 0, 0]), 255], (y * width + x) * 4);
  }
  return { width, height, rgba };
};

/** Los dibujos de los entrenadores van cifrados y sin partir en casillas (`UnscanPokepic_DP`). */
export const paintScanned = (ncgr: Buffer, palette: readonly (readonly [number, number, number])[]): Texture => {
  const [height, width] = [ncgr.readUInt16LE(0x18) * 8, ncgr.readUInt16LE(0x1a) * 8];
  const words = Array.from({ length: (width * height) / 4 }, (_, i) => ncgr.readUInt16LE(0x30 + i * 2));
  let seed = words.at(-1) ?? 0;
  const rgba = new Uint8Array(width * height * 4);
  for (let i = words.length - 1; i >= 0; i--) {
    const word = (words[i] ?? 0) ^ (seed & 0xffff);
    seed = (Math.imul(seed, 0x41c64e6d) + 0x6073) >>> 0;
    for (let k = 0; k < 4; k++) {
      const color = (word >> (k * 4)) & 15;
      if (color) rgba.set([...(palette[color] ?? [0, 0, 0]), 255], (i * 4 + k) * 4);
    }
  }
  return { width, height, rgba };
};

/** El rectángulo que ocupa lo pintado, o `null` si no hay nada. */
export const bounds = ({ width, height, rgba }: Texture): { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number } | null => {
  let [left, right, top, bottom] = [width, -1, height, -1];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!rgba[(y * width + x) * 4 + 3]) continue;
    [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
  }
  return right < 0 ? null : { left, right, top, bottom };
};

/** Un trozo de `width`×`height` desde (x, y); lo que caiga fuera sale vacío. */
export const cut = (from: Texture, x: number, y: number, width: number, height: number): Texture => {
  const rgba = new Uint8Array(width * height * 4);
  for (let dy = 0; dy < height; dy++) for (let dx = 0; dx < width; dx++) {
    const [sx, sy] = [x + dx, y + dy];
    if (sx < 0 || sy < 0 || sx >= from.width || sy >= from.height) continue;
    const at = (sy * from.width + sx) * 4;
    rgba.set(from.rgba.subarray(at, at + 4), (dy * width + dx) * 4);
  }
  return { width, height, rgba };
};
