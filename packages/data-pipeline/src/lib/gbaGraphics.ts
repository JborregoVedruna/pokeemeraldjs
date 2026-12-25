import { readFileSync } from 'node:fs';
import { decodeIndexed, readChunks, type Rgb } from './png';
import { parseJascPal } from './pal';

/** Imagen RGBA en memoria. */
export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

/** Paleta del propio PNG (lo que el original convierte a `.gbapal`). */
export const pngPalette = (file: string): Rgb[] => {
  const plte = readChunks(readFileSync(file)).find((c) => c.type === 'PLTE')?.data ?? Buffer.alloc(0);
  const out: Rgb[] = [];
  for (let i = 0; i + 2 < plte.length; i += 3) out.push([plte[i] ?? 0, plte[i + 1] ?? 0, plte[i + 2] ?? 0]);
  return out;
};

/** Paleta de un `.pal` (JASC) o de un PNG. */
export const loadPalette = (file: string): Rgb[] => (file.endsWith('.pal') ? parseJascPal(readFileSync(file, 'utf8')) : pngPalette(file));

/**
 * Memoria de paletas del GBA (512 colores: 256 de fondos y 256 de sprites) que se va
 * cargando como hace el original con LoadPalette (destino en colores, no en bytes).
 */
export class PaletteRam {
  readonly colors: Rgb[] = Array.from({ length: 256 }, () => [0, 0, 0] as const);
  /** Pone esos colores a partir de ese sitio (LoadPalette). */
  load(colors: readonly Rgb[], offset: number, count = colors.length): this {
    for (let i = 0; i < count && offset + i < this.colors.length; i++) this.colors[offset + i] = colors[i] ?? [0, 0, 0];
    return this;
  }
}

export interface TilemapOptions {
  /** Hoja de tiles (PNG indexado de 8×8 en filas). */
  readonly tiles: string;
  /** Mapa (.bin): u16 por casilla (fondo de texto) o u8 (fondo afín). */
  readonly map: string;
  readonly palette: PaletteRam;
  /** Ancho del mapa en casillas (32 normalmente). */
  readonly mapWidth?: number;
  /** Casillas a dibujar (por defecto, todo el mapa). */
  readonly widthTiles?: number;
  readonly heightTiles?: number;
  /** 8bpp: el índice del PNG ya es el color de la paleta (sin número de paleta). */
  readonly bpp8?: boolean;
  /** Fondo afín: una casilla por byte, sin volteos ni paleta. */
  readonly affine?: boolean;
  /** El color 0 es transparente (capas que dejan ver las de detrás). */
  readonly transparentZero?: boolean;
  /** Solo las casillas con esta paleta (para separar capas que se funden aparte). */
  readonly onlyPalette?: number;
  /** Desplazamiento del primer tile del PNG respecto al tile 0 de VRAM. */
  readonly tileBase?: number;
}

/** Dibuja un mapa de tiles como lo hace el hardware del GBA. */
export const composeTilemap = (opts: TilemapOptions): RgbaImage => {
  const { header, pixels } = decodeIndexed(readFileSync(opts.tiles));
  const tilesPerRow = header.width / 8;
  const tileCount = tilesPerRow * (header.height / 8);
  const map = readFileSync(opts.map);
  const entries = opts.affine ? map.length : map.length / 2;
  const mapWidth = opts.mapWidth ?? (opts.affine ? Math.round(Math.sqrt(entries)) : 32);
  const widthTiles = opts.widthTiles ?? mapWidth;
  const heightTiles = opts.heightTiles ?? Math.ceil(entries / mapWidth);
  const width = widthTiles * 8;
  const height = heightTiles * 8;
  const rgba = new Uint8Array(width * height * 4);
  for (let ty = 0; ty < heightTiles; ty++) {
    for (let tx = 0; tx < widthTiles; tx++) {
      const index = ty * mapWidth + tx;
      if (index >= entries) continue;
      const entry = opts.affine ? (map[index] ?? 0) : map.readUInt16LE(index * 2);
      const tile = (opts.affine ? entry : entry & 0x3ff) - (opts.tileBase ?? 0);
      const hflip = !opts.affine && (entry & 0x400) !== 0;
      const vflip = !opts.affine && (entry & 0x800) !== 0;
      const pal = opts.affine || opts.bpp8 ? 0 : entry >> 12;
      if (opts.onlyPalette !== undefined && pal !== opts.onlyPalette) continue;
      if (tile < 0 || tile >= tileCount) continue;
      const sx = (tile % tilesPerRow) * 8;
      const sy = Math.floor(tile / tilesPerRow) * 8;
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const raw = pixels[(sy + (vflip ? 7 - y : y)) * header.width + sx + (hflip ? 7 - x : x)] ?? 0;
          // En 4bpp el tile solo guarda 4 bits (el PNG puede traer varias paletas seguidas).
          const px = opts.bpp8 || opts.affine ? raw : raw & 0xf;
          if (px === 0 && opts.transparentZero) continue;
          const color = opts.palette.colors[opts.bpp8 || opts.affine ? px : pal * 16 + px] ?? [0, 0, 0];
          const o = ((ty * 8 + y) * width + tx * 8 + x) * 4;
          rgba.set([color[0], color[1], color[2], 255], o);
        }
      }
    }
  }
  return { width, height, rgba };
};

