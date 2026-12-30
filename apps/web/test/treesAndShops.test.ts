import type { GameConfig } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { startGame, type Answers, type Game } from './harness';
import { orders } from './orders';

/** Los árboles que dan frutos cada día y las tiendas que cambian lo que venden, que ningún juego del original usa. */
const player = (g: Game) => g.app.session.requirePlayer();
/** Una partida con esa configuración de más. */
const start = async (extra: Partial<GameConfig>, answers: Answers = {}): Promise<Game> => {
  const game = await startGame('02-oldale', answers);
  Object.assign(game.app.scripts, { config: { ...(await game.app.scripts.gameConfig()), ...extra }, engine: null });
  return game;
};

describe('un árbol de frutos', () => {
  /** Habla con uno que hace de árbol. */
  const talk = async (game: Game, id = 0): Promise<string> => {
    const [local, state] = [...game.app.session.objects][0]!;
    (state as { event: object }).event = { ...state.event, fruitTreeId: id };
    game.said.length = 0;
    await game.app.scripts.run('ApricornTreeScript', local);
    return game.said.join(' ');
  };
  const trees = [{ item: 'red_apricorn', min: 1, max: 1 }, { item: 'oran_berry', min: 3, max: 3 }];
  const has = (game: Game, item: string): number => player(game).inventory.quantityOf(item as never);

  it('da lo suyo una vez al día', async () => {
    const game = await start({ fruitTrees: trees }, { showMessage: async (_pages, options) => (options.ask === 'none' ? null : true) as never });
    expect(await talk(game)).toMatch(/1 Red Apricorn/i);
    expect([has(game, 'red_apricorn'), player(game).data.pickedTrees]).toEqual([1, [0]]);
    expect(await talk(game)).toMatch(/no Apricorns/);
    // Varios de golpe, con el nombre en plural.
    expect(await talk(game, 1)).toMatch(/3 Oran Berries/i);
    expect(has(game, 'oran_berry')).toBe(3);
    // Al día siguiente vuelve a tener.
    game.app.session.player = player(game).with({ lastDailyUpdate: 1 });
    await (game.app.scripts as unknown as { dailyEvents(config: GameConfig): Promise<void> }).dailyEvents(await game.app.scripts.gameConfig());
    await talk(game);
    expect(has(game, 'red_apricorn')).toBe(2);
  });

  it('si no caben, se quedan en el árbol', async () => {
    const game = await start({ fruitTrees: trees }, { showMessage: async (_pages, options) => (options.ask === 'none' ? null : true) as never });
    await orders(game, ['additem', 'ITEM_RED_APRICORN', 99], ['additem', 'ITEM_RED_APRICORN', 900]);
    expect(await talk(game)).toMatch(/full/);
    expect(player(game).data.pickedTrees).toBeUndefined();
  });
});

describe('una tienda con condiciones', () => {
  it('vende lo que toque según la partida', async () => {
    const lists: string[] = [];
    let asked = 0;
    const game = await start({ shopCriteria: { super_potion: { flag: 'FLAG_PRUEBA' } } }, {
      choose: async () => (asked++ % 2 === 0 ? 0 : null),
      runMartBuy: async (mart: unknown) => void lists.push(JSON.stringify(mart)),
    } as never);
    const scripts = game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> };
    (await scripts.load()).labels['Tienda'] = { kind: 'script', commands: ['ITEM_POTION', 'ITEM_SUPER_POTION'].map((item) => ({ op: 'hword', args: [item] })) };
    await orders(game, ['pokemart', 'Tienda']);
    await orders(game, ['setflag', 'FLAG_PRUEBA'], ['pokemart', 'Tienda']);
    expect(lists.map((l) => [/"potion"/.test(l), /"super_potion"/.test(l)])).toEqual([[true, false], [true, true]]);
  });
});
