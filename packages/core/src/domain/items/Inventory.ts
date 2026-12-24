import { err, ok, domainError, type Result } from '../../shared/Result';
import type { ItemId, Pocket } from './Item';

export const MAX_STACK = 999;

export interface ItemStack {
  readonly itemId: ItemId;
  readonly quantity: number;
}

export type InventoryData = Readonly<Record<Pocket, readonly ItemStack[]>>;

const EMPTY: InventoryData = { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [] };

/** Lleva el elemento `from` delante del que está en `to` (`to` puede ser el final de la lista). */
export const moveSlot = <T>(list: readonly T[], from: number, to: number): readonly T[] => {
  const moved = list[from];
  if (moved === undefined || to < 0 || to > list.length || to === from || to === from + 1) return list;
  const rest = list.filter((_, i) => i !== from);
  rest.splice(to > from ? to - 1 : to, 0, moved);
  return rest;
};

/** Value object inmutable: la mochila del jugador organizada por bolsillos. */
export class Inventory {
  private constructor(private readonly pockets: InventoryData) {}

  /** Una mochila vacía. */
  static empty(): Inventory {
    return new Inventory(EMPTY);
  }

  /** La mochila guardada en una partida; los bolsillos que falten salen vacíos. */
  static fromJSON(data: InventoryData): Inventory {
    return new Inventory({ ...EMPTY, ...data });
  }

  /** Lo que hay en un bolsillo, en su orden. */
  pocket(pocket: Pocket): readonly ItemStack[] {
    return this.pockets[pocket];
  }

  /** Cuántos hay de un objeto, en cualquier bolsillo. */
  quantityOf(itemId: ItemId): number {
    for (const stacks of Object.values(this.pockets)) {
      const found = stacks.find((s) => s.itemId === itemId);
      if (found) return found.quantity;
    }
    return 0;
  }

  /** Otra mochila con esos objetos de más (AddBagItem). Falla si no caben o la cantidad no vale. */
  add(pocket: Pocket, itemId: ItemId, quantity = 1): Result<Inventory> {
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return err(domainError('inventory.invalid_quantity', `Cantidad inválida: ${quantity}`));
    }
    const stacks = this.pockets[pocket];
    const current = stacks.find((s) => s.itemId === itemId)?.quantity ?? 0;
    if (current + quantity > MAX_STACK) {
      return err(domainError('inventory.full', `No caben más unidades de ${itemId}`));
    }
    const next = current === 0
      ? [...stacks, { itemId, quantity }]
      : stacks.map((s) => (s.itemId === itemId ? { itemId, quantity: current + quantity } : s));
    return ok(new Inventory({ ...this.pockets, [pocket]: next }));
  }

  /** Otra mochila con esos objetos de menos (RemoveBagItem). Falla si no hay bastantes. */
  remove(pocket: Pocket, itemId: ItemId, quantity = 1): Result<Inventory> {
    const stacks = this.pockets[pocket];
    const current = stacks.find((s) => s.itemId === itemId)?.quantity ?? 0;
    if (current < quantity) {
      return err(domainError('inventory.not_enough', `No hay suficientes ${itemId}`));
    }
    const next = current === quantity
      ? stacks.filter((s) => s.itemId !== itemId)
      : stacks.map((s) => (s.itemId === itemId ? { itemId, quantity: current - quantity } : s));
    return ok(new Inventory({ ...this.pockets, [pocket]: next }));
  }

  /** MoveItemSlotInPocket: lleva el hueco `from` delante del que está en `to` (SELECT en la mochila). */
  move(pocket: Pocket, from: number, to: number): Inventory {
    return new Inventory({ ...this.pockets, [pocket]: moveSlot(this.pockets[pocket], from, to) });
  }

  /** Cambia el orden de un bolsillo (los mismos objetos). */
  arrange(pocket: Pocket, stacks: readonly ItemStack[]): Inventory {
    return new Inventory({ ...this.pockets, [pocket]: stacks });
  }

  /** Los bolsillos, para guardarlos en la partida. */
  toJSON(): InventoryData {
    return this.pockets;
  }
}
