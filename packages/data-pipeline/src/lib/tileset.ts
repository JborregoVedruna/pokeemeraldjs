import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { matchBracket, parseFields } from './c/structs';
import { parseJascPal } from './pal';
import { decodeIndexed, encodeRgba, type Rgb } from './png';
import type { SourceContext } from './SourceContext';
import type { Change, TilesetTimeline } from './tileAnimations';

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
  /** Los huecos que se mueven solos. */
  readonly animations: readonly TileAnimation[];
  /** Los que cambian por pasos cuando lo pide un script. */
  readonly cycles: Readonly<Record<string, TileCycleSlots>>;
}

/** Un hueco que se mueve: con qué contador va (0 el del primario, 1 el del secundario) y [hueco que enseña, fotogramas, …], una y otra vez. */
export interface TileAnimation { readonly slot: number; readonly clock: 0 | 1; readonly frames: readonly number[] }

/** Los huecos de un ciclo de paleta: cuánto dura cada paso y qué enseña cada uno (el último, al acabar). */
export interface TileCycleSlots { readonly steps: readonly number[]; readonly slots: readonly { readonly slot: number; readonly frames: readonly number[] }[] }

/** Una paleta que cambia por pasos cuando lo pide un script (las luces de la Liga): cuánto dura cada paso; la última es con la que se queda. */
export interface PaletteCycle { readonly palette: number; readonly steps: readonly number[]; readonly colors: readonly (readonly Rgb[])[] }

/** Lo que cambia respecto a componer un tileset tal cual. */
export interface ComposeOptions {
  readonly sizes?: TilesetSizes;
  /** Una paleta cambiada (los pisos de la Pirámide cambian la 6, SetPyramidFloorPalette). */
  readonly palette?: { readonly index: number; readonly colors: readonly Rgb[] };
  /** Lo que se mueve solo. */
  readonly timeline?: TilesetTimeline;
  readonly cycles?: Readonly<Record<string, PaletteCycle>>;
}

/** Más de estos fotogramas no se miran al buscar cuándo se repite lo que mezcla los dos contadores. */
const LONGEST_CYCLE = 7680;

/** El máximo común divisor. */
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** Lo que hay en cada fotograma de un ciclo: los valores distintos y cuál toca en cada uno. */
interface Track<T> { readonly values: readonly T[]; readonly at: readonly number[] }

/** Pasa una lista de cambios a lo que hay en cada fotograma. */
const track = <T>(changes: readonly Change<T>[], period: number): Track<T> => {
  const known = new Map<string, number>();
  const values: T[] = [];
  const at: number[] = [];
  changes.forEach((c, i) => {
    const key = JSON.stringify(Array.from(c.value as Iterable<unknown>));
    let id = known.get(key);
    if (id === undefined) {
      id = values.length;
      values.push(c.value);
      known.set(key, id);
    }
    for (let f = c.at; f < (changes[i + 1]?.at ?? period); f++) at[f] = id;
  });
  return { values, at };
};

/** Una lista de estados por fotograma, en su repetición más corta y por tramos: [estado, fotogramas, estado, fotogramas…]. */
export const shortestRuns = (states: readonly number[]): number[] => {
  const n = states.length;
  let period = n;
  for (let p = 1; p < n; p++) {
    if (n % p === 0 && states.every((s, i) => s === states[i % p])) {
      period = p;
      break;
    }
  }
  const runs: number[] = [];
  for (let i = 0; i < period; i++) {
    const last = runs.length - 2;
    if (last >= 0 && runs[last] === states[i]) runs[last + 1] = (runs[last + 1] ?? 0) + 1;
    else runs.push(states[i] ?? 0, 1);
  }
  return runs;
};

/**
 * Compone primario + secundario en una imagen para Phaser/Tiled.
 * Cada metatile ocupa 2 huecos: [2i] = capas bajo el jugador, [2i+1] = capa sobre el jugador.
 * En los COVERED, que no tienen nada encima, el segundo hueco lleva su mitad de arriba sola: es lo que tapa los reflejos.
 * Replica las capas del GBA: NORMAL (BG2 | BG1), COVERED (BG3+BG2 | —), SPLIT (BG3 | BG1).
 * Detrás de ellos van los demás dibujos de los que se mueven, que cuenta `animations`.
 */
