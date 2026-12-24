import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { matchBracket, parseFields } from './c/structs';
import { parseJascPal } from './pal';
import { decodeIndexed, encodeRgba, type Rgb } from './png';
import type { SourceContext } from './SourceContext';

export const METATILE_SIZE = 16;
const TILE = 8;
export const NUM_METATILES_IN_PRIMARY = 512;
const NUM_TILES_IN_PRIMARY = 512;
const NUM_PALS_IN_PRIMARY = 6;
/** Los layouts de Rojo Fuego (isFrlg): el primario es más grande y los atributos son de 32 bits. */
export interface TilesetSizes {
  readonly metatiles: number;
  readonly tiles: number;
  readonly palettes: number;
  readonly behaviorMask: number;
}
export const EMERALD_SIZES: TilesetSizes = { metatiles: NUM_METATILES_IN_PRIMARY, tiles: NUM_TILES_IN_PRIMARY, palettes: NUM_PALS_IN_PRIMARY, behaviorMask: 0xff };
export const FRLG_SIZES: TilesetSizes = { metatiles: 640, tiles: 640, palettes: 7, behaviorMask: 0x1ff };

export const LAYER_NORMAL = 0;
export const LAYER_COVERED = 1;
export const LAYER_SPLIT = 2;

export interface TilesetSource {
  readonly symbol: string;
  readonly isSecondary: boolean;
  readonly tilesPng: string;
  readonly palettes: readonly string[];
  readonly metatiles: string;
  readonly attributes: string;
}

/** Datos crudos cargados de un tileset (metatiles + atributos + gráficos). */
interface LoadedTileset {
  readonly metatiles: Uint16Array;
  readonly attributes: Uint16Array;
  readonly tiles: { width: number; pixels: Uint8Array };
  readonly palettes: readonly (readonly Rgb[])[];
}

/** Índice símbolo -> ruta para tilesets (headers.h, graphics.h, graphics.c, metatiles.h). */
export class TilesetCatalog {
  private readonly paths = new Map<string, string>();
  private readonly paletteLists = new Map<string, string[]>();
  private readonly headers = new Map<string, Map<string, string>>();

  constructor(private readonly source: SourceContext) {
    for (const file of ['src/data/tilesets/graphics.h', 'src/graphics.c', 'src/data/tilesets/metatiles.h']) {
      const text = source.readPreprocessed(file);
      const single = /(g\w+)\s*\[\]\s*=\s*INC(?:GFX|BIN)_U(?:8|16|32)\s*\(\s*"([^"]+)"/g;
      let m: RegExpExecArray | null;
      while ((m = single.exec(text))) this.paths.set(m[1] ?? '', m[2] ?? '');
      const lists = /(gTilesetPalettes_\w+)\s*\[\]\s*\[\s*16\s*\]\s*=\s*\{/g;
      while ((m = lists.exec(text))) {
        const open = m.index + m[0].length - 1;
        const body = text.slice(open, matchBracket(text, open));
        this.paletteLists.set(m[1] ?? '', [...body.matchAll(/"([^"]+\.pal)"/g)].map((x) => x[1] ?? ''));
      }
    }
    const headers = source.readPreprocessed('src/data/tilesets/headers.h');
    const re = /struct\s+Tileset\s+(gTileset_\w+)\s*=\s*\{/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(headers))) {
      const open = m.index + m[0].length - 1;
      this.headers.set(m[1] ?? '', parseFields(headers.slice(open + 1, matchBracket(headers, open))));
    }
  }

