import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { caseImage, discTypes, hmColors, shadedRows } from '../lib/bagCases';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { crop, hstack, layered, loadPalette, spriteRgba, type RgbaImage } from '../lib/gbaGraphics';
import { composeBg, readTiles } from '../lib/introMovie';
import { writeBinary } from '../lib/io';
import { encodeRgba, type Rgb } from '../lib/png';

/** La pantalla, en casillas. */
const [WIDTH, HEIGHT] = [30, 20];

/** Un mapa con la paleta de unas filas cambiada (SetBgTilemapPalette). */
export const withRowPalette = (map: Buffer, top: number, height: number, palette: number): Buffer => {
  const out = Buffer.from(map);
  for (let i = top * 32; i < (top + height) * 32; i++) if (i % 32 < WIDTH) out.writeUInt16LE((out.readUInt16LE(i * 2) & 0xfff) | (palette << 12), i * 2);
  return out;
};

/** Las pantallas de los objetos que abren un bolsillo (el Tubo MT-MO y el Saco Bayas de pokefirered): sus fondos, los discos por tipo y el saco -> assets/cases/. */
export const bagCasesExtractor: Extractor = {
  name: 'bagCases',
  games: ['firered'],
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { original } = ctx;
    if (!original) return { name: 'bagCases', outputs: [], count: 0, warnings: ['Falta el decompilado de Rojo Fuego (POKEFIRERED_PATH)'] };
    const outputs: string[] = [];
    const save = (item: string, what: string, img: RgbaImage): void => {
      const path = caseImage(item, what);
      writeBinary(join(ctx.assetsDir, path), encodeRgba(img.width, img.height, img.rgba));
      outputs.push(path);
    };
    const file = (name: string): string => original.path(`graphics/${name}`);
    const map = (name: string): Buffer => Buffer.from(readFileSync(file(name)));
    /** Los fondos de un estuche con una paleta: normal, con la descripción oscurecida y lo de delante. */
    const backs = (item: string, gender: string, tiles: Uint8Array[], palette: readonly Rgb[], back: Buffer, code: string, front?: Buffer): void => {
      const compose = (m: Buffer): RgbaImage => composeBg({ tiles, map: m, palette, widthTiles: WIDTH, heightTiles: HEIGHT });
      const rows = shadedRows(original, code);
      rows.palettes.forEach((p, i) => save(item, `${i === 0 ? 'back' : 'shaded'}_${gender}`, layered([compose(withRowPalette(back, rows.top, rows.height, p))], palette[0])));
      if (front) save(item, `front_${gender}`, compose(front));
    };
    const caseTiles = readTiles(file('tm_case/tm_case.png'), 4);
    for (const gender of ['male', 'female']) backs('tm_case', gender, caseTiles, loadPalette(file(`tm_case/menu_${gender}.pal`)), map('tm_case/menu.bin'), 'src/tm_case.c', map('tm_case/tm_case.bin'));
    // Cada tipo tiene su paleta (LoadDiscTypePalettes); el dibujo, en gris, son la MT y la MO.
    const discColors = [...loadPalette(file('tm_case/disc_types_1.pal')), ...loadPalette(file('tm_case/disc_types_2.pal'))];
    save('tm_case', 'discs', hstack(discTypes(original).map(({ offset }) => spriteRgba(file('tm_case/disc.png'), discColors.slice(offset, offset + 16), 0xff, true))));
    save('tm_case', 'hm', crop(spriteRgba(file('tm_case/hm.png'), hmColors(original, loadPalette(file('interface/std_menu.pal'))), 0xff, true), 0, 0, 16, 12));
    const pouchTiles = readTiles(file('berry_pouch/background.png'), 4);
    const pouchColors = loadPalette(file('berry_pouch/background.png'));
    // Para ella solo cambia la primera paleta (gBerryPouchBgPal0FemaleOverride).
    backs('berry_pouch', 'male', pouchTiles, pouchColors, map('berry_pouch/background.bin'), 'src/berry_pouch.c');
    backs('berry_pouch', 'female', pouchTiles, [...loadPalette(file('berry_pouch/background_female.pal')), ...pouchColors.slice(16)], map('berry_pouch/background.bin'), 'src/berry_pouch.c');
    save('berry_pouch', 'pouch', spriteRgba(file('berry_pouch/berry_pouch.png')));
    return { name: 'bagCases', outputs, count: outputs.length, warnings: [] };
  },
};
