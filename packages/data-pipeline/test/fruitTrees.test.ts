import { describe, expect, it } from 'vitest';
import { fruitTrees } from '../src/lib/fruitTrees';

describe('los árboles de Bonguris', () => {
  const code = `const struct ApricornTree gApricornTrees[APRICORN_TREE_COUNT] =\n{\n    [APRICORN_TREE_NONE] =\n    {\n        .minimum = 1,\n        .maximum = 3,\n        .apricornType = APRICORN_RED,\n    },\n    [APRICORN_TREE_B] = { .minimum = 2, .maximum = 2, .apricornType = APRICORN_BERRY_ORAN },\n};`;
  const constants = (count: number): string => `APRICORN_RED = ITEM_RED_APRICORN,\n APRICORN_BERRY_ORAN = ITEM_ORAN_BERRY,\n#define APRICORN_TREE_NONE 0\n#define APRICORN_TREE_B 1\n#define APRICORN_TREE_COUNT ${count}\n`;
  it('salen los que caben en la cuenta: sin sitio, ninguno', () => {
    expect(fruitTrees(code, constants(2))).toEqual([{ item: 'red_apricorn', min: 1, max: 3 }, { item: 'oran_berry', min: 2, max: 2 }]);
    expect(fruitTrees(code, constants(0))).toEqual([]);
  });
});