/**
 * Píxeles de un color concreto de la paleta, en blanco (para tintarlos en el motor:
 * colores que el original anima cambiando la paleta, como las marcas de Rayquaza).
 */
export const paletteMask = (opts: TilemapOptions & { readonly colorIndex: number }): RgbaImage => {
  const ram = new PaletteRam();
  for (let i = 0; i < 256; i++) ram.colors[i] = i === opts.colorIndex ? [255, 255, 255] : [0, 0, 0];
  const img = composeTilemap({ ...opts, palette: ram, transparentZero: true });
  for (let i = 0; i < img.width * img.height; i++) {
    const o = i * 4;
    if (img.rgba[o] !== 255) img.rgba[o + 3] = 0;
  }
  return img;
};

/** Sprite (PNG indexado) a RGBA con su paleta (o la indicada), índice 0 transparente. */
/** `indexMask` 0x0f: PNG de 8 bits con varias filas de paleta, de las que el original usa solo el color (menu_info.png). */
/** Los PNG en escala de grises los convierte gbagfx invertidos (índice = máximo − gris): `invertGray` lo imita. */
export const spriteRgba = (file: string, palette?: readonly Rgb[], indexMask = 0xff, invertGray = false): RgbaImage => {
  const { header, pixels } = decodeIndexed(readFileSync(file));
  const pal = palette ?? pngPalette(file);
  const rgba = new Uint8Array(header.width * header.height * 4);
  for (let i = 0; i < header.width * header.height; i++) {
    const raw = pixels[i] ?? 0;
    const v = (invertGray && header.colorType === 0 ? (1 << header.bitDepth) - 1 - raw : raw) & indexMask;
    if (v === 0) continue;
    const c = pal[v] ?? [0, 0, 0];
    rgba.set([c[0], c[1], c[2], 255], i * 4);
  }
  return { width: header.width, height: header.height, rgba };
};

/** Recorta una región. */
export const crop = (img: RgbaImage, x: number, y: number, w: number, h: number): RgbaImage => {
  const rgba = new Uint8Array(w * h * 4);
  for (let row = 0; row < h; row++) {
    const from = ((y + row) * img.width + x) * 4;
    rgba.set(img.rgba.subarray(from, from + w * 4), row * w * 4);
  }
  return { width: w, height: h, rgba };
};

/** Coloca imágenes una al lado de otra (tiras de fotogramas). */
export const hstack = (images: readonly RgbaImage[]): RgbaImage => {
  const width = images.reduce((n, i) => n + i.width, 0);
  const height = Math.max(...images.map((i) => i.height));
  const rgba = new Uint8Array(width * height * 4);
  let x0 = 0;
  for (const img of images) {
    for (let y = 0; y < img.height; y++) rgba.set(img.rgba.subarray(y * img.width * 4, (y + 1) * img.width * 4), (y * width + x0) * 4);
    x0 += img.width;
  }
  return { width, height, rgba };
};

/** Fondos del mismo tamaño, uno encima de otro: lo transparente deja ver el de debajo y, al final, ese color (el 0 de la paleta) o nada. */
export const layered = (images: readonly RgbaImage[], backdrop?: Rgb): RgbaImage => {
  const { width, height } = images[0] ?? { width: 0, height: 0 };
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    const top = images.findLast((img) => (img.rgba[i + 3] ?? 0) > 0);
    if (top) rgba.set(top.rgba.subarray(i, i + 4), i);
    else if (backdrop) rgba.set([...backdrop, 255], i);
  }
  return { width, height, rgba };
};
