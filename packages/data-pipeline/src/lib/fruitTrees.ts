import type { FruitTree } from '@pokejs/core';
import { designatedEntries, parseFields } from './c/structs';

/**
 * Los árboles de frutos (gApricornTrees, src/data/apricorns.h), por su número. En expansion hay sitio para ninguno
 * (APRICORN_TREE_COUNT es 0) y la entrada de ejemplo no cuenta.
 * @param kinds El objeto de cada APRICORN_*, de include/constants/apricorn_tree.h.
 */
export const fruitTrees = (code: string, constants: string): FruitTree[] => {
  const define = (name: string): number => Number(new RegExp(`#define\\s+${name}\\s+(\\d+)`).exec(constants)?.[1] ?? 0);
  const count = define('APRICORN_TREE_COUNT');
  const kinds = new Map([...constants.matchAll(/(APRICORN_\w+)\s*=\s*ITEM_(\w+)/g)].map((m) => [m[1] ?? '', (m[2] ?? '').toLowerCase()]));
  const trees: FruitTree[] = [];
  for (const { key, body } of designatedEntries(code.slice(code.indexOf('{', code.indexOf('gApricornTrees')) + 1), 'APRICORN_TREE_\\w+')) {
    const fields = parseFields(body);
    const id = define(key);
    if (id < count) trees[id] = { item: kinds.get(fields.get('apricornType') ?? '') ?? '', min: Number(fields.get('minimum')), max: Number(fields.get('maximum')) };
  }
  return trees;
};
