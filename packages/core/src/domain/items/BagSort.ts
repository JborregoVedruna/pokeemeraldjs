import type { ItemStack } from './Inventory';
import type { Item, Pocket } from './Item';

/** Cómo se ordena un bolsillo de la mochila con START (enum BagSortOptions). */
export type BagSort = 'name' | 'type' | 'amount' | 'index';

/** Lo que se puede elegir en cada bolsillo (sBagMenuSort*); null es un hueco de la rejilla. */
export const BAG_SORTS: Readonly<Record<Pocket, readonly (BagSort | 'cancel' | null)[]>> = {
  items: ['name', 'type', 'amount', 'cancel'],
  key_items: ['name', 'cancel'],
  poke_balls: ['name', 'amount', null, 'cancel'],
  tm_hm: ['name', 'amount', 'index', 'cancel'],
  berries: ['name', 'amount', 'index', 'cancel'],
};

/**
 * SortItemsInBag: por nombre (en MT y MO, el del movimiento), por tipo (los que no tienen, al final), por cantidad (de más
 * a menos) o por número; los empates, por nombre.
 */
export const sortStacks = (stacks: readonly ItemStack[], by: BagSort, itemOf: (id: string) => Item | undefined, nameOf: (id: string) => string): readonly ItemStack[] => {
  const byName = (a: ItemStack, b: ItemStack): number => {
    const [x, y] = [nameOf(String(a.itemId)), nameOf(String(b.itemId))];
    return x < y ? -1 : x > y ? 1 : 0;
  };
  // Las MO van detrás de las MT.
  const index = (s: ItemStack): number => (itemOf(String(s.itemId))?.number ?? 0) + (String(s.itemId).startsWith('hm_') ? 1000 : 0);
  const type = (s: ItemStack): number => itemOf(String(s.itemId))?.sortType ?? Number.MAX_SAFE_INTEGER;
  return [...stacks].sort((a, b) => {
    if (by === 'index') return index(a) - index(b);
    if (by === 'amount') return b.quantity - a.quantity || byName(a, b);
    if (by === 'type') return type(a) - type(b) || byName(a, b);
    return byName(a, b);
  });
};
