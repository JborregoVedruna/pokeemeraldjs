import { deflateSync, inflateSync } from 'node:zlib';

/** Codec PNG mínimo (sin dependencias) para sprites y tilesets indexados del GBA. */

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** La suma de comprobación de un trozo de PNG. */
const crc32 = (data: Uint8Array): number => {
  let c = 0xffffffff;
  for (const byte of data) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

export interface PngChunk {
  readonly type: string;
  readonly data: Buffer;
}

/** Los trozos de un PNG. Falla si no lo es. */
export const readChunks = (file: Buffer): PngChunk[] => {
  if (!file.subarray(0, 8).equals(SIGNATURE)) throw new Error('No es un PNG');
  const chunks: PngChunk[] = [];
  let offset = 8;
  while (offset < file.length) {
    const length = file.readUInt32BE(offset);
    const type = file.toString('latin1', offset + 4, offset + 8);
    chunks.push({ type, data: file.subarray(offset + 8, offset + 8 + length) });
    offset += 12 + length;
    if (type === 'IEND') break;
  }
  return chunks;
};

/** Junta los trozos en un PNG. */
export const writeChunks = (chunks: readonly PngChunk[]): Buffer => {
  const parts: Buffer[] = [SIGNATURE];
  for (const { type, data } of chunks) {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    parts.push(head, data, crc);
  }
  return Buffer.concat(parts);
};

export interface PngHeader {
  readonly width: number;
  readonly height: number;
  readonly bitDepth: number;
  readonly colorType: number;
  readonly interlace: number;
}

/** El tamaño y la clase de color de un PNG. */
export const readHeader = (chunks: readonly PngChunk[]): PngHeader => {
  const ihdr = chunks.find((c) => c.type === 'IHDR');
  if (!ihdr) throw new Error('PNG sin IHDR');
  return {
    width: ihdr.data.readUInt32BE(0),
    height: ihdr.data.readUInt32BE(4),
    bitDepth: ihdr.data[8] ?? 0,
    colorType: ihdr.data[9] ?? 0,
    interlace: ihdr.data[12] ?? 0,
  };
};

export type Rgb = readonly [number, number, number];

/**
 * Sustituye la paleta de un PNG indexado y marca el índice 0 como transparente,
 * tal y como lo trata el hardware del GBA. No recodifica los píxeles.
 */
export const repalette = (file: Buffer, palette: readonly Rgb[]): Buffer => {
  const chunks = readChunks(file).filter((c) => c.type !== 'tRNS');
  const header = readHeader(chunks);
  if (header.colorType !== 3) throw new Error('repalette requiere un PNG indexado');
  const plte = Buffer.alloc(palette.length * 3);
  palette.forEach(([r, g, b], i) => plte.set([r, g, b], i * 3));
  const out: PngChunk[] = [];
  for (const chunk of chunks) {
    if (chunk.type === 'PLTE') {
      out.push({ type: 'PLTE', data: plte });
      out.push({ type: 'tRNS', data: Buffer.from([0]) });
    } else out.push(chunk);
  }
  return writeChunks(out);
};

/** Decodifica un PNG indexado (no entrelazado) a una matriz de índices de paleta. */
export const decodeIndexed = (file: Buffer): { header: PngHeader; pixels: Uint8Array } => {
  const chunks = readChunks(file);
  const header = readHeader(chunks);
  // Indexados, o en escala de grises (algunos tiles del original: el gris 0..255 son los índices 0..15).
  const gray = header.colorType === 0;
  if ((header.colorType !== 3 && !gray) || header.interlace !== 0) {
    throw new Error(`Solo se admiten PNG indexados no entrelazados (colorType=${header.colorType})`);
  }
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const { width, height, bitDepth } = header;
  const stride = Math.ceil((width * bitDepth) / 8);
  const bpp = 1; // bytes por píxel a efectos de filtrado en imágenes indexadas
  const lines = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0;
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? (line[x - bpp] ?? 0) : 0;
      const b = prev[x] ?? 0;
      const c = x >= bpp ? (prev[x - bpp] ?? 0) : 0;
      const v = line[x] ?? 0;
      switch (filter) {
        case 0: break;
        case 1: line[x] = (v + a) & 0xff; break;
        case 2: line[x] = (v + b) & 0xff; break;
        case 3: line[x] = (v + ((a + b) >> 1)) & 0xff; break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          line[x] = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
          break;
        }
        default: throw new Error(`Filtro PNG desconocido ${filter}`);
      }
    }
    line.copy(lines, y * stride);
    prev = line;
  }
  const pixels = new Uint8Array(width * height);
  const perByte = 8 / bitDepth;
  const mask = (1 << bitDepth) - 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const byte = lines[y * stride + Math.floor(x / perByte)] ?? 0;
      const shift = 8 - bitDepth * ((x % perByte) + 1);
      const value = (byte >> shift) & mask;
      pixels[y * width + x] = gray ? Math.round((value * 15) / mask) : value;
    }
  }
  return { header, pixels };
};

/** Lee un PNG RGBA de 8 bits sin filtros (los que escribe `encodeRgba`). */
export const decodeOwnRgba = (file: Buffer): { width: number; height: number; rgba: Uint8Array } => {
  const chunks = readChunks(file);
  const { width, height, colorType, bitDepth } = readHeader(chunks);
  if (colorType !== 6 || bitDepth !== 8) throw new Error(`Solo PNG RGBA de 8 bits (colorType=${colorType})`);
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const stride = width * 4;
  const rgba = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    if (raw[y * (stride + 1)] !== 0) throw new Error('PNG con filtros: no es de los que escribe encodeRgba');
    rgba.set(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), y * stride);
  }
  return { width, height, rgba };
};

/** Codifica RGBA de 8 bits por canal (filtro 0). */
export const encodeRgba = (width: number, height: number, rgba: Uint8Array): Buffer => {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return writeChunks([
    { type: 'IHDR', data: ihdr },
    { type: 'IDAT', data: deflateSync(raw, { level: 9 }) },
    { type: 'IEND', data: Buffer.alloc(0) },
  ]);
};
