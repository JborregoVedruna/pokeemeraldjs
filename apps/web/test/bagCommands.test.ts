import type { GameCommand, PokemonData } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, startGame, type Answers, type Game } from './harness';
import { orders } from './orders';

/** Lo que la mochila, la Pokédex y las evoluciones piden al juego, orden a orden. */
const player = (g: Game) => g.app.session.requirePlayer();
const patch = (g: Game, change: Record<string, unknown>): void => { g.app.session.player = player(g).with(change as never); };
const SAVE = '09-mauville';
/** Una partida con ese bolsillo de objetos. */
const carrying = async (inventory: Record<string, { itemId: string; quantity: number }[]>, answers: Answers = {}): Promise<Game> => {
  const game = await startGame(SAVE, answers);
  patch(game, { inventory: { ...player(game).data.inventory, items: [], poke_balls: [], berries: [], key_items: [], ...inventory } });
  return game;
};
const ids = (g: Game, pocket: 'items' | 'berries' | 'tm_hm' = 'items'): string[] => player(g).data.inventory[pocket].map((i) => String(i.itemId));
const send = (g: Game, command: object): Promise<boolean> => g.send(command as GameCommand);
const some = (itemId: string, quantity = 1) => ({ itemId, quantity });

describe('ordenar la mochila', () => {
  it('se cambia uno de sitio, y se ordena por nombre, clase o cantidad', async () => {
    const game = await carrying({ items: [some('potion', 1), some('antidote', 9), some('escape_rope', 4)] });
    expect(await send(game, { type: 'item.move', pocket: 'items', from: 2, to: 0 })).toBe(true);
    expect(ids(game)).toEqual(['escape_rope', 'potion', 'antidote']);
    const sorted = async (by: string): Promise<string[]> => { await send(game, { type: 'item.sort', pocket: 'items', by }); return ids(game); };
    expect(await sorted('name')).toEqual(['antidote', 'escape_rope', 'potion']);
    expect(await sorted('amount')).toEqual(['antidote', 'escape_rope', 'potion']);
    expect((await sorted('type')).toSorted()).toEqual(['antidote', 'escape_rope', 'potion']);
  });

  it('las MT se ordenan por el nombre de lo que enseñan', async () => {
    const game = await startGame(SAVE);
    const all = [...(await data.getAllItems()).values()].filter((i) => i.pocket === 'tm_hm').slice(0, 6);
    patch(game, { inventory: { ...player(game).data.inventory, tm_hm: all.map((i) => some(String(i.id))) } });
    await send(game, { type: 'item.sort', pocket: 'tm_hm', by: 'name' });
    const moves = await data.getAllMoves();
    const names = ids(game, 'tm_hm').map((id) => { const effect = all.find((i) => i.id === id)!.effect; return effect.kind === 'teach_move' ? moves.get(effect.moveId as never)!.name : ''; });
    expect(names).toEqual([...names].sort());
  });

  it('se registra un objeto y, otra vez, se quita', async () => {
    const game = await carrying({ key_items: [some('coin_case')] });
    await send(game, { type: 'item.register', itemId: 'coin_case' });
    expect(player(game).data.registeredItem).toBe('coin_case');
    await send(game, { type: 'item.register', itemId: 'coin_case' });
    expect(player(game).data.registeredItem).toBeNull();
  });

  it('se tiran unos cuantos; los objetos clave, los que no hay y los que no existen, no', async () => {
    const game = await carrying({ items: [some('potion', 5)], key_items: [some('coin_case')] });
    const toss = (itemId: string, quantity: number): Promise<boolean> => send(game, { type: 'item.toss', itemId, quantity });
    expect([await toss('potion', 2), player(game).inventory.quantityOf('potion' as never)]).toEqual([true, 3]);
    expect([await toss('coin_case', 1), await toss('nada_de_nada', 1), await toss('antidote', 1)]).toEqual([false, false, false]);
  });

  it('en la Pirámide, los de su mochila', async () => {
    const game = await startGame('23k-battle-pyramid');
    // Se llevan a su mochila los que tiene puestos el equipo.
    const held = ['hyper_potion', 'ether', 'hyper_potion'];
    patch(game, { party: player(game).data.party.map((m, i) => ({ ...m, heldItemId: held[i] ?? null })) });
    await orders(game, ['special', 'TryStoreHeldItemsInPyramidBag']);
    expect(game.app.scripts.pyramid.bag()).toEqual([['hyper_potion', 2], ['ether', 1]]);
    await send(game, { type: 'item.move', pocket: 'pyramid', from: 1, to: 0 });
    expect(game.app.scripts.pyramid.bag().map(([id]) => id)).toEqual(['ether', 'hyper_potion']);
    await send(game, { type: 'item.toss', itemId: 'hyper_potion', quantity: 1, pyramid: true });
    expect(game.app.scripts.pyramid.bag()).toEqual([['ether', 1], ['hyper_potion', 1]]);
  });
});

