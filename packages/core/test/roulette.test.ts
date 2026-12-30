import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RouletteGame, SeededRandom, type RouletteSelection } from '../src';

/** La ruleta, tirada a tirada, con las reglas de verdad: a cualquier hora, en las dos mesas y con y sin quien ayude. */
type Rules = ConstructorParameters<typeof RouletteGame>[0];
const { gameCorner } = JSON.parse(readFileSync(new URL('../../pokeemerald/public/data/game_config.json', import.meta.url), 'utf8')) as { gameCorner: { roulette: Rules } };
const rules = gameCorner.roulette;
const HOURS = [2, 5, 10, 12, 20];

describe('una tirada', () => {
  it.each([0, 1, 2, 3])('con la ayuda %i, la bola cae siempre en una casilla libre y el tablero se llena de una en una', (helpers) => {
    const landings = new Set<string>();
    for (const table of [0, 1]) for (const hour of HOURS) {
      const game = new RouletteGame(rules, table, false, 9999, 9999, helpers, new SeededRandom(table * 10 + hour + helpers));
      for (let i = 0; i < 60; i++) {
        // Se llena el tablero hasta que no queda sitio, para que rebote y tengan que ayudar.
        if (game.hitSlots.size >= game.slotCount) game.clearBoard();
        const before = new Set(game.hitSlots);
        const free = [...Array(game.slotCount).keys()].find((slot) => !before.has(slot))!;
        const { color, poke } = rules.wheel[free]!;
        const result = game.throwBall({ kind: 'square', color, poke }, i * 31, hour);
        expect([before.has(result.slot), game.hitSlots.size]).toEqual([false, before.size + 1]);
        expect(result.helper === null).toBe(result.landing !== 'helper');
        landings.add(result.landing);
      }
    }
    expect([...landings].sort()).toEqual(['adjacent', 'direct', 'helper']);
  });

  it('quien ayuda la acerca a lo apostado más veces que si no hay nadie', () => {
    // Todo ocupado menos cuatro casillas seguidas, una de ellas la apostada: hay varias a las que llevar la bola.
    const wins = (helpers: number): number => {
      let [won, moved] = [0, 0];
      for (let seed = 0; seed < 4000; seed++) {
        const game = new RouletteGame(rules, 0, false, 9999, 9999, helpers, new SeededRandom(seed));
        const open = [5, 6, 7, 8];
        for (let slot = 0; slot < game.slotCount; slot++) if (!open.includes(slot)) game.hitSlots.add(slot);
        const { color, poke } = rules.wheel[6]!;
        const result = game.throwBall({ kind: 'square', color, poke }, seed * 7, 12);
        // Solo cuentan las que mueve el Pokémon.
        if (result.landing !== 'helper') continue;
        moved++;
        if (result.won) won++;
      }
      return won / moved;
    };
    expect(wins(3)).toBeGreaterThan(wins(0) * 1.2);
  });
});

describe('la apuesta', () => {
  it('paga según lo que cubre y lo que queda, y no deja repetir lo ya salido', () => {
    const game = new RouletteGame(rules, 0, false, 100, 9999, 0, new SeededRandom(3));
    const square: RouletteSelection = { kind: 'square', color: 0, poke: 0 };
    const top = rules.multipliers.at(-1)!;
    expect([game.multiplier(square), game.multiplier({ kind: 'color', color: 0 }), game.multiplier({ kind: 'poke', poke: 0 })]).toEqual([top, rules.multipliers[1], rules.multipliers[2]]);
    game.hitSlots.add(game.slotOf(0, 0));
    expect([game.isSpent(square), game.multiplier(square)]).toEqual([true, 0]);
    expect(() => game.throwBall(square, 0, 12)).toThrow('selección agotada');
    expect(game.coins).toBe(100);
  });

  it('en la mesa especial se apuesta más; sin fichas no se juega y no se pasa del máximo', () => {
    const table = rules.tables[0]!;
    const special = new RouletteGame(rules, 0, true, table.specialMinBet, 9999, 0, new SeededRandom(1));
    expect([special.minBet, special.canPlay()]).toEqual([table.specialMinBet, true]);
    expect(new RouletteGame(rules, 0, false, table.minBet - 1, 9999, 0, new SeededRandom(1)).canPlay()).toBe(false);
    // Una columna y una fila enteras: gana seguro una de las dos en pocas tiradas, y el monedero se queda en el máximo.
    const rich = new RouletteGame(rules, 0, false, 9999, 9999, 0, new SeededRandom(5));
    for (let i = 0; i < 40; i++) {
      if (rich.roundOver) rich.clearBoard();
      const sel: RouletteSelection = i % 2 ? { kind: 'color', color: i % 3 } : { kind: 'poke', poke: i % 4 };
      if (rich.isSpent(sel)) continue;
      const before = rich.coins;
      const result = rich.throwBall(sel, i * 13, 15);
      expect(rich.coins).toBe(Math.min(9999, before - rich.minBet + result.payout));
      expect(result.won).toBe(rich.inSelection(result.slot, sel));
    }
    expect(rich.inSelection(99, { kind: 'color', color: 0 })).toBe(false);
  });
});