export const composeTilesets = (root: string, primarySrc: TilesetSource, secondarySrc: TilesetSource, options: ComposeOptions = {}): ComposedTileset => {
  const { sizes = EMERALD_SIZES, palette: override, timeline, cycles = {} } = options;
  const frlg = sizes === FRLG_SIZES;
  const primary = load(root, primarySrc, frlg);
  const secondary = load(root, secondarySrc, frlg);
  const secondaryCount = secondary.metatiles.length / 8;
  const metatileCount = sizes.metatiles + secondaryCount;
  const attributes = new Uint16Array(metatileCount);
  attributes.set(primary.attributes.subarray(0, sizes.metatiles), 0);
  attributes.set(secondary.attributes, sizes.metatiles);

  const paletteAt = (index: number): readonly Rgb[] =>
    override && index === override.index ? override.colors : (index < sizes.palettes ? primary.palettes[index] : secondary.palettes[index]) ?? [];
  const backdrop = paletteAt(0)[0] ?? [0, 0, 0];

  /** Los dibujos de 16×16, en su orden; un dibujo repetido de los que se mueven no se guarda dos veces. */
  const slots: Uint8Array[] = [];
  const extra = new Map<string, number>();
  const hasAbove: boolean[] = [];
  const hasCover: boolean[] = [];

  /** Pinta una casilla de 8×8 en un hueco, con sus colores y su dibujo de siempre o con los de ese momento. */
  const drawTile = (slot: Uint8Array, entry: number, quadrant: number, colors?: (palette: number) => readonly Rgb[] | undefined, pixels?: (tile: number) => Uint8Array | undefined): boolean => {
    const tileIndex = entry & 0x3ff;
    const hflip = (entry >> 10) & 1;
    const vflip = (entry >> 11) & 1;
    const paletteIndex = (entry >> 12) & 0xf;
    const pal = colors?.(paletteIndex) ?? paletteAt(paletteIndex);
    const moving = pixels?.(tileIndex);
    const src = tileIndex < sizes.tiles ? primary.tiles : secondary.tiles;
    const local = tileIndex < sizes.tiles ? tileIndex : tileIndex - sizes.tiles;
    const perRow = src.width / TILE;
    const tx = (local % perRow) * TILE;
    const ty = Math.floor(local / perRow) * TILE;
    if (!moving && ty >= src.pixels.length / src.width) return false;
    const ox = (quadrant % 2) * TILE;
    const oy = Math.floor(quadrant / 2) * TILE;
    let drawn = false;
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const px = hflip ? TILE - 1 - x : x;
        const py = vflip ? TILE - 1 - y : y;
        // En la memoria de vídeo cada byte lleva dos píxeles, el de la izquierda en los 4 bits bajos.
        const color = moving ? ((moving[py * 4 + (px >> 1)] ?? 0) >> ((px & 1) * 4)) & 0xf : src.pixels[(ty + py) * src.width + tx + px] ?? 0;
        if (color === 0) continue;
        const [r, g, b] = pal[color] ?? [255, 0, 255];
        slot.set([r, g, b, 255], ((oy + y) * METATILE_SIZE + ox + x) * 4);
        drawn = true;
      }
    }
    return drawn;
  };

  /** Un hueco vacío o, si es de los de abajo, con el color de fondo. */
  const blank = (filled: boolean): Uint8Array => {
    const slot = new Uint8Array(METATILE_SIZE * METATILE_SIZE * 4);
    if (filled) for (let i = 0; i < METATILE_SIZE * METATILE_SIZE; i++) slot.set([...backdrop, 255], i * 4);
    return slot;
  };

  /** De qué se compone cada hueco: las casillas que lleva, en orden de abajo arriba. */
  const parts: { readonly filled: boolean; readonly entries: readonly (readonly [entry: number, quadrant: number])[] }[] = [];
  for (let i = 0; i < metatileCount; i++) {
    const set = i < sizes.metatiles ? primary.metatiles : secondary.metatiles;
    const base = (i < sizes.metatiles ? i : i - sizes.metatiles) * 8;
    const covered = (((attributes[i] ?? 0) >> 12) & 0xf) === LAYER_COVERED;
    const half = (from: number): [number, number][] => [0, 1, 2, 3].map((q) => [set[base + from + q] ?? 0, q]);
    const [bottom, top] = [half(0), half(4)];
    parts.push({ filled: true, entries: covered ? [...bottom, ...top] : bottom }, { filled: false, entries: top });
    const below = blank(true);
    for (const [e, q] of parts[i * 2]?.entries ?? []) drawTile(below, e, q);
    const above = blank(false);
    let any = false;
    for (const [e, q] of top) any = drawTile(above, e, q) || any;
    slots.push(below, above);
    hasAbove.push(!covered && any);
    hasCover.push(covered && any);
  }

  /** Guarda un dibujo de los que se mueven (si no estaba ya) y devuelve su hueco. */
  const keep = (slot: Uint8Array): number => {
    const key = Buffer.from(slot).toString('base64');
    const known = extra.get(key);
    if (known !== undefined) return known;
    slots.push(slot);
    extra.set(key, slots.length - 1);
    return slots.length - 1;
  };

  const animations: TileAnimation[] = [];
  if (timeline) {
    const { periods } = timeline;
    const tileTracks = new Map([...timeline.tiles].map(([id, c]) => [id, track(c, periods[id < sizes.tiles ? 0 : 1])]));
    const paletteTracks = new Map([...timeline.palettes].map(([id, c]) => [id, track(c, periods[id < sizes.palettes ? 0 : 1])]));
    parts.forEach(({ filled, entries }, index) => {
      const tiles = [...new Set(entries.map(([e]) => e & 0x3ff))].filter((id) => tileTracks.has(id));
      const palettes = [...new Set(entries.map(([e]) => (e >> 12) & 0xf))].filter((id) => paletteTracks.has(id));
      // Cada parte que se mueve, con su contador.
      const moving = [
        ...tiles.map((id) => ({ clock: id < sizes.tiles ? 0 : 1, at: tileTracks.get(id)?.at ?? [] })),
        ...palettes.map((id) => ({ clock: id < sizes.palettes ? 0 : 1, at: paletteTracks.get(id)?.at ?? [] })),
      ];
      if (moving.length === 0) return;
      const both = moving.some((m) => m.clock === 0) && moving.some((m) => m.clock === 1);
      const clock = moving.some((m) => m.clock === 1) ? 1 : 0;
      const length = both ? Math.min((periods[0] * periods[1]) / gcd(periods[0], periods[1]), LONGEST_CYCLE) : periods[clock];
      const seen = new Map<string, number>();
      const states = Array.from({ length }, (_, frame) => {
        const key = moving.map((m) => m.at[frame % m.at.length] ?? 0).join(',');
        const known = seen.get(key);
        if (known !== undefined) return known;
        const now = <T>(tracks: ReadonlyMap<number, Track<T>>, id: number): T | undefined => {
          const own = tracks.get(id);
          return own?.values[own.at[frame % own.at.length] ?? 0];
        };
        const slot = blank(filled);
        for (const [e, q] of entries) drawTile(slot, e, q, (id) => now(paletteTracks, id), (id) => now(tileTracks, id));
        const at = keep(slot);
        seen.set(key, at);
        return at;
      });
      const frames = shortestRuns(states);
      // Con un solo dibujo no se mueve: ese es el suyo.
      if (frames.length === 2) slots[index] = slots[frames[0] ?? index] ?? blank(filled);
      else animations.push({ slot: index, clock, frames });
    });
  }

  const cycled: Record<string, TileCycleSlots> = {};
  for (const [name, { palette, steps, colors }] of Object.entries(cycles)) {
    const own: { slot: number; frames: number[] }[] = [];
    parts.forEach(({ filled, entries }, index) => {
      if (!entries.some(([e]) => ((e >> 12) & 0xf) === palette)) return;
      const frames = colors.map((pal) => {
        const slot = blank(filled);
        for (const [e, q] of entries) drawTile(slot, e, q, (p) => (p === palette ? pal : undefined));
        return keep(slot);
      });
      if (new Set(frames).size > 1) own.push({ slot: index, frames });
    });
    cycled[name] = { steps, slots: own };
  }

  const columns = 32;
  const width = columns * METATILE_SIZE;
  const height = Math.ceil(slots.length / columns) * METATILE_SIZE;
  const rgba = new Uint8Array(width * height * 4);
  const row = METATILE_SIZE * 4;
  slots.forEach((slot, i) => {
    const x = (i % columns) * METATILE_SIZE;
    const y = Math.floor(i / columns) * METATILE_SIZE;
    for (let r = 0; r < METATILE_SIZE; r++) rgba.set(slot.subarray(r * row, (r + 1) * row), ((y + r) * width + x) * 4);
  });
  return {
    png: encodeRgba(width, height, rgba), columns, tileCount: slots.length, imageWidth: width, imageHeight: height, attributes, metatileCount, hasAbove, hasCover,
    animations, cycles: cycled,
  };
};
