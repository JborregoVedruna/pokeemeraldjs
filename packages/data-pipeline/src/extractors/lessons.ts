import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { crop, hstack, layered, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { composeBg, readTiles } from '../lib/introMovie';
import { writeBinary, writeJson } from '../lib/io';
import { ObjectEventGraphicsReader } from '../lib/objectEvents';
import { decodeOwnRgba, encodeRgba } from '../lib/png';
import { FRLG_SIZES, METATILE_SIZE, TilesetCatalog, composeTilesets } from '../lib/tileset';

const DIR = 'graphics/teachy_tv';
/** Lo que se ve de la pantalla, en casillas. */
const [WIDTH, HEIGHT] = [30, 20];
/** El trozo de la Ruta 1 (TeachyTvLoadBg3Map): dónde empieza y cuánto ocupa, en bloques. */
const FIELD = { layout: 'LAYOUT_ROUTE1', x: 8, y: 6, width: 16, height: 9 };

/** Una casilla del mapa de fondo: número y paleta. */
const entry = (tile: number, palette = 0): number => (palette << 12) | tile;

/** Un mapa de fondo pequeño con esas casillas, para componerlo (de 32 de ancho, como los de la consola). */
const tilemap = (entries: readonly number[], width: number): Buffer => {
  const map = Buffer.alloc(32 * Math.ceil(entries.length / width) * 2);
  entries.forEach((e, i) => map.writeUInt16LE(e, (Math.floor(i / width) * 32 + (i % width)) * 2));
  return map;
};

/** Un trozo de un mapa, con sus dos capas juntas. */
const mapPiece = (ctx: ExtractContext, { layout: id, x, y, width, height }: typeof FIELD): RgbaImage => {
  const { source } = ctx;
  const { layouts } = JSON.parse(source.read('data/layouts/layouts.json')) as { layouts: { id?: string; width: number; primary_tileset: string; secondary_tileset: string; blockdata_filepath: string }[] };
  const layout = layouts.find((l) => l.id === id);
  if (!layout) throw new Error(`Sin el mapa ${id}`);
  const catalog = new TilesetCatalog(source);
  const { png, columns } = composeTilesets(source.root, catalog.resolve(layout.primary_tileset), catalog.resolve(layout.secondary_tileset), { sizes: FRLG_SIZES });
  const tiles = decodeOwnRgba(png);
  const blocks = readFileSync(join(source.root, layout.blockdata_filepath));
  const slot = (i: number): RgbaImage => crop(tiles, (i % columns) * METATILE_SIZE, Math.floor(i / columns) * METATILE_SIZE, METATILE_SIZE, METATILE_SIZE);
  const out: RgbaImage = { width: width * METATILE_SIZE, height: height * METATILE_SIZE, rgba: new Uint8Array(width * height * METATILE_SIZE * METATILE_SIZE * 4) };
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const block = blocks.readUInt16LE(((y + row) * layout.width + x + column) * 2) & 0x3ff;
      const cell = layered([slot(block * 2), slot(block * 2 + 1)]);
      for (let r = 0; r < METATILE_SIZE; r++) out.rgba.set(cell.rgba.subarray(r * METATILE_SIZE * 4, (r + 1) * METATILE_SIZE * 4), ((row * METATILE_SIZE + r) * out.width + column * METATILE_SIZE) * 4);
    }
  }
  return out;
};

/**
 * El Poké Tele (teachy_tv.c de pokefirered): el televisor con su cuadro de texto, el cartel del programa, una casilla de nieve, el cartel del
 * final, el trozo de mapa por el que anda el presentador, él y la hierba alta -> assets/lessons/, y qué casillas son hierba -> lessons.json.
 */
export const lessonsExtractor: Extractor = {
  name: 'lessons',
  games: ['firered'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { original } = ctx;
    if (!original) return { name: 'lessons', outputs: [], count: 0, warnings: ['Falta el decompilado de Rojo Fuego (POKEFIRERED_PATH)'] };
    const outputs: string[] = [];
    const save = (name: string, img: RgbaImage): void => {
      const path = `lessons/${name}.png`;
      writeBinary(join(ctx.assetsDir, path), encodeRgba(img.width, img.height, img.rgba));
      outputs.push(path);
    };
    const code = original.read('src/teachy_tv.c');
    const palette = loadPalette(original.path(`${DIR}/palettes.pal`));
    const tiles = readTiles(original.path(`${DIR}/tiles.png`), 4);
    const compose = (map: Buffer, widthTiles = WIDTH, heightTiles = HEIGHT): RgbaImage => composeBg({ tiles, map, palette, widthTiles, heightTiles });
    const screen = compose(Buffer.from(readFileSync(original.path(`${DIR}/screen.bin`))));
    // El cuadro de texto (sWindowTemplates[0]), lleno con el color 12 de su paleta (FillWindowPixelBuffer(0, 0xCC)).
    const window = /\.tilemapLeft = (\d+),\s*\.tilemapTop = (\d+),\s*\.width = (\d+),\s*\.height = (\d+),\s*\.paletteNum = (\d+)/.exec(code)?.slice(1).map(Number) ?? [];
    const [left = 0, top = 0, width = 0, height = 0, pal = 0] = window;
    const fill = palette[pal * 16 + 12] ?? [0, 0, 0];
    for (let y = top * 8; y < (top + height) * 8; y++) for (let x = left * 8; x < (left + width) * 8; x++) screen.rgba.set([...fill, 255], (y * screen.width + x) * 4);
    save('frame', screen);
    save('title', compose(Buffer.from(readFileSync(original.path(`${DIR}/title.bin`)))));
    // TeachyTvGenBg2FlickerTile: la casilla de la nieve, que cada fotograma se da la vuelta como quiere.
    const snow = Number(/<< 10\) \+ (0x[0-9A-F]+)/i.exec(code)?.[1] ?? 0);
    save('snow', compose(tilemap([snow], 1), 1, 1));
    const end = [...(/sBg1EndGraphic\[\]\s*=\s*\{([^}]*)\}/.exec(code)?.[1] ?? '').matchAll(/0x[0-9A-F]+/gi)].map((m) => entry(Number(m[0])));
    save('end', compose(tilemap(end, end.length / 2), end.length / 2, 2));
    save('field', mapPiece(ctx, FIELD));
    const host = new ObjectEventGraphicsReader(ctx.source).read('teachy_tv_host');
    if (host) save('host', hstack(host.frames));
    save('grass', spriteRgba(original.path('graphics/field_effects/pics/tall_grass.png'), loadPalette(original.path('graphics/field_effects/palettes/general_1.pal'))));
    const cells = [...(/sGrassAnimArray\[\]\s*=\s*\{([^}]*)\}/.exec(code)?.[1] ?? '').matchAll(/\d/g)].map((m) => Number(m[0]));
    const out = join(ctx.dataDir, 'lessons.json');
    writeJson(out, { grass: Array.from({ length: cells.length / FIELD.width }, (_, row) => cells.slice(row * FIELD.width, (row + 1) * FIELD.width).join('')) });
    return { name: 'lessons', outputs: [out, ...outputs], count: outputs.length, warnings: host ? [] : ['Sin dibujos del presentador (OBJ_EVENT_GFX_TEACHY_TV_HOST)'] };
  },
};
