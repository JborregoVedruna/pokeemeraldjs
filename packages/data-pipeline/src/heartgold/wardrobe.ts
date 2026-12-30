/** La Caja Moda (src/save_fashion.c y src/field/fashion_case_gifts.c): los accesorios y los fondos para vestir a los Pokémon. */
import type { WardrobeData } from '@pokejs/core';
import { encodeRgba } from '../lib/png';
import type { Picture } from './characters';
import { readPalette } from './pictures';
import { paintScreen } from './screens';
import type { HeartGoldSource } from './source';

/** De dónde salen los regalos, y los bancos de los nombres: solos, con su artículo y los de los fondos. */
const GIFTS = 'src/field/fashion_case_gifts.c';
const BANKS = { accessory: '0216', article: '0217', backdrop: '0218' } as const;
/** Los dos textos de cuando el que sigue al jugador da uno: lo guarda, o no le cabe. */
const RECEIVED = { bank: '0040', received: 32, noRoom: 95 } as const;
/** De los primeros caben nueve de cada; de los demás, uno (FashionCase_CanGiveAccessory). */
const [MANY, MOST] = [61, 9] as const;

/** ¿Está en el decompilado? */
export const hasWardrobe = (source: HeartGoldSource): boolean => source.exists(GIFTS);

/** Cuántos hay y cuáles se regalan. */
export const readWardrobe = (source: HeartGoldSource, bank: (id: string) => readonly string[]): WardrobeData => {
  const code = source.text(GIFTS);
  const list = /sGiftAccessories\[\] = \{([^}]*)\}/.exec(code)?.[1] ?? '';
  return {
    limits: bank(BANKS.accessory).map((_, i) => (i < MANY ? MOST : 1)),
    backdrops: bank(BANKS.backdrop).length, giftBackdrops: Number(/u8 data\[(\d+)\]/.exec(code)?.[1] ?? 0),
    gifts: [...list.matchAll(/\d+/g)].map(([n]) => Number(n)), fanfare: 'SEQ_ME_ACCE',
  };
};

/** Los nombres y los avisos. */
export const wardrobeTexts = (bank: (id: string) => readonly string[], fit: (raw: string) => string): Record<string, string> => ({
  ...Object.fromEntries(Object.entries(BANKS).flatMap(([kind, id]) => bank(id).map((name, i) => [`wardrobe.${kind}.${i}`, fit(name)]))),
  'wardrobe.received': fit(bank(RECEIVED.bank)[RECEIVED.received] ?? ''), 'wardrobe.no_room': fit(bank(RECEIVED.bank)[RECEIVED.noRoom] ?? ''),
});

/** Los dibujos: la paleta de los accesorios y cuál de sus tres usa cada uno, el primero de los accesorios y el primero de los fondos. */
const ART = { narc: 'a/0/2/6', palette: 0, banks: 235, accessory: 1, backdrop: 134 } as const;
/** El cuadro en el que va cada accesorio, los que caben en una fila de la lámina y lo que mide un fondo. */
const [PIECE, COLUMNS, SCENE] = [64, 10, { width: 112, height: 128 }] as const;

/** La lámina de los accesorios, cada uno en medio de su cuadro, y la de los fondos, en fila. */
export const wardrobePictures = (source: HeartGoldSource, { limits, backdrops }: WardrobeData): Picture[] => {
  if (!source.exists(`files/${ART.narc}`)) return [];
  const files = source.narc(ART.narc);
  const file = (n: number): Buffer => files[n] ?? Buffer.alloc(0);
  const colors = readPalette(file(ART.palette));
  const [width, height] = [PIECE * COLUMNS, PIECE * Math.ceil(limits.length / COLUMNS)];
  const pieces = new Uint8Array(width * height * 4);
  limits.forEach((_, id) => {
    const tiles = file(ART.accessory + id);
    // Lo que mide va en casillas, y sus puntos, renglón a renglón (no por casillas).
    const [high, wide] = [tiles.readUInt16LE(0x18) * 8, tiles.readUInt16LE(0x1a) * 8];
    const [left, top] = [(id % COLUMNS) * PIECE + (PIECE - wide) / 2, Math.floor(id / COLUMNS) * PIECE + (PIECE - high) / 2];
    for (let i = 0; i < wide * high; i++) {
      const color = ((tiles[0x30 + (i >> 1)] ?? 0) >> ((i & 1) * 4)) & 15;
      if (color) pieces.set([...(colors[(file(ART.banks)[id] ?? 0) * 16 + color] ?? [0, 0, 0]), 255], ((top + Math.floor(i / wide)) * width + left + (i % wide)) * 4);
    }
  });
  const scenes = new Uint8Array(SCENE.width * backdrops * SCENE.height * 4);
  for (let n = 0; n < backdrops; n++) {
    // Cada uno lleva cuatro ficheros: sus casillas, su paleta, su mapa y otro mapa con el que se mueve.
    const [tiles, palette, screen] = [0, 1, 2].map((k) => file(ART.backdrop + n * 4 + k)) as [Buffer, Buffer, Buffer];
    const { rgba } = paintScreen({ tiles, palette, screen });
    for (let y = 0; y < SCENE.height; y++) scenes.set(rgba.subarray(y * SCENE.width * 4, (y + 1) * SCENE.width * 4), (y * backdrops + n) * SCENE.width * 4);
  }
  return [{ path: 'fashion/accessories.png', png: encodeRgba(width, height, pieces) }, { path: 'fashion/backdrops.png', png: encodeRgba(SCENE.width * backdrops, SCENE.height, scenes) }];
};
