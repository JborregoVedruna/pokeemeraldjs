import { text, texts } from '../../shared/Texts';
import { ItemId, type Item } from '../../domain/items/Item';
import type { PlayerState } from '../../domain/player/PlayerState';
import * as Mart from '../../domain/shop/Mart';
import { EMPTY_GAME_CONFIG } from '../../domain/config/GameConfig';
import type { RecapService } from '../recap/RecapService';
import type { GameSession } from '../session/GameSession';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IEventPublisherPort } from '../ports/driven/IEventPublisherPort';
import type { IScriptPresenterPort, MartAsk, MartBuyController, MartSellController } from '../ports/driven/IScriptPresenterPort';
import type { Decoration, DecorationData } from '../../domain/decoration/Decoration';
import { canAddDecoration } from '../../domain/decoration/Decorating';

/** MAX_BAG_ITEM_CAPACITY de pokeemerald-expansion. */
const MAX_BAG_ITEM_CAPACITY = 999;

/** Una cantidad de dinero, como se escribe. */
const money = (amount: number): string => text('ui.money', { amount });

/** Textos de la tienda (los del original, src/shop.c, por su símbolo; los propios del motor en core-en.json). */
const TEXT = {
  menu: () => texts(['gText_ShopBuy', 'gText_ShopSell', 'gText_ShopQuit']),
  anythingElse: () => text('gText_AnythingElseICanHelp'),
  howMany: (item: string) => text('gText_Var1CertainlyHowMany', { STR_VAR_1: item }),
  confirmBuy: (item: string, n: number, total: number) =>
    text('gText_Var1AndYouWantedVar2', { STR_VAR_1: item, STR_VAR_2: n, STR_VAR_3: total }),
  notEnoughMoney: () => text('gText_YouDontHaveMoney'),
  noRoom: () => text('gText_NoMoreRoomForThis'),
  thanks: () => text('gText_HereYouGoThankYou'),
  bonus: (n: number) => (n > 1 ? text('gText_ThrowInPremierBalls', { STR_VAR_1: n }) : text('gText_ThrowInPremierBall')),
  nothingToSell: () => text('mart.nothing_to_sell'),
  howManySell: (item: string) => text('gText_HowManyToSell', { STR_VAR_2: item }),
  confirmSell: (total: number) => text('gText_ICanPayVar1', { STR_VAR_1: total }),
  sold: (item: string, total: number) => text('gText_TurnedOverVar1ForVar2', { STR_VAR_1: total, STR_VAR_2: item }),
  cannotSell: (item: string) => text('gText_CantBuyKeyItem', { STR_VAR_2: item }),
  soldOut: () => text('gText_ThatItemIsSoldOut'),
  soldOutLabel: () => text('gText_SoldOut'),
  confirmSingle: (item: string, total: number) => text('gText_YouWantedVar1ThatllBeVar2', { STR_VAR_1: item, STR_VAR_2: total }),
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
    private readonly recap: Pick<RecapService, 'traded'> | null = null,
  ) {}

  /** `halfPrice`: la noticia de Slateport en su día (GetItemPrice >> IsPokeNewsActive(POKENEWS_SLATEPORT)). */
  async run(itemConstants: readonly string[], halfPrice = false): Promise<void> {
    const stock = (await this.load(itemConstants)).map((item) => (halfPrice ? { ...item, price: item.price >> 1 } : item));
    let first = true;
    for (;;) {
      if (!first) await this.presenter.showMessage([TEXT.anythingElse()], { ask: 'none', waitForButton: false });
      first = false;
      // Ventana COMPRAR/VENDER/SALIR (WIN_BUY_SELL_QUIT: 2,1 de 9×6).
      const choice = await this.presenter.choose('', TEXT.menu(), { cancellable: true, window: { left: 2, top: 1, width: 9, height: 6 } });
      if (choice === 0) await this.buyMenu(stock);
      else if (choice === 1) await this.sellMenu();
      else break;
    }
    await this.presenter.showMoney(null);
  }

  /**
   * Tiendas de adornos (CreateDecorationShop1Menu / 2Menu de shop.c): COMPRAR / SALIR, un adorno cada vez con su precio,
   * y lo comprado va al PC de casa (si cabe en su categoría). La 2 cambia algunas frases del dependiente.
   */
  async runDecorations(constants: readonly string[], type: 1 | 2): Promise<void> {
    const data = await this.repository.getDecorations().catch(() => null);
    const stock = constants.flatMap((c) => data?.decorations.find((d) => d.constant === c) ?? []);
    let first = true;
    for (;;) {
      if (!first) await this.presenter.showMessage([text(type === 2 ? 'gText_CanIHelpWithAnythingElse' : 'gText_AnythingElseICanHelp')], { ask: 'none', waitForButton: false });
      first = false;
      // Ventana COMPRAR/SALIR (WIN_BUY_QUIT: 2,1 de 9×4).
      const choice = await this.presenter.choose('', texts(['gText_ShopBuy', 'gText_ShopQuit']), { cancellable: true, window: { left: 2, top: 1, width: 9, height: 4 } });
      if (choice !== 0 || !data || !this.presenter.runMartBuy) break;
      await this.presenter.closeMessage();
      await this.presenter.runMartBuy(this.decorationController(stock, type, data));
    }
    await this.presenter.showMoney(null);
  }

  /** Lo que necesita la pantalla de compra para vender adornos. */
  private decorationController(stock: readonly Decoration[], type: 1 | 2, data: DecorationData): MartBuyController {
    const categoryName = (d: Decoration): string => data.categoryNames?.[d.category] ?? d.category.toUpperCase();
    return {
      rows: stock.map((d) => ({ itemId: d.id, label: d.name, price: money(d.price), description: d.description, ...(d.icon ? { icon: d.icon } : {}) })),
      money: () => this.player.data.money,
      inBag: () => 0,
      ask: (index): MartAsk => {
        const d = stock[index];
        if (!d) return { message: '', max: 0, unitPrice: 0 };
        if (this.player.data.money < d.price) return { message: TEXT.notEnoughMoney(), max: 0, unitPrice: d.price };
        const key = type === 1 ? 'gText_Var1IsItThatllBeVar2' : 'gText_YouWantedVar1ThatllBeVar2';
        return { message: text(key, { STR_VAR_1: d.name, STR_VAR_2: d.price }), max: 1, unitPrice: d.price, single: true };
      },
      confirmText: (index) => {
        const d = stock[index];
        return d ? text(type === 1 ? 'gText_Var1IsItThatllBeVar2' : 'gText_YouWantedVar1ThatllBeVar2', { STR_VAR_1: d.name, STR_VAR_2: d.price }) : '';
      },
      buy: async (index) => {
        const d = stock[index];
        if (!d) return { ok: false, messages: [] };
        const owned = this.player.data.decorations ?? [];
        if (this.player.data.money < d.price) return { ok: false, messages: [TEXT.notEnoughMoney()] };
        if (!canAddDecoration(owned, data, d.id)) return { ok: false, messages: [text('gText_SpaceForVar1Full', { STR_VAR_1: categoryName(d) })] };
        const player = this.player.with({ money: this.player.data.money - d.price, decorations: [...owned, d.id] });
        this.session.player = player;
        this.events.publish({ type: 'player.updated', player: player.toJSON() });
        this.audio.playSound((await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG)).audio.shop);
        return { ok: true, messages: [text(type === 1 ? 'gText_ThankYouIllSendItHome' : 'gText_ThanksIllSendItHome')] };
      },
    };
  }

  /** Los objetos que vende la tienda, por sus constantes. */
  private async load(constants: readonly string[]): Promise<Item[]> {
    const items: Item[] = [];
    for (const c of constants) {
      const item = await this.repository.getItem(ItemId(c.replace(/^ITEM_/, '').toLowerCase())).catch(() => null);
      if (item) items.push(item);
    }
    return items;
  }

  /** COMPRAR: la pantalla o, si el anfitrión no la tiene, los menús. */
  private async buyMenu(stock: readonly Item[]): Promise<void> {
    if (this.presenter.runMartBuy) {
      await this.presenter.closeMessage();
      await this.presenter.runMartBuy(this.buyController(stock));
      return;
    }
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
        await this.say(full ? TEXT.noRoom() : TEXT.notEnoughMoney());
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
        await this.say(result.error.code === 'mart.bag_full' ? TEXT.noRoom() : TEXT.notEnoughMoney());
        continue;
      }
      this.commit(result.value.player, item);
      this.recap?.traded('bought', String(item.id), quantity, item.price);
      this.audio.playSound(config.audio.shop);
      await this.presenter.showMoney(this.player.data.money);
      await this.say(TEXT.thanks());
      if (result.value.bonus > 0 && bonusItem) await this.say(TEXT.bonus(result.value.bonus));
    }
  }

  /** VENDER: la mochila o, si el anfitrión no la tiene, los menús. */
  private async sellMenu(): Promise<void> {
    if (this.presenter.runMartSell) {
      for (const pocket of ['items', 'poke_balls', 'tm_hm', 'berries', 'key_items'] as const)
        for (const stack of this.player.inventory.pocket(pocket)) {
          const item = await this.repository.getItem(stack.itemId).catch(() => null);
          if (item) this.itemCache.set(String(item.id), item);
        }
      await this.presenter.closeMessage();
      await this.presenter.runMartSell(this.sellController());
      return;
    }
    let index = 0;
    for (;;) {
      const owned = await this.ownedItems();
      if (owned.length === 0) {
        await this.say(TEXT.nothingToSell());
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
      this.recap?.traded('sold', String(item.id), quantity, Mart.sellPrice(item));
      this.audio.playSound((await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG)).audio.shop);
      await this.presenter.showMoney(this.player.data.money);
      await this.say(TEXT.sold(item.name, total));
    }
  }

  /** Lo que necesita la pantalla de compra del original (Task_BuyMenu y siguientes de shop.c). */
  private buyController(stock: readonly Item[]): MartBuyController {
    const important = (item: Item): boolean => item.pocket === 'key_items' || !!item.important;
    const soldOut = (item: Item): boolean => important(item) && this.player.inventory.quantityOf(item.id) > 0;
    return {
      // Se recalcula cada vez: un objeto importante pasa a AGOTADO al comprarlo.
      get rows() {
        return stock.map((item) => ({
          itemId: String(item.id),
          label: item.name,
          price: soldOut(item) ? TEXT.soldOutLabel() : money(item.price),
          description: item.description,
          ...(item.icon ? { icon: item.icon } : {}),
        }));
      },
      money: () => this.player.data.money,
      inBag: (itemId) => this.player.inventory.quantityOf(ItemId(itemId)),
      ask: (index): MartAsk => {
        const item = stock[index];
        if (!item) return { message: '', max: 0, unitPrice: 0 };
        if (soldOut(item)) return { message: TEXT.soldOut(), max: 0, unitPrice: item.price };
        if (this.player.data.money < item.price) return { message: TEXT.notEnoughMoney(), max: 0, unitPrice: item.price };
        if (important(item)) return { message: TEXT.confirmSingle(item.name, item.price), max: 1, unitPrice: item.price, single: true };
        // Como el original: el máximo es lo que da el dinero (hasta MAX_BAG_ITEM_CAPACITY); el espacio se mira al comprar.
        const max = Math.max(1, Math.min(MAX_BAG_ITEM_CAPACITY, item.price > 0 ? Math.floor(this.player.data.money / item.price) : MAX_BAG_ITEM_CAPACITY));
        return { message: TEXT.howMany(item.name), max, unitPrice: item.price };
      },
      confirmText: (index, quantity) => {
        const item = stock[index];
        return item ? TEXT.confirmBuy(item.name, quantity, item.price * quantity) : '';
      },
      buy: async (index, quantity) => {
        const item = stock[index];
        if (!item) return { ok: false, messages: [] };
        const config = await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
        const bonusItem = config.martBonusItem && Mart.bonusCount(item, quantity) > 0 ? await this.repository.getItem(ItemId(config.martBonusItem)).catch(() => null) : null;
        const result = Mart.buy(this.player, item, quantity, bonusItem);
        if (!result.ok) return { ok: false, messages: [result.error.code === 'mart.bag_full' ? TEXT.noRoom() : TEXT.notEnoughMoney()] };
        this.commit(result.value.player, item);
        this.recap?.traded('bought', String(item.id), quantity, item.price);
        this.audio.playSound(config.audio.shop);
        const messages = [TEXT.thanks()];
        if (result.value.bonus > 0 && bonusItem) messages.push(TEXT.bonus(result.value.bonus));
        return { ok: true, messages };
      },
    };
  }

  /** Vender desde la mochila (Task_ItemContext_Sell y siguientes de item_menu.c). */
  private sellController(): MartSellController {
    const find = (itemId: string): Item | undefined => this.itemCache.get(itemId);
    return {
      money: () => this.player.data.money,
      ask: (itemId, owned): MartAsk => {
        const item = find(itemId);
        if (!item || !Mart.canSell(item)) return { message: TEXT.cannotSell(item?.name ?? itemId), max: 0, unitPrice: 0 };
        const price = Mart.sellPrice(item);
        const max = Math.min(owned, Math.floor(Mart.MAX_MONEY / price));
        return max <= 1 ? { message: TEXT.confirmSell(price), max: 1, unitPrice: price, single: true } : { message: TEXT.howManySell(item.name), max, unitPrice: price };
      },
      confirmText: (itemId, quantity) => TEXT.confirmSell(Mart.sellPrice(find(itemId) as Item) * quantity),
      sell: async (itemId, quantity) => {
        const item = find(itemId);
        if (!item) return { ok: false, messages: [] };
        const result = Mart.sell(this.player, item, quantity);
        if (!result.ok) return { ok: false, messages: [] };
        this.commit(result.value.player, item);
        this.recap?.traded('sold', String(item.id), quantity, Mart.sellPrice(item));
        this.audio.playSound((await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG)).audio.shop);
        return { ok: true, messages: [TEXT.sold(item.name, result.value.earned)] };
      },
    };
  }

  /** Objetos de la mochila para vender, por id (se cargan al abrir la venta). */
  private readonly itemCache = new Map<string, Item>();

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

  /** El jugador de la partida. */
  private get player(): PlayerState {
    return this.session.requirePlayer();
  }

  /** Guarda al jugador y avisa de que ha cambiado su mochila. */
  private commit(player: PlayerState, item: Item): void {
    this.session.player = player;
    this.events.publish({ type: 'inventory.changed', itemId: item.id, quantity: player.inventory.quantityOf(item.id), inventory: player.inventory.toJSON() });
    this.events.publish({ type: 'player.updated', player: player.toJSON() });
  }

  /** Dice un texto y espera a que se lea. */
  private async say(text: string): Promise<void> {
    await this.presenter.showMessage([text], { ask: 'none' });
  }
}
