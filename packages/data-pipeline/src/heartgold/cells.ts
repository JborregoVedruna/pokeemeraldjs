/** Los dibujos hechos de varias piezas de DS: un NCER dice qué trozos del NCGR forman cada uno y un NANR, en qué orden se enseñan. */
import { readPalette } from './pictures';
import type { Texture } from './textures';

/** El ancho y el alto de una pieza, por su forma (cuadrada, tumbada o de pie) y su tamaño. */
const SIZES: readonly (readonly (readonly [number, number])[])[] = [
  [[8, 8], [16, 16], [32, 32], [64, 64]], [[16, 8], [32, 8], [32, 16], [64, 32]], [[8, 16], [8, 32], [16, 32], [32, 64]],
];

export interface CellFiles {
  readonly tiles: Buffer;
  readonly palette: Buffer;
  readonly cells: Buffer;
}

/** El dibujo número `index`, en un cuadro de `size` puntos con su origen en el centro. Con `bank`, todas las piezas usan esa paleta en vez de la suya. Las piezas pueden ser de 16 o de 256 colores. */
export const drawCell = ({ tiles, palette, cells }: CellFiles, index: number, size: number, bank: number | null = null): Texture => {
  const colors = readPalette(palette);
  const data = tiles.subarray(0x30);
  const rgba = new Uint8Array(size * size * 4);
  // La cabecera: cuántos dibujos hay, si llevan además su caja (entonces ocupan el doble), dónde empiezan y de cuánto en cuánto se cuentan las casillas.
  const count = cells.readUInt16LE(0x18);
  const entry = cells.readUInt16LE(0x1a) & 1 ? 16 : 8;
  const start = 0x18 + cells.readUInt32LE(0x1c);
  const step = 32 << cells.readUInt32LE(0x20);
  const pieces = start + count * entry;
  const [amount, offset] = [cells.readUInt16LE(start + index * entry), cells.readUInt32LE(start + index * entry + 4)];
  // De la última pieza a la primera, que es la que queda encima.
  for (let i = amount - 1; i >= 0; i--) {
    const at = pieces + offset + i * 6;
    const [a, b, c] = [cells.readUInt16LE(at), cells.readUInt16LE(at + 2), cells.readUInt16LE(at + 4)];
    const [width, height] = SIZES[a >> 14]?.[b >> 14] ?? [0, 0];
    // El sitio va con signo: 8 bits el alto y 9 el ancho.
    const [left, top] = [((b & 511) << 23) >> 23, ((a & 255) << 24) >> 24];
    const [wide, rotated] = [(a >> 13) & 1, (a >> 8) & 1];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      // Qué punto es, casilla a casilla.
      const pixel = ((y >> 3) * (width >> 3) + (x >> 3)) * 64 + (y & 7) * 8 + (x & 7);
      const from = (c & 1023) * step;
      const color = wide ? (data[from + pixel] ?? 0) : ((data[from + (pixel >> 1)] ?? 0) >> ((pixel & 1) * 4)) & 15;
      if (!color) continue;
      // Dadas la vuelta, si toca (las que giran no usan esos dos bits para eso).
      const px = size / 2 + left + (!rotated && b & 0x1000 ? width - 1 - x : x);
      const py = size / 2 + top + (!rotated && b & 0x2000 ? height - 1 - y : y);
      if (px < 0 || py < 0 || px >= size || py >= size) continue;
      rgba.set([...(colors[wide ? color : (bank ?? c >> 12) * 16 + color] ?? [0, 0, 0]), 255], (py * size + px) * 4);
    }
  }
  return { width: size, height: size, rgba };
};

/** Qué dibujo enseña primero cada animación de un NANR. */
export const firstCells = (animations: Buffer): number[] => {
  const [list, frames, results] = [0x1c, 0x20, 0x24].map((at) => 0x18 + animations.readUInt32LE(at)) as [number, number, number];
  return Array.from({ length: animations.readUInt16LE(0x18) }, (_, i) => {
    // Cada animación apunta a sus fotogramas y cada fotograma, a su dibujo.
    const frame = frames + animations.readUInt32LE(list + i * 16 + 12);
    return animations.readUInt16LE(results + animations.readUInt32LE(frame));
  });
};

/** Un dibujo encogido: cada punto es la media de los que ocupa, y se ve si lo está al menos la mitad de ellos (en GBA no hay medias transparencias). */
export const shrink = ({ width, height, rgba }: Texture, toWidth: number, toHeight: number): Texture => {
  const out = new Uint8Array(toWidth * toHeight * 4);
  for (let y = 0; y < toHeight; y++) for (let x = 0; x < toWidth; x++) {
    const sum = [0, 0, 0];
    let [seen, area] = [0, 0];
    // Lo que tapa este punto en el dibujo grande, contando los trozos de los bordes por lo que valen.
    const [x0, x1, y0, y1] = [(x * width) / toWidth, ((x + 1) * width) / toWidth, (y * height) / toHeight, ((y + 1) * height) / toHeight];
    for (let sy = Math.floor(y0); sy < y1; sy++) for (let sx = Math.floor(x0); sx < x1; sx++) {
      const weight = (Math.min(sx + 1, x1) - Math.max(sx, x0)) * (Math.min(sy + 1, y1) - Math.max(sy, y0));
      const at = (sy * width + sx) * 4;
      area += weight;
      if (!rgba[at + 3]) continue;
      seen += weight;
      sum.forEach((s, k) => (sum[k] = s + (rgba[at + k] ?? 0) * weight));
    }
    if (seen * 2 >= area) out.set([...sum.map((s) => Math.round(s / seen)), 255], (y * toWidth + x) * 4);
  }
  return { width: toWidth, height: toHeight, rgba: out };
};

/** Una postura de una animación: cuánto dura, qué dibujo es, cuánto se corre, a qué tamaño y cuánto gira (en radianes). */
export interface CellPose {
  readonly frames: number;
  readonly cell: number;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly turn: number;
}

/** Las posturas de una animación de un NANR, en orden. Hay tres clases: solo el dibujo (0), con giro y tamaño (1) o solo corrido (2). */
export const readPoses = (animations: Buffer, index: number): CellPose[] => {
  const [list, frames, results] = [0x1c, 0x20, 0x24].map((at) => 0x18 + animations.readUInt32LE(at)) as [number, number, number];
  const entry = list + index * 16;
  const [count, kind, first] = [animations.readUInt16LE(entry), animations.readUInt16LE(entry + 4), frames + animations.readUInt32LE(entry + 12)];
  return Array.from({ length: count }, (_, i) => {
    // Cada fotograma dice dónde está su postura y cuánto dura.
    const at = results + animations.readUInt32LE(first + i * 8);
    const pose = { frames: animations.readUInt16LE(first + i * 8 + 4), cell: animations.readUInt16LE(at), x: 0, y: 0, scale: 1, turn: 0 };
    if (kind === 1) return { ...pose, turn: (animations.readUInt16LE(at + 2) * 2 * Math.PI) / 0x10000, scale: animations.readInt32LE(at + 4) / 4096, x: animations.readInt16LE(at + 12), y: animations.readInt16LE(at + 14) };
    return kind === 2 ? { ...pose, x: animations.readInt16LE(at + 4), y: animations.readInt16LE(at + 6) } : pose;
  });
};
