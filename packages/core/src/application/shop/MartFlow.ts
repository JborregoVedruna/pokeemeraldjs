import { ItemId, type Item } from '../../domain/items/Item';
import type { PlayerState } from '../../domain/player/PlayerState';
import * as Mart from '../../domain/shop/Mart';
import { EMPTY_GAME_CONFIG } from '../../domain/config/GameConfig';
import type { GameSession } from '../session/GameSession';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IScriptPresenterPort } from '../ports/driven/IScriptPresenterPort';

const money = (amount: number): string => `${amount.toLocaleString('es-ES')}₽`;

/** Textos de la tienda (src/shop.c, traducidos). */
const TEXT = {
  menu: ['COMPRAR', 'VENDER', 'SALIR'],
  anythingElse: '¿Puedo ayudarte en algo más?',
  howMany: (item: string) => `${item}, ¿verdad? ¿Cuántas unidades quieres?`,
  confirmBuy: (item: string, n: number, total: number) => `${item}, ${n} en total. Serán ${money(total)}. ¿De acuerdo?`,
  notEnoughMoney: 'No tienes suficiente dinero.',
  noRoom: 'No te queda sitio en la MOCHILA.',
  thanks: '¡Aquí tienes! ¡Muchas gracias!',
  bonus: (n: number, item: string) => `Te regalo también ${n} ${item}.`,
  nothingToSell: 'No tienes nada que se pueda vender.',
  howManySell: (item: string) => `${item}, ¿cuántas quieres vender?`,
  confirmSell: (total: number) => `Te puedo pagar ${money(total)}. ¿Te parece bien?`,
  sold: (item: string, n: number, total: number) => `Has entregado ${n} ${item} y has recibido ${money(total)}.`,
  cannotSell: (item: string) => `¿${item}? Lo siento, eso no lo puedo comprar.`,
} as const;

/**
 * Flujo de una tienda (comando `pokemart`): COMPRAR / VENDER / SALIR. Las
 * reglas (precios, dinero, espacio, Premier Balls) están en `domain/shop/Mart`;
 * aquí solo se orquesta el diálogo con el presentador.
 */
export class MartFlow {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IScriptPresenterPort,
    private readonly audio: IAudioPort,
    private readonly events: IEventPublisherPort,
  ) {}

  async run(itemConstants: readonly string[]): Promise<void> {
    const stock = await this.load(itemConstants);
    let first = true;
    for (;;) {
      if (!first) await this.presenter.showMessage([TEXT.anythingElse], { ask: 'none', waitForButton: false });
      first = false;
      const choice = await this.presenter.choose('', TEXT.menu, { cancellable: true });
      if (choice === 0) await this.buyMenu(stock);
      else if (choice === 1) await this.sellMenu();
      else break;
    }
    await this.presenter.showMoney(null);
  }

  private async load(constants: readonly string[]): Promise<Item[]> {
    const items: Item[] = [];
    for (const c of constants) {
      const item = await this.repository.getItem(ItemId(c.replace(/^ITEM_/, '').toLowerCase())).catch(() => null);
      if (item) items.push(item);
    }
    return items;
  }

  private async buyMenu(stock: readonly Item[]): Promise<void> {
    let index = 0;
    for (;;) {
      await this.presenter.showMoney(this.player.data.money);
      index = await this.presenter.chooseFromList({
        rows: stock.map((item) => ({ label: item.name, value: money(item.price), description: item.description })),
        cancellable: true,
        initial: index,
      });
      const item = stock[index];
      if (!item) return;
      const max = Mart.maxPurchasable(this.player, item);
      if (max === 0) {
        const full = this.player.inventory.quantityOf(item.id) > 0 && this.player.data.money >= item.price;
        await this.say(full ? TEXT.noRoom : TEXT.notEnoughMoney);
        continue;
      }
      await this.presenter.showMessage([TEXT.howMany(item.name)], { ask: 'none', waitForButton: false });
      const quantity = await this.presenter.chooseQuantity({ max, unitPrice: item.price });
      if (quantity <= 0) continue;
      const ok = await this.presenter.showMessage([TEXT.confirmBuy(item.name, quantity, item.price * quantity)], { ask: 'yesno' });
      if (!ok) continue;
      const config = await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
      const bonusItem = config.martBonusItem && Mart.bonusCount(item, quantity) > 0 ? await this.repository.getItem(ItemId(config.martBonusItem)).catch(() => null) : null;
      const result = Mart.buy(this.player, item, quantity, bonusItem);
      if (!result.ok) {
        await this.say(result.error.code === 'mart.bag_full' ? TEXT.noRoom : TEXT.notEnoughMoney);
        continue;
      }
      this.commit(result.value.player, item);
      this.audio.playSound(config.audio.shop);
      await this.presenter.showMoney(this.player.data.money);
      await this.say(TEXT.thanks);
      if (result.value.bonus > 0 && bonusItem) await this.say(TEXT.bonus(result.value.bonus, bonusItem.name));
    }
  }

  private async sellMenu(): Promise<void> {
    let index = 0;
    for (;;) {
      const owned = await this.ownedItems();
      if (owned.length === 0) {
        await this.say(TEXT.nothingToSell);
        return;
      }
      await this.presenter.showMoney(this.player.data.money);
      index = await this.presenter.chooseFromList({
        rows: owned.map(({ item, quantity }) => ({
          label: `${item.name} ×${quantity}`,
          value: Mart.canSell(item) ? money(Mart.sellPrice(item)) : '-',
          description: item.description,
        })),
        cancellable: true,
        initial: Math.min(index, owned.length - 1),
      });
      const entry = owned[index];
      if (!entry) return;
      const { item, quantity: have } = entry;
      if (!Mart.canSell(item)) {
        await this.say(TEXT.cannotSell(item.name));
        continue;
      }
      await this.presenter.showMessage([TEXT.howManySell(item.name)], { ask: 'none', waitForButton: false });
      const quantity = await this.presenter.chooseQuantity({ max: have, unitPrice: Mart.sellPrice(item) });
      if (quantity <= 0) continue;
      const total = Mart.sellPrice(item) * quantity;
      if (!(await this.presenter.showMessage([TEXT.confirmSell(total)], { ask: 'yesno' }))) continue;
      const result = Mart.sell(this.player, item, quantity);
      if (!result.ok) continue;
      this.commit(result.value.player, item);
      this.audio.playSound((await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG)).audio.shop);
      await this.presenter.showMoney(this.player.data.money);
      await this.say(TEXT.sold(item.name, quantity, total));
    }
  }

  /** Objetos de la mochila (sin objetos clave), en el orden de los bolsillos. */
  private async ownedItems(): Promise<{ item: Item; quantity: number }[]> {
    const out: { item: Item; quantity: number }[] = [];
    const inventory = this.player.inventory;
    for (const pocket of ['items', 'poke_balls', 'tm_hm', 'berries'] as const) {
      for (const stack of inventory.pocket(pocket)) {
        const item = await this.repository.getItem(stack.itemId).catch(() => null);
        if (item) out.push({ item, quantity: stack.quantity });
      }
    }
    return out;
  }

  private get player(): PlayerState {
    return this.session.requirePlayer();
  }

  private commit(player: PlayerState, item: Item): void {
    this.session.player = player;
    this.events.publish({ type: 'inventory.changed', itemId: item.id, quantity: player.inventory.quantityOf(item.id), inventory: player.inventory.toJSON() });
    this.events.publish({ type: 'player.updated', player: player.toJSON() });
  }

  private async say(text: string): Promise<void> {
    await this.presenter.showMessage([text], { ask: 'none' });
  }
}
