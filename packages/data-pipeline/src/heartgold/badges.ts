/** Las dieciséis medallas de la ficha (a/0/4/9), encogidas a las de GBA. */
import { encodeRgba } from '../lib/png';
import { drawCell, firstCells, shrink } from './cells';
import type { Picture } from './characters';
import { bounds, cut } from './pictures';
import type { HeartGoldSource } from './source';

/** Lo que mide una medalla en la ficha de GBA. */
const SIZE = 16;
/** Sus piezas dentro del fichero (sTrainerCardObjFileIds de overlay_trainer_card_main_sprites.c). */
const FILES = { tiles: 46, palette: 30, cells: 58, animations: 59 } as const;

/** Todas en fila, las de Johto y después las de Kanto. */
export const badgePictures = (source: HeartGoldSource): Picture[] => {
  const narc = source.narc('a/0/4/9');
  const file = (n: number): Buffer => narc[n] ?? Buffer.alloc(0);
  const files = { tiles: file(FILES.tiles), palette: file(FILES.palette), cells: file(FILES.cells) };
  const first = firstCells(file(FILES.animations));
  const row = new Uint8Array(first.length * SIZE * SIZE * 4);
  first.forEach((cell, i) => {
    // Cada una brilla dando vueltas: vale el primer dibujo, recortado a un cuadrado centrado en lo que ocupa.
    const big = drawCell(files, cell, 64);
    const box = bounds(big);
    if (!box) return;
    const side = Math.max(box.right - box.left, box.bottom - box.top) + 1;
    const [x, y] = [Math.floor((box.left + box.right + 1 - side) / 2), Math.floor((box.top + box.bottom + 1 - side) / 2)];
    const small = shrink(cut(big, x, y, side, side), SIZE, SIZE);
    // A su hueco de la fila, renglón a renglón.
    for (let line = 0; line < SIZE; line++) row.set(small.rgba.subarray(line * SIZE * 4, (line + 1) * SIZE * 4), (line * first.length + i) * SIZE * 4);
  });
  return [{ path: 'trainer_card/badges.png', png: encodeRgba(first.length * SIZE, SIZE, row) }];
};
