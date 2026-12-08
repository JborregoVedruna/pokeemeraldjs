import { describe, expect, it } from 'vitest';
import {
  EMPTY_GAME_CONFIG,
  GameSession,
  InMemoryEventPublisher,
  ItemId,
  Mart,
  MartFlow,
  type IAudioPort,
  type IDataRepositoryPort,
  type IScriptPresenterPort,
  type Item,
} from '../src';
import { POKE_BALL, POTION, makePlayer } from './helpers';

const PREMIER: Item = { ...POKE_BALL, id: ItemId('premier_ball'), name: 'Premier Ball', price: 0 };
const KEY: Item = { ...POTION, id: ItemId('letter'), name: 'Letter', pocket: 'key_items', price: 0 };
const ITEMS = new Map<string, Item>([POKE_BALL, POTION, PREMIER, KEY].map((i) => [i.id as string, i]));

describe('Mart (reglas de la tienda)', () => {
  it('compra: descuenta el dinero y mete los objetos; sin dinero no deja', () => {
    const player = makePlayer({ x: 0, y: 0 }, 'down', [], { money: 1000 });
    const bought = Mart.buy(player, POTION, 3, null);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    expect(bought.value.player.data.money).toBe(100);
    expect(bought.value.player.inventory.quantityOf(POTION.id)).toBe(3);
    expect(Mart.buy(player, POTION, 4, null).ok).toBe(false);
    expect(Mart.maxPurchasable(player, POTION)).toBe(3);
  });

  it('una Premier Ball de regalo por cada 10 Balls', () => {
    const player = makePlayer({ x: 0, y: 0 }, 'down', [], { money: 10_000 });
    const bought = Mart.buy(player, POKE_BALL, 23, PREMIER);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    expect(bought.value.bonus).toBe(2);
    expect(bought.value.player.inventory.quantityOf(PREMIER.id)).toBe(2);
    expect(Mart.bonusCount(POTION, 30)).toBe(0);
  });

  it('venta a 1/4 del precio; los objetos clave no se venden', () => {
    const player = makePlayer({ x: 0, y: 0 }, 'down', [], {
      money: 0,
      inventory: { items: [{ itemId: POTION.id, quantity: 2 }], poke_balls: [], tm_hm: [], berries: [], key_items: [{ itemId: KEY.id, quantity: 1 }] },
    });
    const sold = Mart.sell(player, POTION, 2);
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.value.earned).toBe(150);
    expect(sold.value.player.data.money).toBe(150);
    expect(sold.value.player.inventory.quantityOf(POTION.id)).toBe(0);
    expect(Mart.sell(player, KEY, 1).ok).toBe(false);
  });
});

describe('MartFlow (diálogo de la tienda)', () => {
  const setup = (answers: { choose: number[]; list: number[]; quantity: number[]; yes: boolean[] }) => {
    const session = new GameSession();
    session.player = makePlayer({ x: 0, y: 0 }, 'down', [], { money: 3000 });
    const said: string[] = [];
    const presenter = {
      showMessage: async (pages: readonly string[], { ask }: { ask: 'none' | 'yesno' }) => {
        said.push(pages.join(' '));
        return ask === 'yesno' ? (answers.yes.shift() ?? false) : true;
      },
      choose: async () => answers.choose.shift() ?? 2,
      chooseFromList: async () => answers.list.shift() ?? -1,
      chooseQuantity: async () => answers.quantity.shift() ?? 0,
      showMoney: async () => {},
  showCoins: async () => {},
    } as unknown as IScriptPresenterPort;
    const repository = {
      getItem: async (id: string) => ITEMS.get(id) ?? Promise.reject(new Error(id)),
      getGameConfig: async () => ({ ...EMPTY_GAME_CONFIG, martBonusItem: 'premier_ball', audio: { ...EMPTY_GAME_CONFIG.audio, shop: 'se_shop' } }),
    } as unknown as IDataRepositoryPort;
    const sounds: string[] = [];
    const audio = { playSound: (id: string) => sounds.push(id) } as unknown as IAudioPort;
    const flow = new MartFlow(session, repository, presenter, audio, new InMemoryEventPublisher());
    return { session, flow, said, sounds };
  };

  it('COMPRAR: elegir objeto, cantidad y confirmar', async () => {
    // COMPRAR → Poké Ball ×10 → sí → salir de la lista → SALIR
    const { session, flow, said, sounds } = setup({ choose: [0, 2], list: [0, -1], quantity: [10], yes: [true] });
    await flow.run(['ITEM_POKE_BALL', 'ITEM_POTION']);
    const player = session.requirePlayer();
    expect(player.data.money).toBe(1000);
    expect(player.inventory.quantityOf(POKE_BALL.id)).toBe(10);
    expect(player.inventory.quantityOf(PREMIER.id)).toBe(1);
    expect(sounds).toEqual(['se_shop']);
    // gText_ThrowInPremierBall (o su texto, si se han cargado los textos del juego).
    expect(said.some((s) => /premier ?balls?/i.test(s))).toBe(true);
  });

  it('VENDER: vende de la mochila', async () => {
    const { session, flow } = setup({ choose: [1, 2], list: [0, -1], quantity: [1], yes: [true] });
    session.player = makePlayer({ x: 0, y: 0 }, 'down', [], {
      money: 3000,
      inventory: { items: [{ itemId: POTION.id, quantity: 2 }], poke_balls: [], tm_hm: [], berries: [], key_items: [] },
    });
    await flow.run([]);
    const player = session.requirePlayer();
    expect(player.inventory.quantityOf(POTION.id)).toBe(1);
    expect(player.data.money).toBe(3075);
  });
});
