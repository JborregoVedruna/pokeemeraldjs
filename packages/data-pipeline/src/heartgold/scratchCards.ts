/** Las tarjetas de rascar del Frente Batalla (`src/application/scratch_off_cards.c`): sus premios, sus textos y sus dibujos, puestos en la pantalla de GBA. */
import type { ScratchCardsRules } from '@pokejs/core';
import { encodeRgba } from '../lib/png';
import { drawCell, firstCells, shrink, type CellFiles } from './cells';
import type { Picture } from './characters';
import { unpackLz } from './lz';
import { readNarc } from './narc';
import { bounds, cut } from './pictures';
import type { HeartGoldSource } from './source';
import type { Texture } from './textures';

const DATA = 'asm/scratch_off_cards_data.s';
const FILES = 'files/a/2/0/5';
/** El banco de sus textos: si se deja la tarjeta, que no ha tocado nada y qué tarjeta se elige. */
export const SCRATCH_BANK = '0432';
const TEXTS = { stop: 6, lost: 11, select: 12 } as const;
const SOUNDS = { card: 'seq_se_pl_syu03', start: 'seq_se_pl_ug_020', scratch: 'seq_se_pl_kezuri', found: 'seq_se_dp_piroriro', win: 'seq_se_pl_call', lose: 'seq_se_dp_box03' } as const;
/** Las tarjetas que se compran juntas. */
const CARDS = 3;
/** Dónde deja el motor lo que ha tocado en cada una: el objeto y cuántos. */
export const SCRATCH_VARS = {
  items: Array.from({ length: CARDS }, (_, i) => `VAR_SPECIAL_SCRATCH_ITEM_${i}`), counts: Array.from({ length: CARDS }, (_, i) => `VAR_SPECIAL_SCRATCH_COUNT_${i}`),
} as const;
/** Los ficheros de los dibujos dentro de su NARC: las tarjetas entre las que se elige y lo que hay en las casillas. */
const PICTURES = { choices: { animations: 0x0a, cells: 0x0b, tiles: 0x0c, palette: 0x0d, size: 52, count: 4 }, icons: { animations: 0x1e, cells: 0x1f, tiles: 0x20, palette: 0x21, size: 32, count: 5 } } as const;

/** Las reglas; `undefined` si el decompilado no las trae. `itemOf`: el objeto de cada número. */
export const readScratchCards = (source: HeartGoldSource, itemOf: (n: number) => string | undefined): ScratchCardsRules | undefined => {
  if (!source.exists(DATA)) return undefined;
  const table = /gScratchOffCardsPrizeItems:([\s\S]*?)\n\s*\n/.exec(source.text(DATA))?.[1] ?? '';
  const bytes = [...table.matchAll(/0x[0-9A-F]{2}/gi)].map((m) => Number(m[0]));
  // Números de 16 bits; el último es un cero de relleno.
  const prizes = Array.from({ length: bytes.length >> 1 }, (_, i) => (bytes[2 * i] ?? 0) | ((bytes[2 * i + 1] ?? 0) << 8)).filter(Boolean).flatMap((n) => itemOf(n) ?? []);
  return { cards: CARDS, grand: { item: 'nugget', count: 1 }, prizes, count: 3, sounds: SOUNDS, variables: SCRATCH_VARS };
};

/** Los textos de la pantalla (`scratchCards.*`), con los renglones de GBA. */
export const scratchCardsTexts = (bank: readonly string[], fit: (raw: string) => string): Record<string, string> =>
  Object.fromEntries(Object.entries(TEXTS).map(([key, n]) => [`scratchCards.${key}`, fit((bank[n] ?? '').replace(/\{YESNO \d\}/, ''))]));

/** Los dibujos (`assets/scratch_cards`), cada juego en una tira; ninguno si el decompilado no los trae. */
export const scratchCardsPictures = (source: HeartGoldSource): Picture[] => {
  if (!source.exists(FILES)) return [];
  const files = readNarc(source.binary(FILES)).map(unpackLz);
  return Object.entries(PICTURES).map(([name, { animations, cells, tiles, palette, size, count }]): Picture => {
    const own = { tiles: files[tiles], palette: files[palette], cells: files[cells] } as CellFiles;
    const list = firstCells(files[animations] as Buffer);
    const rgba = new Uint8Array(size * count * size * 4);
    for (let i = 0; i < count; i++) {
      // Se quita lo vacío de alrededor; lo que no cabe se encoge sin deformarlo.
      const whole = drawCell(own, list[i] ?? i, 256);
      const box = bounds(whole);
      if (!box) continue;
      const [width, height] = [box.right - box.left + 1, box.bottom - box.top + 1];
      const scale = Math.min(1, size / Math.max(width, height));
      const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
      const tight = cut(whole, box.left, box.top, width, height);
      const drawn: Texture = scale < 1 ? shrink(tight, w, h) : tight;
      // Centrado en su cuadro.
      const [x, y] = [i * size + ((size - w) >> 1), (size - h) >> 1];
      for (let row = 0; row < h; row++) rgba.set(drawn.rgba.subarray(row * w * 4, (row + 1) * w * 4), ((y + row) * size * count + x) * 4);
    }
    return { path: `scratch_cards/${name}.png`, png: encodeRgba(size * count, size, rgba) };
  });
};