describe('la Pokédex', () => {
  it('recuerda cómo se dejó', async () => {
    const game = await startGame(SAVE);
    const view = { mode: 'national', order: 'heaviest' };
    await send(game, { type: 'pokedex.set_view', view });
    expect(player(game).data.pokedex).toMatchObject({ view });
  });
});

describe('evolucionar', () => {
  /** El primero del equipo, con esos cambios. */
  const lead = async (speciesId: string, more: Partial<PokemonData>, inventory: Parameters<typeof carrying>[0], answers: Answers = {}): Promise<Game> => {
    const game = await carrying(inventory, answers);
    patch(game, { party: player(game).data.party.slice(0, 3).map((m, i) => (i === 0 ? { ...m, speciesId, nickname: null, ...more } : m)) });
    return game;
  };
  const feed = (g: Game, itemId: string): Promise<boolean> => send(g, { type: 'item.use', itemId, targetUid: player(g).data.party[0]!.uid });

  it('Nincada deja además a Shedinja si hay sitio y una Poké Ball, que se gasta', async () => {
    const nincada = (balls: number) => lead('nincada', { level: 19 }, { items: [some('rare_candy', 1)], poke_balls: balls ? [some('poke_ball', balls)] : [] });
    const both = await nincada(2);
    await feed(both, 'rare_candy');
    const { party } = player(both).data;
    expect(party.map((m) => m.speciesId)).toEqual(expect.arrayContaining(['ninjask', 'shedinja']));
    expect(party).toHaveLength(4);
    expect(party.at(-1)).toMatchObject({ heldItemId: null, nickname: null, caughtBall: 'poke_ball' });
    expect(player(both).inventory.quantityOf('poke_ball' as never)).toBe(1);
    // Sin Poké Ball, solo Ninjask.
    const alone = await nincada(0);
    await feed(alone, 'rare_candy');
    expect(player(alone).data.party.map((m) => m.speciesId)).not.toContain('shedinja');
    expect(player(alone).data.party[0]!.speciesId).toBe('ninjask');
  });

  it('se puede parar, y al nivel 100 un Caramelo Raro solo hace evolucionar', async () => {
    const stopped = await lead('zigzagoon', { level: 19 }, { items: [some('rare_candy', 1)] }, { playEvolution: async () => false });
    stopped.said.length = 0;
    await feed(stopped, 'rare_candy');
    expect(player(stopped).data.party[0]).toMatchObject({ speciesId: 'zigzagoon', level: 20 });
    expect(stopped.said.join(' ')).toMatch(/stopped evolving/i);
    const top = await lead('zigzagoon', { level: 100 }, { items: [some('rare_candy', 1)] });
    await feed(top, 'rare_candy');
    expect(player(top).data.party[0]).toMatchObject({ speciesId: 'linoone', level: 100 });
  });
});
