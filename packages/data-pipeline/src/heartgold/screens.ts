/** Los fondos de DS: una pantalla de casillas (NSCR) que dice qué trozo de un NCGR va en cada sitio, y con qué colores. */
import { readPalette } from './pictures';
import type { Texture } from './textures';

/** Cómo dice la cabecera de un NCGR que va en 256 colores. */
const FULL_COLOR = 4;

export interface ScreenFiles {
  readonly tiles: Buffer;
  readonly palette: Buffer;
  readonly screen: Buffer;
}

/** Pinta un fondo entero, del tamaño que diga. El color 0 no se ve. `from`: desde qué casilla se cargan sus dibujos en la consola. */
export const paintScreen = ({ tiles, palette, screen }: ScreenFiles, from = 0): Texture => {
  const colors = readPalette(palette);
  const [width, height] = [screen.readUInt16LE(0x18), screen.readUInt16LE(0x1a)];
  // Un NCGR puede ir en 256 colores (un byte por punto): entonces hay una sola paleta para todo.
  const full = tiles.readUInt32LE(0x1c) === FULL_COLOR;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    // Los fondos más anchos que 256 puntos van en hojas de 32 × 32 casillas, una detrás de otra.
    const sheet = (y >> 8) * Math.max(1, width >> 8) + (x >> 8);
    const wide = Math.min(32, width >> 3);
    const entry = screen.readUInt16LE(0x24 + (sheet * 1024 + ((y & 255) >> 3) * wide + ((x & 255) >> 3)) * 2);
    // Qué punto de la casilla (puede ir del revés), de cuatro bits o de ocho.
    const [px, py] = [entry & 0x400 ? 7 - (x & 7) : x & 7, entry & 0x800 ? 7 - (y & 7) : y & 7];
    if (full) {
      const color = tiles[0x30 + ((entry & 0x3ff) - from) * 64 + py * 8 + px] ?? 0;
      if (color) rgba.set([...(colors[color] ?? [0, 0, 0]), 255], (y * width + x) * 4);
      continue;
    }
    const color = ((tiles[0x30 + ((entry & 0x3ff) - from) * 32 + py * 4 + (px >> 1)] ?? 0) >> ((px & 1) * 4)) & 15;
    if (color) rgba.set([...(colors[(entry >> 12) * 16 + color] ?? [0, 0, 0]), 255], (y * width + x) * 4);
  }
  return { width, height, rgba };
};
