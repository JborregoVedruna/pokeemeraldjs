import { describe, expect, it } from 'vitest';
import { FlipCardsGame, type FlipCardsBoard, type FlipCardsRules } from '../src';

const board = (bombs: number, twos: number, threes: number, maxFreePerLine = 99, maxFree = 99): FlipCardsBoard => ({ bombs, twos, threes, maxFreePerLine, maxFree });
/** Ocho niveles con un solo tablero, sin bombas y con un dos: se gana levantándolo. */
const EASY: FlipCardsRules = { levels: Array.from({ length: 8 }, () => [board(0, 1, 0)]) };
/** Un azar que da esos números por orden y luego vuelve a empezar. */
const list = (...numbers: number[]) => {
  let i = 0;
  return { nextInt: (max: number) => numbers[i++ % numbers.length]! % max } as never;
};
const start = (rules: FlipCardsRules, random: never, coins = 0, max = 50000): FlipCardsGame => new FlipCardsGame(rules, coins, max, random);

describe('levantar cartas', () => {
  it('reparte, cuenta cada línea, y las cartas multiplican lo que se lleva', () => {
    // El tablero 0 y, por orden: bomba en la 0, dos en la 1 y tres en la 6.
    const game = start({ levels: [[board(1, 1, 1)]] }, list(0, 0, 1, 6));
    expect(game.deal()).toBe(0);
    expect(game.cards.map((c) => c.value).slice(0, 7)).toEqual([0, 2, 1, 1, 1, 1, 3]);
    expect([game.rows[0], game.rows[1], game.rows[2], game.columns[0], game.columns[1]]).toEqual([{ points: 5, bombs: 1 }, { points: 7, bombs: 0 }, { points: 5, bombs: 0 }, { points: 4, bombs: 1 }, { points: 8, bombs: 0 }]);
    expect([game.flip(1), game.payout, game.cleared]).toEqual([2, 2, false]);
    expect([game.flip(2), game.payout, game.flip(6), game.payout, game.cleared]).toEqual([1, 2, 3, 6, true]);
    // Ni las levantadas ni las que no existen.
    expect([game.flip(1), game.flip(99), game.mark(1, 0), game.mark(99, 0)]).toEqual([null, null, false, false]);
    game.collect(2);
    expect([game.coins, game.payout]).toEqual([2, 4]);
    game.collect();
    expect([game.coins, game.payout]).toEqual([6, 0]);
  });

  it('la bomba lo pierde todo', () => {
    const game = start({ levels: [[board(1, 1, 0)]] }, list(0, 0, 1));
    game.deal();
    game.flip(1);
    expect([game.flip(0), game.payout, game.cleared]).toEqual([0, 0, false]);
  });

  it('las marcas se ponen y se quitan, y se van al levantar la carta', () => {
    const game = start(EASY, list(0, 3));
    game.deal();
    expect([game.mark(4, 0), game.mark(4, 2), game.cards[4]!.marks]).toEqual([true, true, [true, false, true, false]]);
    game.mark(4, 0);
    expect(game.cards[4]!.marks).toEqual([false, false, true, false]);
    game.flip(4);
    expect(game.cards[4]!.marks).toEqual([false, false, false, false]);
  });

  it('ni lo ganado ni las fichas pasan del máximo, y con él no se juega', () => {
    const game = start({ levels: [[board(0, 0, 5)]] }, list(0, 0, 1, 2, 3, 4), 95, 100);
    game.deal();
    for (let i = 0; i < 5; i++) game.flip(i);
    expect([game.payout, game.cleared, game.full]).toEqual([100, true, false]);
    game.collect();
    expect([game.coins, game.full]).toEqual([100, true]);
  });

  it('da miedo la que tiene casi todo bombas a su lado', () => {
    // Bombas en las 0, 1, 2 y 9: en la columna de la 4 y la fila de la 3 hay.
    const game = start({ levels: [[board(4, 0, 0)]] }, list(0, 0, 1, 2, 9));
    game.deal();
    // De la fila 0 quedan cinco y tres son bombas: aún no.
    expect(game.risky(4)).toBe(false);
    game.flip(3);
    expect(game.risky(4)).toBe(true);
    // Sin bombas en su columna, nunca; y también vale que sea la columna la peligrosa.
    expect([game.risky(8), game.risky(24)]).toEqual([false, false]);
    const column = start({ levels: [[board(4, 0, 0)]] }, list(0, 0, 5, 10, 21));
    column.deal();
    column.flip(15);
    expect(column.risky(20)).toBe(true);
  });

  it('si regala demasiado se reparte otra vez, y si no hay manera, se conforma', () => {
    // El primer reparto deja el dos en una línea sin bombas; el segundo, no.
    const game = start({ levels: [[board(2, 1, 0, 9, 1)]] }, list(0, 0, 1, 24, 0, 6, 1));
    game.deal();
    expect(game.cards.flatMap((c, i) => (c.value === 1 ? [] : [[i, c.value]]))).toEqual([[0, 0], [1, 2], [6, 0]]);
    const line = start({ levels: [[board(0, 2, 0, 2, 9)]] }, list(0, 0, 1, 0, 6));
    line.deal();
    // Dos en la misma fila son demasiadas; en filas y columnas distintas, no.
    expect(line.cards.flatMap((c, i) => (c.value === 2 ? [i] : []))).toEqual([0, 6]);
    // Un azar que siempre da el mismo sitio no puede poner la segunda.
    const stuck = start({ levels: [[board(2, 0, 0)]] }, list(0));
    stuck.deal();
    expect(stuck.cards.filter((c) => c.value === 0)).toHaveLength(1);
  });

  describe('el nivel de la mano siguiente', () => {
    /** Juega una mano con tantas cartas levantadas. */
    const round = (game: FlipCardsGame, outcome: 'quit' | 'won' | 'lost', flips = 0): number => {
      for (let i = 0; i < flips; i++) game.flip(i);
      game.finish(outcome);
      return game.deal();
    };
    it('se sube ganando, y se baja hasta el número de cartas levantadas', () => {
      const game = start(EASY, list(0, 24));
      game.deal();
      expect([round(game, 'quit', 9), round(game, 'won'), round(game, 'won'), round(game, 'won'), game.level]).toEqual([0, 1, 1, 1, 4]);
      // Con cuatro se queda, con dos baja al 2 y sin ninguna, al 1.
      expect([round(game, 'lost', 4), round(game, 'lost', 2), round(game, 'quit')]).toEqual([0, -2, -1]);
    });
    it('del último no se pasa, y a él se llega ganando el anterior no, sino con cinco manos buenas', () => {
      const game = start(EASY, list(0, 24));
      game.deal();
      for (let i = 0; i < 4; i++) round(game, 'won', 8);
      expect(game.level).toBe(5);
      expect([round(game, 'quit', 8), game.level, round(game, 'won'), game.level]).toEqual([3, 8, 0, 8]);
      // Desde el 7, ganando, se sigue en el 7.
      expect([round(game, 'lost', 7), round(game, 'won')]).toEqual([-1, 0]);
    });
  });

  it('un nivel sin tableros es un fallo de los datos', () => {
    expect(() => start({ levels: [[]] }, list(0)).deal()).toThrow('El nivel 1 no tiene tableros');
  });
});
