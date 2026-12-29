import { describe, expect, it } from 'vitest';
import { EMPTY_SEAL_CASE, Storage, capsuleSeals, giveRandomSeals, giveSeals, sealDelay, sealsFor, uniqueSeals, wearCapsule, withCapsule, withoutCapsule, type SealCase } from '../src';
import { makePlayer, makePokemon } from './helpers';

const seal = (id: number, x = 0, y = 0) => ({ id, x, y });
const RULES = { most: 5, gifts: 3 };

describe('los sellos de las Poké Balls', () => {
  it('se dan si caben, y se cuentan las clases', () => {
    const two = giveSeals(EMPTY_SEAL_CASE, 4, 2, 5);
    expect([two.owned, uniqueSeals(two), uniqueSeals(EMPTY_SEAL_CASE)]).toEqual([{ 4: 2 }, 1, 0]);
    // Con seis no caben: no se da ninguno.
    expect(giveSeals(two, 4, 4, 5)).toBe(two);
    expect(uniqueSeals(giveSeals(two, 4, -2, 5))).toBe(0);
  });

  it('al azar tocan tres huecos distintos, y con menos sitio, menos', () => {
    // Caben 5 del 1, 1 del 2 y 5 del 3: el hueco 5 es del 2. El repetido se vuelve a tirar.
    const draws = [0, 0, 5, 6];
    const box: SealCase = { owned: { 2: 4 }, capsules: [] };
    expect(giveRandomSeals(box, RULES, () => draws.shift() ?? 0)).toEqual({ ids: [1, 2, 3], box: { owned: { 1: 1, 2: 5, 3: 1 }, capsules: [] } });
    const full: SealCase = { owned: { 1: 5, 2: 5, 3: 4 }, capsules: [] };
    expect(giveRandomSeals(full, RULES, () => 0).ids).toEqual([3]);
    expect(giveRandomSeals({ ...full, owned: { ...full.owned, 3: 5 } }, RULES, () => 0).ids).toEqual([]);
  });

  it('los pegados en otras cápsulas no se pueden usar en esta', () => {
    const box = withCapsule({ owned: { 1: 3, 2: 1 }, capsules: [[seal(1)]] }, 2, [seal(1), seal(2)]);
    expect(box.capsules).toEqual([[seal(1)], [], [seal(1), seal(2)]]);
    expect([sealsFor(box, 0), sealsFor(box, 2), sealsFor(box, 1)]).toEqual([{ 1: 2, 2: 0 }, { 1: 2, 2: 1 }, { 1: 1, 2: 0 }]);
    expect(capsuleSeals(box, 9)).toEqual([]);
    // Pegado uno que ya no consta en la caja.
    expect(sealsFor({ owned: {}, capsules: [[seal(7)]] }, 1)).toEqual({ 7: -1 });
  });

  it('cada cápsula la lleva uno solo, y al ir a una caja se la quitan', () => {
    const party = [makePokemon('zigzagoon', 5), makePokemon('poochyena', 5), makePokemon('zigzagoon', 6)];
    const capsule = { id: 1, seals: [seal(1)] };
    const first = wearCapsule(party, 0, capsule);
    const second = wearCapsule(first, 1, capsule);
    expect([first.map((mon) => mon.capsule?.id), second.map((mon) => mon.capsule?.id)]).toEqual([[1, undefined, undefined], [undefined, 1, undefined]]);
    expect(withoutCapsule(party[0]!)).toBe(party[0]);
    const stored = Storage.deposit(makePlayer({ x: 0, y: 0 }, 'down', second), 1, 0);
    expect(stored.ok && Storage.boxContents(stored.value, 0)[0]).toMatchObject({ speciesId: 'poochyena' });
    expect(stored.ok && Storage.boxContents(stored.value, 0)[0]?.capsule).toBeUndefined();
  });

  it('tardan más cuanto más lejos del centro, menos las letras', () => {
    const timing = { letters: [50, 77], delays: [0, 8, 14, 20] } as const;
    expect([[1, 0], [1, 18], [1, 19], [1, 39], [1, 55], [1, 56], [1, 200], [50, 0], [77, 58]].map(([id, x]) => sealDelay(timing, seal(id!, x)))).toEqual([0, 0, 8, 14, 14, 20, 20, 8, 8]);
    expect([sealDelay({ letters: [1, 2], delays: [] }, seal(1)), sealDelay({ letters: [1, 2], delays: [] }, seal(3))]).toEqual([0, 0]);
  });
});
