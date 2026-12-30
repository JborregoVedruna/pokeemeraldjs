import type { PokemonData } from './PokemonInstance';

/**
 * Récords de tamaño (pokemon_size_record.c): el tamaño de un Pokémon sale de su altura de especie y de un número de
 * 16 bits hecho con su personalidad y sus IV. Se guarda ese número (no el tamaño) en una variable del juego.
 */

/** sBigMonSizeTable: { multiplicador base, divisor, inicio del tramo (u16) }. */
const SIZE_TABLE: readonly (readonly [number, number, number])[] = [
  [290, 1, 0], [300, 1, 10], [400, 2, 110], [500, 4, 310], [600, 20, 710], [700, 50, 2710], [800, 100, 7710], [900, 150, 17710],
  [1000, 150, 32710], [1100, 100, -17826 & 0xffff], [1200, 50, -7826 & 0xffff], [1300, 20, -2826 & 0xffff], [1400, 5, -826 & 0xffff],
  [1500, 2, -326 & 0xffff], [1600, 1, -126 & 0xffff], [1700, 1, -26 & 0xffff],
];

/** DEFAULT_MAX_SIZE: el récord de partida (el de Marco). */
export const DEFAULT_SIZE_RECORD = 0x8000;

/** COMPARE_SIZE_*: lo que devuelve CompareMonSize en VAR_RESULT. */
export const SIZE_COMPARE = { none: 0, incorrectSpecies: 1, smaller: 2, larger: 3 } as const;

/** GetBoxMonSizeHash (truncado a u16 como lo guarda CompareMonSize). */
export const sizeHash = (mon: Pick<PokemonData, 'personality' | 'ivs'>): number => {
  const personality = mon.personality & 0xffff;
  const iv = (v: number): number => v & 0xf;
  const hi = ((iv(mon.ivs.attack) ^ iv(mon.ivs.defense)) * iv(mon.ivs.hp)) ^ (personality & 0xff);
  const lo = ((iv(mon.ivs.spAttack) ^ iv(mon.ivs.spDefense)) * iv(mon.ivs.speed)) ^ (personality >> 8);
  return ((hi << 8) + lo) & 0xffff;
};

/** TranslateBigMonSizeTableIndex. */
const tableIndex = (value: number): number => {
  let i = 1;
  for (; i < 15; i++) if (value < (SIZE_TABLE[i]?.[2] ?? 0)) return i - 1;
  return i;
};

/**
 * GetMonSize: el tamaño en centésimas de decímetro a partir de la altura de la especie (dm) y del número. Las cuentas
 * van en u64 como en el original: con un número de 65410 a 65509 el tramo es el 15 y la resta da la vuelta (sale
 * enorme), y el resultado se queda en u32.
 */
export const monSize = (heightDm: number, value: number): number => {
  const [base, divisor, start] = SIZE_TABLE[tableIndex(value)] ?? SIZE_TABLE[0]!;
  const U64 = (1n << 64n) - 1n;
  const factor = (BigInt(base) + ((BigInt(value) - BigInt(start)) & U64) / BigInt(divisor)) & U64;
  return Number(((BigInt(heightDm) * factor) & U64) / 10n & 0xffffffffn);
};

/**
 * FormatMonSizeRecord + ConvertMonHeightToImperialString (UNITS_IMPERIAL) sin los códigos de alineado:
 * pies, ' y las pulgadas con dos cifras y ".
 */
export const formatSizeRecord = (size: number): string => {
  const dm = Math.floor(size / 100);
  let tenths = Math.floor(((dm * 10000) >>> 0) / 254);
  if (tenths % 10 >= 5) tenths += 10;
  const feet = Math.floor(tenths / 120);
  const inches = Math.floor((tenths - feet * 120) / 10);
  return `${feet}'${String(inches).padStart(2, '0')}"`;
};

/** Un tamaño en décimas de pulgada (LengthConvertToImperial de los juegos de DS). */
export const sizeInTenths = (size: number): number => {
  // De décimas de milímetro a centésimas de pulgada, y se redondea la última cifra.
  const hundredths = Math.floor((size * 1000) / 254);
  return Math.floor((hundredths + 5) / 10);
};

/** CompareMonSize: si el elegido es de la especie y más grande que el récord, el número nuevo. */
export const compareSize = (
  mon: Pick<PokemonData, 'personality' | 'ivs' | 'speciesId' | 'isEgg'> | null,
  species: string,
  heightDm: number,
  record: number,
): { readonly result: number; readonly size: string | null; readonly record: number } => {
  if (!mon) return { result: SIZE_COMPARE.none, size: null, record };
  if (mon.isEgg || mon.speciesId !== species) return { result: SIZE_COMPARE.incorrectSpecies, size: null, record };
  const value = sizeHash(mon);
  const size = monSize(heightDm, value);
  const text = formatSizeRecord(size);
  if (size <= monSize(heightDm, record)) return { result: SIZE_COMPARE.smaller, size: text, record };
  return { result: SIZE_COMPARE.larger, size: text, record: value };
};
