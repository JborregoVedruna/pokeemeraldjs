import type { PlayerState } from '../player/PlayerState';

/** Lo que tiene que pasar para que las tiendas vendan un objeto (shop_criteria.c); con varias cosas, todas. */
export interface ShopCriterion {
  /** Tener al menos esas medallas (ShopCriteriaByBadgeCount). */
  readonly badges?: number;
  /** Tener esa bandera (ShopCriteriaByFlag). */
  readonly flag?: string;
  /** Que esa variable llegue a ese valor (ShopCriteriaByVar). */
  readonly variable?: { readonly name: string; readonly atLeast: number };
}
/** Las condiciones de cada objeto, por su id; los que no están se venden siempre. */
export type ShopCriteria = Readonly<Record<string, ShopCriterion>>;

/** TryBuildDynamicShopItemList: de lo que tiene una tienda, lo que vende hoy. `badges`: las banderas de las medallas. */
export const onSale = (items: readonly string[], criteria: ShopCriteria | undefined, player: PlayerState, badges: readonly string[]): readonly string[] =>
  !criteria ? items : items.filter((constant) => {
    const rule = criteria[constant.replace(/^ITEM_/, '').toLowerCase()];
    if (!rule) return true;
    if (rule.badges !== undefined && badges.filter((flag) => player.hasFlag(flag)).length < rule.badges) return false;
    if (rule.flag !== undefined && !player.hasFlag(rule.flag)) return false;
    return !rule.variable || player.getVar(rule.variable.name) >= rule.variable.atLeast;
  });
