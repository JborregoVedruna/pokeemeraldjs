import { domainError, err, ok, type Result } from '../../shared/Result';
import { MAX_STACK } from '../items/Inventory';
import type { Item } from '../items/Item';
import type { PlayerState } from '../player/PlayerState';

/** MAX_MONEY de pokeemerald (include/money.h). */
export const MAX_MONEY = 999_999;
/** ITEM_SELL_FACTOR con I_SELL_VALUE_FRACTION = GEN_LATEST: se vende por 1/4 del precio. */
export const SELL_FACTOR = 4;

/** Precio de venta (0 = no se puede vender). */
export const sellPrice = (item: Item): number => (item.pocket === 'key_items' ? 0 : Math.floor(item.price / SELL_FACTOR));

/** ¿Se puede vender? */
export const canSell = (item: Item): boolean => sellPrice(item) > 0;

/** Cuántas unidades se pueden comprar como máximo (dinero y espacio en la mochila). */
export const maxPurchasable = (player: PlayerState, item: Item): number => {
  const space = MAX_STACK - player.inventory.quantityOf(item.id);
  const affordable = item.price === 0 ? MAX_STACK : Math.floor(player.data.money / item.price);
  return Math.max(0, Math.min(space, affordable));
};

/**
 * Regalo por compra (como la Premier Ball de I_PREMIER_BALL_BONUS = GEN_LATEST):
 * uno por cada 10 Balls de cualquier tipo compradas de una vez. Qué objeto se
 * regala lo decide la configuración del juego.
 */
export const bonusCount = (item: Item, quantity: number): number =>
  item.pocket === 'poke_balls' ? Math.floor(quantity / 10) : 0;

export interface Purchase {
  readonly player: PlayerState;
  readonly cost: number;
  /** Objetos de regalo (0 si no hay o no caben). */
  readonly bonus: number;
}

/** Compra `quantity` unidades: descuenta el dinero y las mete en la mochila. */
export const buy = (player: PlayerState, item: Item, quantity: number, bonusItem: Item | null): Result<Purchase> => {
  if (!Number.isInteger(quantity) || quantity <= 0) return err(domainError('mart.invalid_quantity', `Cantidad inválida: ${quantity}`));
  const cost = item.price * quantity;
  if (cost > player.data.money) return err(domainError('mart.not_enough_money', 'No tienes suficiente dinero'));
  const added = player.inventory.add(item.pocket, item.id, quantity);
  if (!added.ok) return err(domainError('mart.bag_full', 'No hay sitio en la mochila'));
  let inventory = added.value;
  let bonus = bonusItem ? bonusCount(item, quantity) : 0;
  if (bonus > 0 && bonusItem) {
    bonus = Math.min(bonus, MAX_STACK - inventory.quantityOf(bonusItem.id));
    const withBonus = bonus > 0 ? inventory.add(bonusItem.pocket, bonusItem.id, bonus) : null;
    if (withBonus?.ok) inventory = withBonus.value;
    else bonus = 0;
  }
  return ok({ player: player.withInventory(inventory).with({ money: player.data.money - cost }), cost, bonus });
};

/** Vende `quantity` unidades de la mochila. */
export const sell = (player: PlayerState, item: Item, quantity: number): Result<{ readonly player: PlayerState; readonly earned: number }> => {
  if (!canSell(item)) return err(domainError('mart.cannot_sell', 'Ese objeto no se puede vender'));
  const removed = player.inventory.remove(item.pocket, item.id, quantity);
  if (!removed.ok) return removed;
  const earned = sellPrice(item) * quantity;
  return ok({ player: player.withInventory(removed.value).with({ money: Math.min(MAX_MONEY, player.data.money + earned) }), earned });
};
