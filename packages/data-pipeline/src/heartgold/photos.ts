/** Los fotógrafos y el álbum: dónde se hace cada foto (photo_data.json) y los dibujos de la libreta (el NARC 1/7/1). */
import type { PhotosConfig } from '@pokejs/core';
import { encodeRgba } from '../lib/png';
import type { Picture } from './characters';
import { graphicsOf } from './events';
import { cut, readPalette } from './pictures';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';

/** PHOTO_ALBUM_MAX. */
const MAX = 36;
const DATA = 'files/data/photo_data.json';
/** El banco de textos del álbum. */
export const PHOTO_BANK = '0000';
/** Los ficheros de la libreta: sus colores, sus casillas, las hojas y los dibujos de las fotos. */
const FILES = { narc: 'a/1/7/1', palette: 4, tiles: 5, page: 6, icons: 8 } as const;
/** Los dibujos de las fotos: cuántos hay (con el hueco vacío, el primero), cuántos por fila y lo que miden. */
const ICONS = { count: 11, across: 6, size: 40 } as const;
/** Desde dónde se recorta la libreta para que quepa en una pantalla de GBA, y las cifras de las páginas que trae escritas: `[x, y, ancho, alto]`. */
const PAGE = { x: 8, numbers: [[23, 124, 8, 12], [223, 124, 8, 12]] } as const;

/** Los textos del álbum, por su número en el banco. */
const TEXTS = { view: 1, delete: 2, move: 3, cancel: 4, whatDo: 6, switchWith: 7, switched: 8, askDelete: 9 } as const;

/** Un sitio de los que da el fichero. */
interface Spot { readonly map: string; readonly icon: number; readonly x: number; readonly y: number; readonly subject: string | number }

/** Los sitios de las fotos, con las casillas contadas desde la esquina de cada mapa. `placeOf`: el mapa en el que cae y su esquina. */
export const readPhotos = (source: HeartGoldSource, placeOf: (map: string, x: number, y: number) => { readonly name: string; readonly origin: { readonly x: number; readonly z: number } } | null, warn: (message: string) => void): PhotosConfig | null => {
  if (!source.exists(DATA)) return null;
  const spots = source.json<{ photos: Spot[] }>(DATA).photos.map(({ map, icon, x, y, subject }) => {
    const place = placeOf(map, x, y);
    if (!place) warn(`Foto en un mapa que no está: ${map}`);
    const at = place?.origin ?? { x: 0, z: 0 };
    return { map: place?.name ?? '', x: x - at.x, y: y - at.z, icon, ...(typeof subject === 'string' ? { subject: graphicsOf(subject) } : {}) };
  });
  return { max: MAX, spots, shutter: 'seq_se_gs_shutter' };
};

/** Los textos del álbum (`photos.*`), ya con los renglones de GBA. */
export const photoTexts = (bank: readonly string[], fit: (raw: string) => string): Record<string, string> =>
  Object.fromEntries(Object.entries(TEXTS).flatMap(([id, n]) => (bank[n] === undefined ? [] : [[`photos.${id}`, fit(bank[n])]])));

/** Pinta una pantalla de casillas de 256 colores. El color 0 no se ve. */
const paint = (tiles: Buffer, palette: Buffer, screen: Buffer): Texture => {
  const colors = readPalette(palette);
  const [width, height] = [screen.readUInt16LE(0x18), screen.readUInt16LE(0x1a)];
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    // Qué casilla va aquí y qué punto de ella es.
    const tile = screen.readUInt16LE(0x24 + ((y >> 3) * (width >> 3) + (x >> 3)) * 2) & 0x3ff;
    const color = tiles[0x30 + tile * 64 + (y & 7) * 8 + (x & 7)] ?? 0;
    if (color) rgba.set([...(colors[color] ?? [0, 0, 0]), 255], (y * width + x) * 4);
  }
  return { width, height, rgba };
};

/** Los dibujos del álbum: la libreta abierta y la tira de las fotos, con el hueco vacío el primero. */
export const photoPictures = (source: HeartGoldSource): Picture[] => {
  if (!source.exists(DATA)) return [];
  const files = source.narc(FILES.narc);
  /** Una de sus pantallas. */
  const screen = (n: number): Texture => paint(files[FILES.tiles] as Buffer, files[FILES.palette] as Buffer, files[n] as Buffer);
  const page = cut(screen(FILES.page), PAGE.x, 0, 240, 160);
  // Las cifras de las dos primeras páginas se borran con el blanco del papel de encima: el motor escribe las que tocan.
  for (const [left, top, width, height] of PAGE.numbers) {
    const paper = page.rgba.slice(((top - 1) * page.width + left - PAGE.x) * 4, ((top - 1) * page.width + left - PAGE.x) * 4 + 4);
    for (let y = top; y < top + height; y++) for (let x = left; x < left + width; x++) page.rgba.set(paper, (y * page.width + x - PAGE.x) * 4);
  }
  const all = screen(FILES.icons);
  const { count, across, size } = ICONS;
  const strip: Texture = { width: size * count, height: size, rgba: new Uint8Array(size * count * size * 4) };
  for (let i = 0; i < count; i++) {
    // Cada foto, de las filas del original a una sola tira.
    const icon = cut(all, (i % across) * size, Math.floor(i / across) * size, size, size);
    for (let y = 0; y < size; y++) strip.rgba.set(icon.rgba.subarray(y * size * 4, (y + 1) * size * 4), (y * strip.width + i * size) * 4);
  }
  /** Un dibujo con su nombre. */
  const picture = (name: string, { width, height, rgba }: Texture): Picture => ({ path: `photos/${name}.png`, png: encodeRgba(width, height, rgba) });
  return [picture('page', page), picture('icons', strip)];
};
