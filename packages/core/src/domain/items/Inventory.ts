import { err, ok, domainError, type Result } from '../../shared/Result';
import type { ItemId, Pocket } from './Item';

export const MAX_STACK = 999;

export interface ItemStack {
  readonly itemId: ItemId;
  readonly quantity: number;
}

export type InventoryData = Readonly<Record<Pocket, readonly ItemStack[]>>;

const EMPTY: InventoryData = { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [] };

/** Value object inmutable: la mochila del jugador organizada por bolsillos. */
export class Inventory {
  private constructor(private readonly pockets: InventoryData) {}

  static empty(): Inventory {
    return new Inventory(EMPTY);
  }

  static fromJSON(data: InventoryData): Inventory {
    return new Inventory({ ...EMPTY, ...data });
  }

  pocket(pocket: Pocket): readonly ItemStack[] {
    return this.pockets[pocket];
  }

  quantityOf(itemId: ItemId): number {
    for (const stacks of Object.values(this.pockets)) {
      const found = stacks.find((s) => s.itemId === itemId);
      if (found) return found.quantity;
    }
    return 0;
  }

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

  toJSON(): InventoryData {
    return this.pockets;
  }
}
