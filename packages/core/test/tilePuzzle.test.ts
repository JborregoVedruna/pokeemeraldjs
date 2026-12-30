import { describe, expect, it } from 'vitest';
import { TilePuzzleGame, type TilePuzzleBoard, type TilePuzzlePiece } from '../src';

/** El dibujo hecho, con esas piezas cambiadas. */
const board = (changes: Readonly<Record<number, Partial<TilePuzzlePiece>>> = {}): TilePuzzleBoard => ({
  hint: 'pista', flag: 'FLAG_X', pieces: Array.from({ length: 16 }, (_, i) => ({ x: (i % 4) + 1, y: Math.floor(i / 4) + 1, turns: 0, fixed: !(i in changes), ...changes[i] })),
});

describe('el puzle de piezas', () => {
  it('se resuelve con todas en su sitio y derechas', () => {
    const game = new TilePuzzleGame(board({ 0: { x: 0, y: 1, turns: 3 }, 5: { x: 5, y: 2 } }));
    expect([game.solved, game.at(0, 1), game.at(1, 1)]).toEqual([false, 0, -1]);
    expect(game.move(0, 1, 1)).toBe(true);
    expect(game.turn(0)).toBe(true);
    expect([game.pieces[0], game.solved]).toEqual([{ x: 1, y: 1, turns: 0, fixed: false }, false]);
    expect(game.move(5, 2, 2)).toBe(true);
    expect(game.solved).toBe(true);
    // Girada hacia atrás, ya no.
    expect(game.turn(5, true)).toBe(true);
    expect([game.pieces[5]!.turns, game.solved]).toEqual([3, false]);
  });

  it('no se deja encima de otra, en una esquina ni fuera, y las fijas no se tocan', () => {
    const game = new TilePuzzleGame(board({ 0: { x: 0, y: 1 } }));
    expect([game.movable(0), game.movable(1), game.movable(-1)]).toEqual([true, false, false]);
    expect([game.move(0, 2, 1), game.move(0, 0, 0), game.move(0, 5, 5), game.move(0, 6, 1), game.move(0, -1, 1), game.move(1, 0, 2), game.move(99, 0, 2)]).toEqual(Array(7).fill(false));
    expect([game.turn(1), game.turn(99)]).toEqual([false, false]);
    // En su misma casilla sí.
    expect(game.move(0, 0, 1)).toBe(true);
    expect([game.inside(5, 0), game.inside(0, 5), game.inside(3, 0)]).toEqual([false, false, true]);
  });
});