  /** Los ficheros de un tileset por su símbolo. Falla si no existe. */
  resolve(symbol: string): TilesetSource {
    const h = this.headers.get(symbol);
    if (!h) throw new Error(`Tileset no encontrado: ${symbol}`);
    const need = (field: string): string => {
      const sym = h.get(field) ?? '';
      const path = this.paths.get(sym);
      if (!path) throw new Error(`${symbol}.${field}: no se encontró la ruta de ${sym}`);
      return path;
    };
    const palettes = this.paletteLists.get(h.get('palettes') ?? '');
    if (!palettes) throw new Error(`${symbol}: paletas no encontradas`);
    return {
      symbol,
      isSecondary: this.source.number(h.get('isSecondary') ?? 'FALSE') !== 0,
      tilesPng: need('tiles'),
      palettes,
      metatiles: need('metatiles'),
      attributes: need('metatileAttributes'),
    };
  }
}

/** Los bytes como números de 16 bits. */
const u16 = (buffer: Buffer): Uint16Array => {
  const out = new Uint16Array(buffer.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = buffer.readUInt16LE(i * 2);
  return out;
};

/** Los atributos de Rojo Fuego (32 bits: comportamiento en 0–8 y capa en 29–30) con la forma de los de Esmeralda (capa en 12–15). */
const frlgAttributes = (buffer: Buffer): Uint16Array => {
  const out = new Uint16Array(buffer.length / 4);
  for (let i = 0; i < out.length; i++) {
    const v = buffer.readUInt32LE(i * 4);
    out[i] = (v & 0x1ff) | (((v >>> 29) & 0x3) << 12);
  }
  return out;
};

/** Lee un tileset: casillas, paletas y metatiles. */
const load = (root: string, ts: TilesetSource, frlg: boolean): LoadedTileset => {
  const { header, pixels } = decodeIndexed(readFileSync(join(root, ts.tilesPng)));
  return {
    metatiles: u16(readFileSync(join(root, ts.metatiles))),
    attributes: (frlg ? frlgAttributes : u16)(readFileSync(join(root, ts.attributes))),
    tiles: { width: header.width, pixels },
    palettes: ts.palettes.map((p) => (existsSync(join(root, p)) ? parseJascPal(readFileSync(join(root, p), 'utf8')) : [])),
  };
};

export interface ComposedTileset {
  readonly png: Buffer;
  readonly columns: number;
  readonly tileCount: number;
  readonly imageWidth: number;
  readonly imageHeight: number;
  /** Atributos de metatile combinados (primario 0-511, secundario 512+). */
  readonly attributes: Uint16Array;
  readonly metatileCount: number;
  /** Para cada metatile, si su capa superior (sobre el jugador) tiene píxeles. */
  readonly hasAbove: readonly boolean[];
  /** Para cada metatile COVERED, si su mitad de arriba (BG2) tiene píxeles: va también sola en el hueco [2i+1]. */
  readonly hasCover: readonly boolean[];
}

/**
 * Compone primario + secundario en una imagen para Phaser/Tiled.
 * Cada metatile ocupa 2 huecos: [2i] = capas bajo el jugador, [2i+1] = capa sobre el jugador.
 * En los COVERED, que no tienen nada encima, el segundo hueco lleva su mitad de arriba sola: es lo que tapa los reflejos.
 * Replica las capas del GBA: NORMAL (BG2 | BG1), COVERED (BG3+BG2 | —), SPLIT (BG3 | BG1).
 */
/** `paletteOverride`: una paleta cambiada (los pisos de la Pirámide cambian la 6, SetPyramidFloorPalette). */
export const composeTilesets = (root: string, primarySrc: TilesetSource, secondarySrc: TilesetSource, paletteOverride?: { readonly index: number; readonly colors: readonly Rgb[] }, sizes: TilesetSizes = EMERALD_SIZES): ComposedTileset => {
  const frlg = sizes === FRLG_SIZES;
  const primary = load(root, primarySrc, frlg);
  const secondary = load(root, secondarySrc, frlg);
  const secondaryCount = secondary.metatiles.length / 8;
  const metatileCount = sizes.metatiles + secondaryCount;
  const attributes = new Uint16Array(metatileCount);
  attributes.set(primary.attributes.subarray(0, sizes.metatiles), 0);
  attributes.set(secondary.attributes, sizes.metatiles);

  const paletteAt = (index: number): readonly Rgb[] =>
    paletteOverride && index === paletteOverride.index ? paletteOverride.colors : (index < sizes.palettes ? primary.palettes[index] : secondary.palettes[index]) ?? [];
  const backdrop = paletteAt(0)[0] ?? [0, 0, 0];

  const columns = 32;
  const tileCount = metatileCount * 2;
  const rows = Math.ceil(tileCount / columns);
  const width = columns * METATILE_SIZE;
  const height = rows * METATILE_SIZE;
  const rgba = new Uint8Array(width * height * 4);
  const hasAbove: boolean[] = [];
  const hasCover: boolean[] = [];

  const drawTile = (slot: number, entry: number, quadrant: number): boolean => {
    const tileIndex = entry & 0x3ff;
    const hflip = (entry >> 10) & 1;
    const vflip = (entry >> 11) & 1;
    const pal = paletteAt((entry >> 12) & 0xf);
    const src = tileIndex < sizes.tiles ? primary.tiles : secondary.tiles;
    const local = tileIndex < sizes.tiles ? tileIndex : tileIndex - sizes.tiles;
    const perRow = src.width / TILE;
    const tx = (local % perRow) * TILE;
    const ty = Math.floor(local / perRow) * TILE;
    if (ty >= src.pixels.length / src.width) return false;
    const ox = (slot % columns) * METATILE_SIZE + (quadrant % 2) * TILE;
    const oy = Math.floor(slot / columns) * METATILE_SIZE + Math.floor(quadrant / 2) * TILE;
    let drawn = false;
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const sx = tx + (hflip ? TILE - 1 - x : x);
        const sy = ty + (vflip ? TILE - 1 - y : y);
        const color = src.pixels[sy * src.width + sx] ?? 0;
        if (color === 0) continue;
        const [r, g, b] = pal[color] ?? [255, 0, 255];
        const o = ((oy + y) * width + ox + x) * 4;
        rgba.set([r, g, b, 255], o);
        drawn = true;
      }
    }
    return drawn;
  };

  const fill = (slot: number, [r, g, b]: Rgb): void => {
    const ox = (slot % columns) * METATILE_SIZE;
    const oy = Math.floor(slot / columns) * METATILE_SIZE;
    for (let y = 0; y < METATILE_SIZE; y++) {
      for (let x = 0; x < METATILE_SIZE; x++) rgba.set([r, g, b, 255], ((oy + y) * width + ox + x) * 4);
    }
  };

  for (let i = 0; i < metatileCount; i++) {
    const set = i < sizes.metatiles ? primary.metatiles : secondary.metatiles;
    const base = (i < sizes.metatiles ? i : i - sizes.metatiles) * 8;
    const layerType = ((attributes[i] ?? 0) >> 12) & 0xf;
    const bottom = [0, 1, 2, 3].map((q) => set[base + q] ?? 0);
    const top = [0, 1, 2, 3].map((q) => set[base + 4 + q] ?? 0);
    const below = i * 2;
    const above = i * 2 + 1;
    fill(below, backdrop);
    bottom.forEach((e, q) => drawTile(below, e, q));
    if (layerType === LAYER_COVERED) {
      top.forEach((e, q) => drawTile(below, e, q));
      hasAbove.push(false);
      let any = false;
      top.forEach((e, q) => {
        any = drawTile(above, e, q) || any;
      });
      hasCover.push(any);
    } else {
      let any = false;
      top.forEach((e, q) => {
        any = drawTile(above, e, q) || any;
      });
      hasAbove.push(any);
      hasCover.push(false);
    }
  }

  return { png: encodeRgba(width, height, rgba), columns, tileCount, imageWidth: width, imageHeight: height, attributes, metatileCount, hasAbove, hasCover };
};
