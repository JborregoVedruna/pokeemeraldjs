import { afterAll, describe, expect, it } from 'vitest';
import { decodeOwnRgba } from '../../src/lib/png';
import { photoPictures, photoTexts, readPhotos } from '../../src/heartgold/photos';
import { cleanUp, narcOf, sourceOf } from './nitro';
import { single } from './translate.kit';

afterAll(cleanUp);

const DATA = 'files/data/photo_data.json';
const spots = JSON.stringify({ photos: [{ map: 'MAP_A', icon: 5, x: 40, y: 50, subject: 0 }, { map: 'MAP_B', icon: 1, x: 3, y: 4, subject: 'SPRITE_GSLEADER1' }] });
/** Una pantalla de 256 × 256 con las casillas que diga `tileAt`. */
const screen = (tileAt: (column: number, row: number) => number): Buffer => {
  const out = Buffer.alloc(0x24 + 32 * 32 * 2);
  out.writeUInt16LE(256, 0x18);
  out.writeUInt16LE(256, 0x1a);
  for (let i = 0; i < 32 * 32; i++) out.writeUInt16LE(tileAt(i % 32, i >> 5), 0x24 + i * 2);
  return out;
};

describe('los fotógrafos y el álbum', () => {
  it('cada sitio, contado desde la esquina de su mapa y con quien posa', () => {
    const warnings: string[] = [];
    const photos = readPhotos(sourceOf({ [DATA]: spots }), (map) => (map === 'MAP_A' ? { name: 'A', origin: { x: 32, z: 32 } } : null), (m) => warnings.push(m));
    expect(photos).toEqual({ max: 36, shutter: 'seq_se_gs_shutter', spots: [{ map: 'A', x: 8, y: 18, icon: 5 }, { map: '', x: 3, y: 4, icon: 1, subject: 'gsleader1' }] });
    expect(warnings).toEqual(['Foto en un mapa que no está: MAP_B']);
    expect(readPhotos(sourceOf({}), () => null, () => undefined)).toBeNull();
  });

  it('los textos, por su número', () => {
    expect(photoTexts(['EXIT', 'VIEW', 'DELETE'], (raw) => raw.toLowerCase())).toEqual({ 'photos.view': 'view', 'photos.delete': 'delete' });
  });

  it('la libreta, recortada y sin las cifras, y la tira de las fotos', () => {
    // La casilla n es toda del color n; la 0 no se ve.
    const tiles = Buffer.alloc(0x30 + 64 * 40);
    for (let n = 0; n < 40; n++) tiles.fill(n, 0x30 + n * 64, 0x30 + (n + 1) * 64);
    const palette = Buffer.alloc(0x28 + 512);
    for (let i = 0; i < 256; i++) palette.writeUInt16LE(i & 31, 0x28 + i * 2);
    // En la hoja, cada columna es de un color, y donde van las cifras hay otro. En las fotos, cada una es de su color.
    const page = screen((column, row) => (row === 16 && column === 3 ? 30 : 1 + (column % 20)));
    const icons = screen((column, row) => (column < 30 && row < 10 ? Math.floor(row / 5) * 6 + Math.floor(column / 5) : 0));
    const empty = Buffer.alloc(4);
    const pictures = photoPictures(sourceOf({ [DATA]: spots, 'files/a/1/7/1': narcOf(empty, empty, empty, empty, palette, tiles, page, empty, icons) }));
    expect(pictures.map((p) => p.path)).toEqual(['photos/page.png', 'photos/icons.png']);
    const [sheet, strip] = pictures.map((p) => decodeOwnRgba(p.png));
    expect([sheet?.width, sheet?.height, strip?.width, strip?.height]).toEqual([240, 160, 440, 40]);
    /** El rojo de un punto, de 0 a 31, y si se ve. */
    const at = (picture: typeof sheet, x: number, y: number): readonly [number, number] => [(picture?.rgba[(y * picture.width + x) * 4] ?? 0) >> 3, picture?.rgba[(y * picture.width + x) * 4 + 3] ?? 0];
    expect([at(sheet, 0, 0), at(sheet, 17, 130), at(strip, 0, 0)[1], at(strip, 45, 10), at(strip, 439, 39)]).toEqual([[2, 255], [3, 255], 0, [1, 255], [10, 255]]);
    expect(photoPictures(sourceOf({}))).toEqual([]);
  });

  it('las órdenes de los guiones', () => {
    expect(single('PhotoAlbumIsFull VAR_SPECIAL_RESULT')).toBe('specialvar VAR_RESULT PhotoAlbumIsFull');
    expect(single('CameronPhoto 86')).toContain('copyvar VAR_0x8004 86; special TakePhoto');
  });
});
