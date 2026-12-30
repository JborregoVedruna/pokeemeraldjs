/** La Caja Moda (src/save_fashion.c y src/field/fashion_case_gifts.c): los accesorios y los fondos para vestir a los Pokémon. */
import type { WardrobeData } from '@pokejs/core';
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
