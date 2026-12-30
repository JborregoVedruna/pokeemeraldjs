import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DoorArt } from '@pokejs/core';
import { parseFields } from './c/structs';
import { constToId } from './names';
import { parseJascPal } from './pal';
import { decodeIndexed, encodeRgba, type Rgb } from './png';
import type { SourceContext } from './SourceContext';
import type { TilesetCatalog, TilesetSizes } from './tileset';

const FILE = 'src/field_door.c';
const TILE = 8;
/** Los dibujos de una puerta que se abre: entreabierta, casi abierta y abierta. La cerrada es el propio mapa. */
const FRAMES = 3;
/** Lo que ocupa cada tamaño, en casillas, y si la que se pisa es la de la derecha (enum DoorSize). */
const SIZES: Readonly<Record<string, Pick<DoorArt, 'width' | 'height' | 'right'>>> = {
  DOOR_SIZE_1x1: { width: 1, height: 1 }, DOOR_SIZE_1x2: { width: 1, height: 2 }, DOOR_SIZE_2x2_LEFT: { width: 2, height: 2 }, DOOR_SIZE_2x2_RIGHT: { width: 2, height: 2, right: true },
};

/** Una fila de sDoorAnimGraphicsTable. */
interface DoorRow {
  readonly metatile: number;
  readonly tileset: string;
  readonly sound: string;
  readonly size: Pick<DoorArt, 'width' | 'height' | 'right'>;
  readonly png: string;
  /** La paleta de cada casilla de 8×8. */
  readonly palettes: readonly number[];
}

/** El dibujo de una puerta y el fichero donde va. */
export interface DoorImage {
  readonly art: DoorArt;
  readonly png: Buffer;
}

/** Las puertas que se abren y se cierran (field_door.c): cuáles son y sus dibujos, con los colores del sitio donde están. */
export class DoorCatalog {
  private readonly rows: readonly DoorRow[];
  private readonly made = new Map<string, DoorImage>();

  constructor(private readonly source: SourceContext, private readonly tilesets: TilesetCatalog, labels: ReadonlyMap<string, number>, private readonly sizes: TilesetSizes) {
    const text = source.readPreprocessed(FILE);
    const pictures = new Map([...text.matchAll(/(sDoorAnimTiles_\w+)\[\]\s*=\s*INC\w+\(\s*"([^"]+)"/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
    const palettes = new Map([...text.matchAll(/(sDoorAnimPalettes_\w+)\[\]\s*=\s*\{([^}]*)\}/g)].map((m) => [m[1] ?? '', (m[2] ?? '').split(',').map((n) => n.trim()).filter(Boolean).map(Number)]));
    // GetDoorSoundEffect: qué suena con cada tipo.
    const sounds = new Map([...text.matchAll(/sound == (DOOR_SOUND_\w+)\)\s*return (SE_\w+);/g)].map((m) => [m[1] ?? '', (m[2] ?? '').toLowerCase()]));
    const table = /sDoorAnimGraphicsTable\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(text)?.[1] ?? '';
    this.rows = [...table.matchAll(/\{([^{}]*\.metatileNum[^{}]*)\}/g)].flatMap((m) => {
      const field = parseFields(m[1] ?? '');
      const metatile = labels.get(field.get('metatileNum') ?? '');
      const size = SIZES[field.get('size') ?? ''];
      const png = pictures.get(field.get('tiles') ?? '');
      if (metatile === undefined || !size || !png) return [];
      return [{ metatile, size, png, tileset: (field.get('tileset') ?? '').replace('&', ''), sound: sounds.get(field.get('sound') ?? '') ?? 'se_door', palettes: palettes.get(field.get('palettes') ?? '') ?? [] }];
    });
  }

  /** Las puertas de un mapa con esos dos tilesets, por el metatile de la que se pisa. `used`: los que salen en él. */
  of(primary: string, secondary: string, used: ReadonlySet<number>): Map<number, DoorImage> {
    const out = new Map<number, DoorImage>();
    for (const row of this.rows) {
      // GetDoorGraphics: la primera de su tileset con ese metatile.
      if (out.has(row.metatile) || !used.has(row.metatile) || (row.tileset !== primary && row.tileset !== secondary)) continue;
      out.set(row.metatile, this.draw(row, primary, secondary));
    }
    return out;
  }

  /** Pinta una puerta con las paletas de esos tilesets: sus fotogramas, uno al lado de otro. */
  private draw(row: DoorRow, primary: string, secondary: string): DoorImage {
    // Los colores salen del primario o del secundario, según el número de la paleta: con los mismos, el dibujo es el mismo.
    const symbol = (index: number): string => (index < this.sizes.palettes ? primary : secondary);
    const name = [row.png.replace(/^.*\/|\.png$/g, ''), ...new Set(row.palettes.map((index) => constToId(symbol(index), 'gTileset_')))].join('-');
    const known = this.made.get(name);
    if (known) return { art: { ...known.art, ...row.size }, png: known.png };
    const { header, pixels } = decodeIndexed(readFileSync(join(this.source.root, row.png)));
    const colors = new Map<number, readonly Rgb[]>();
    for (const index of row.palettes) {
      const file = this.tilesets.resolve(symbol(index)).palettes[index];
      if (file && !colors.has(index)) colors.set(index, parseJascPal(readFileSync(join(this.source.root, file), 'utf8')));
    }
    const { width, height } = row.size;
    const [w, h] = [width * 2 * TILE, height * 2 * TILE];
    const rgba = new Uint8Array(w * FRAMES * h * 4);
    for (let frame = 0; frame < FRAMES; frame++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // La paleta va por casillas de 8×8, contadas por columnas de metatiles: las de arriba y luego las de debajo.
      const metatile = Math.floor(x / 16) * height + Math.floor(y / 16);
      const quarter = (Math.floor(y / TILE) % 2) * 2 + (Math.floor(x / TILE) % 2);
      const color = (pixels[(frame * h + y) * header.width + x] ?? 0) & 0xf;
      if (color === 0) continue;
      const [r, g, b] = colors.get(row.palettes[metatile * 4 + quarter] ?? 0)?.[color] ?? [0, 0, 0];
      rgba.set([r, g, b, 255], (y * w * FRAMES + frame * w + x) * 4);
    }
    const image: DoorImage = { art: { image: `doors/${name}.png`, sound: row.sound, ...row.size }, png: encodeRgba(w * FRAMES, h, rgba) };
    this.made.set(name, image);
    return image;
  }
}

/** ShouldUseMultiCorridorDoor: el sitio donde, con una flag puesta, se abre a la vez otra puerta, y las variables que dicen dónde está. */
export const twinDoor = (source: Pick<SourceContext, 'read'>, mapIds: { get(constant: string): string | undefined }): { readonly map: string; readonly flag: string } | null => {
  const body = /ShouldUseMultiCorridorDoor\(void\)\s*\{([\s\S]*?)\n\}/.exec(source.read(FILE))?.[1] ?? '';
  const flag = /FlagGet\((FLAG_\w+)\)/.exec(body)?.[1];
  const map = mapIds.get(/MAP_NUM\((MAP_\w+)\)/.exec(body)?.[1] ?? '');
  return flag && map ? { map, flag } : null;
};
