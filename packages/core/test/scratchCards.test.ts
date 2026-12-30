import { describe, expect, it } from 'vitest';
import { SCRATCH_WILDCARD, ScratchCard, SeededRandom, type RandomSource } from '../src';

const RULES = { grand: { item: 'nugget', count: 1 }, prizes: ['a', 'b', 'c', 'd', 'e'], count: 3 } as const;
/** Un azar que siempre saca lo primero: los comodines quedan en las dos primeras casillas. */
const first = { nextInt: () => 0 } as unknown as RandomSource;

describe('las tarjetas de rascar', () => {
  it('lleva dos comodines, tres de un dibujo y dos de otros dos, y el premio gordo en uno', () => {
    for (let seed = 1; seed < 40; seed++) {
      const card = new ScratchCard(RULES, new SeededRandom(seed));
      const counts = [0, 1, 2, 3, 4].map((s) => card.cells.filter((c) => c === s).length);
      expect(counts[SCRATCH_WILDCARD]).toBe(2);
      expect(counts.slice(0, 4).sort()).toEqual([0, 2, 2, 3]);
      expect(card.prizes.filter((p) => p.item === 'nugget')).toEqual([RULES.grand]);
      // Los demás no se repiten.
      expect(new Set(card.prizes.map((p) => p.item)).size).toBe(4);
      expect(card.prizes.filter((p) => p.count === 3)).toHaveLength(3);
    }
  });

  it('se rascan tres casillas distintas y ya no se puede más', () => {
    const card = new ScratchCard(RULES, first);
    expect(card.cells).toEqual([4, 4, 0, 0, 0, 1, 1, 2, 2]);
    expect([card.scratch(2), card.scratch(2), card.scratch(9), card.over, card.matching]).toEqual([true, false, false, false, false]);
    expect([card.scratch(3), card.matching, card.prize]).toEqual([true, true, null]);
    expect([card.scratch(4), card.over, card.scratch(5)]).toEqual([true, true, false]);
    expect([card.revealed, card.prize]).toEqual([[2, 3, 4], RULES.grand]);
  });

  it.each([[[0, 2, 3], 0], [[5, 1, 6], 1], [[0, 1, 7], 2], [[2, 5, 0], null], [[2, 3, 5], null]] as const)('las casillas %j dan el premio %j', (cells, prize) => {
    const card = new ScratchCard(RULES, first);
    for (const cell of cells) card.scratch(cell);
    expect(card.prize).toEqual(prize === null ? null : card.prizes[prize]);
  });

  it('sin premios bastantes, da el gordo', () => {
    expect(new ScratchCard({ ...RULES, prizes: [] }, first).prizes.map((p) => p.item)).toEqual(Array(4).fill('nugget'));
  });
});
