import { describe, expect, it } from 'vitest';
import { MapId, fruitsOn, onSale } from '../src';
import { MidRandom } from './battlePlay';
import { playerAt } from './playerAt';

describe('los árboles que dan frutos', () => {
  const trees = [{ item: 'red_apricorn', min: 1, max: 1 }, { item: 'blue_apricorn', min: 2, max: 6 }];
  it('tienen los suyos hasta que se cogen; el que no existe, ninguno', () => {
    const count = (id: number, picked: number[] = []) => fruitsOn(trees, picked, id, new MidRandom());
    expect([count(0), count(0, [0]), count(7), count(-1)]).toEqual([1, 0, 0, 0]);
    expect(count(1, [0])).toBeGreaterThanOrEqual(2);
    // El máximo no sale nunca, como en expansion.
    expect(fruitsOn(trees, [], 1, { nextInt: (n: number) => n - 1 } as never)).toBe(5);
  });
});

describe('las tiendas que cambian lo que venden', () => {
  const player = playerAt(MapId('Here')).setFlag('FLAG_M1').setFlag('FLAG_YA').setVar('VAR_X', 3);
  const badges = ['FLAG_M1', 'FLAG_M2'];
  const items = ['ITEM_POTION', 'ITEM_SUPER_POTION'];
  const sells = (rule: object) => onSale(items, { super_potion: rule }, player, badges).length === 2;
  it('por medallas, por bandera, por variable y todo a la vez', () => {
    expect([sells({ badges: 1 }), sells({ badges: 2 }), sells({ flag: 'FLAG_YA' }), sells({ flag: 'FLAG_NO' })]).toEqual([true, false, true, false]);
    expect([sells({ variable: { name: 'VAR_X', atLeast: 3 } }), sells({ variable: { name: 'VAR_X', atLeast: 4 } }), sells({ badges: 1, flag: 'FLAG_NO' })]).toEqual([true, false, false]);
    expect(onSale(items, undefined, player, badges)).toBe(items);
  });
});
