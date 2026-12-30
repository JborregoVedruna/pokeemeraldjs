import type { PokemonData } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, hasKanto, KANTO, kantoSaveNames, startGame, type Answers, type Game } from './harness';
import { orders, type Order } from './orders';

/** Órdenes y `special` que solo sale a llamar algún guion suelto: lo que contestan y lo que cambian. */
const player = (g: Game) => g.app.session.requirePlayer();
const patch = (g: Game, change: Record<string, unknown>): void => { g.app.session.player = player(g).with(change as never); };
const SAVE = '09-mauville';
/** Hace unas órdenes y lee una variable al acabar. */
const read = async (g: Game, list: readonly Order[], from = 'VAR_RESULT'): Promise<number> => {
  await orders(g, ...list, ['copyvar', 'VAR_PRUEBA', from]);
  return player(g).getVar('VAR_PRUEBA');
};
const ask = (g: Game, special: string, ...before: Order[]): Promise<number> => read(g, [...before, ['special', special]]);
const askInto = (g: Game, special: string, ...before: Order[]): Promise<number> => read(g, [...before, ['specialvar', 'VAR_RESULT', special]]);
const lead = (g: Game, change: Partial<PokemonData>): void => patch(g, { party: player(g).data.party.map((m, i) => (i === 0 ? { ...m, ...change } : m)) });

describe('el equipo', () => {
  it('cuántos son y si dan para un combate doble', async () => {
    const game = await startGame(SAVE);
    const whole = player(game).data.party;
    expect(await askInto(game, 'CalculatePlayerPartyCount')).toBe(whole.length);
    expect(await ask(game, 'HasEnoughMonsForDoubleBattle')).toBe(0);
    patch(game, { party: whole.map((m, i) => (i === 0 ? m : { ...m, currentHp: 0 })) });
    expect(await ask(game, 'HasEnoughMonsForDoubleBattle')).toBe(2);
    patch(game, { party: whole.slice(0, 1) });
    expect(await ask(game, 'HasEnoughMonsForDoubleBattle')).toBe(1);
  });

  it('el primero, para los concursos: si llega a 200 y la Cinta Esfuerzo', async () => {
    const game = await startGame(SAVE);
    const condition = (cool: number) => ({ cool, beauty: 0, cute: 0, smart: 0, tough: 0, sheen: 0 });
    lead(game, { condition: condition(200) as never });
    expect(await ask(game, 'CheckLeadMonCool')).toBe(1);
    lead(game, { condition: condition(199) as never });
    expect(await ask(game, 'CheckLeadMonCool')).toBe(0);
    await orders(game, ['special', 'GiveLeadMonEffortRibbon']);
    expect(player(game).data.party[0]!.ribbons).toContain('effort');
    expect(player(game).stat('received_ribbons')).toBeGreaterThan(0);
  });
});

describe('lo que se lleva', () => {
  it('dinero, fichas y bayas', async () => {
    const { maxCoins } = await data.getGameConfig();
    const game = await startGame(SAVE);
    patch(game, { money: 500, coins: maxCoins - 10, inventory: { ...player(game).data.inventory, berries: [] } });
    const cost = (n: number): Order => ['setvar', 'VAR_0x8005', n];
    expect([await askInto(game, 'IsEnoughForCostInVar0x8005', cost(500)), await askInto(game, 'IsEnoughForCostInVar0x8005', cost(501))]).toEqual([1, 0]);
    await orders(game, cost(120), ['special', 'SubtractMoneyFromVar0x8005']);
    expect(player(game).data.money).toBe(380);
    // Más de lo que hay deja el monedero a cero.
    await orders(game, cost(9999), ['special', 'SubtractMoneyFromVar0x8005']);
    expect(player(game).data.money).toBe(0);
    const coins = (n: number): Order => ['setvar', 'VAR_0x8009', n];
    expect([await ask(game, 'CheckAddCoins', coins(10)), await ask(game, 'CheckAddCoins', coins(11))]).toEqual([1, 0]);
    expect(await ask(game, 'HasAtLeastOneBerry')).toBe(0);
    patch(game, { inventory: { ...player(game).data.inventory, berries: [{ itemId: 'oran_berry', quantity: 1 }] } });
    expect(await ask(game, 'HasAtLeastOneBerry')).toBe(1);
  });

  it('un adorno que se tiene y otro que no', async () => {
    const game = await startGame(SAVE);
    patch(game, { decorations: ['small_desk'] });
    expect([await read(game, [['checkdecor', 'DECOR_SMALL_DESK']]), await read(game, [['checkdecor', 'DECOR_HEAVY_DESK']])]).toEqual([1, 0]);
  });
});

describe('el PC', () => {
  it('a qué caja van los capturados y, una vez, que la de antes estaba llena', async () => {
    const { flags, vars } = await data.getGameConfig();
    const game = await startGame(SAVE);
    patch(game, { currentBox: 2, flags: player(game).data.flags.filter((f) => f !== flags.boxFullShown) });
    await orders(game, ['setvar', vars.pcBoxToSendMon!, 5]);
    expect(await ask(game, 'GetPCBoxToSendMon')).toBe(5);
    expect([await ask(game, 'ShouldShowBoxWasFullMessage'), await ask(game, 'ShouldShowBoxWasFullMessage')]).toEqual([1, 0]);
  });
});

describe('la lotería', () => {
  it('gana el que coincide en más cifras del final, en el equipo o en el PC', async () => {
    const game = await startGame(SAVE);
    const box = player(game).data.party[1]!;
    const owner = (id: number) => ({ originalTrainer: { name: 'ANA', id } });
    const party = player(game).data.party.slice(0, 2).map((m) => ({ ...m, ...owner(11111) }));
    const pick = async (id: number, inParty: boolean): Promise<number[]> => {
      const winner = { ...box, uid: 'premio', nickname: 'SUERTE', ...owner(id) };
      patch(game, { party: inParty ? [...party, winner] : party, boxes: [inParty ? [] : [null, winner, { ...winner, uid: 'huevo', isEgg: true, ...owner(12345) }]] });
      await orders(game, ['setvar', 'VAR_RESULT', 12345], ['special', 'PickLotteryCornerTicket'], ['copyvar', 'VAR_PRUEBA_A', 'VAR_0x8004'], ['copyvar', 'VAR_PRUEBA_B', 'VAR_0x8006']);
      return ['VAR_PRUEBA_A', 'VAR_PRUEBA_B'].map((v) => player(game).getVar(v));
    };
    // Con cuatro cifras iguales, tercer escalón; con una sola, nada.
    expect(await pick(22345, false)).toEqual([3, 1]);
    expect(await pick(22345, true)).toEqual([3, 0]);
    expect((await pick(20005, true))[0]).toBe(0);
  });
});

describe('sitios que cambian', () => {
  it('la Torre Espejismo se ve siempre que se fuerza, y nunca cuando ya se ha hundido', async () => {
    const game = await startGame(SAVE);
    const seen = async (state: number, forced: boolean): Promise<boolean> => {
      patch(game, { flags: [...player(game).data.flags.filter((f) => !/MIRAGE_TOWER_VISIBLE/.test(f)), ...(forced ? ['FLAG_FORCE_MIRAGE_TOWER_VISIBLE'] : [])] });
      await orders(game, ['setvar', 'VAR_MIRAGE_TOWER_STATE', state], ['special', 'SetMirageTowerVisibility']);
      return player(game).hasFlag('FLAG_MIRAGE_TOWER_VISIBLE');
    };
    expect([await seen(0, true), await seen(3, true)]).toEqual([true, false]);
  });

  it('el ascensor de los grandes almacenes sabe de qué planta se viene', async () => {
    const game = await startGame(SAVE);
    patch(game, { dynamicWarp: { mapConstant: 'LilycoveCity_DepartmentStore_3F', x: 1, y: 1 } });
    await orders(game, ['special', 'SetDeptStoreFloor']);
    expect(player(game).getVar('VAR_DEPT_STORE_FLOOR')).toBe(6);
    // De un sitio que no es una planta, se queda como estaba.
    patch(game, { dynamicWarp: { mapConstant: 'Route101', x: 1, y: 1 } });
    await orders(game, ['special', 'SetDeptStoreFloor']);
    expect(player(game).getVar('VAR_DEPT_STORE_FLOOR')).toBe(6);
  });
});

describe('órdenes sueltas', () => {
  it('banderas de entrenador, menús vacíos, el tiempo, la música y lo que no se conoce', async () => {
    const game = await startGame(SAVE);
    const beaten = player(game).data.flags.find((f) => f.startsWith('FLAG_DEFEATED_TRAINER_'))!.replace('FLAG_DEFEATED_', '');
    expect([await read(game, [['checktrainerflag', beaten]]), await read(game, [['checktrainerflag', 'TRAINER_STEVEN']])]).toEqual([1, 0]);
    expect(await read(game, [['setvar', 'VAR_RESULT', 9], ['multichoicegrid', 0, 0, 'MULTI_QUE_NO_HAY', 1, 0]])).toBe(0);
    expect(await read(game, [['setvar', 'VAR_RESULT', 9], ['setvar', 'VAR_0x8004', 999], ['special', 'ShowScrollableMultichoice']])).toBe(0);
    game.events.length = 0;
    await orders(game, ['resetweather'], ['doweather'], ['playdefaultbgm'], ['orden_inventada', 1, 2]);
    expect(game.events.filter((e) => e.type === 'script.unsupported')).toMatchObject([{ op: 'orden_inventada', detail: '1, 2' }]);
    // Otro dato del Frente que no es el resultado del combate, cero.
    expect(await read(game, [['setvar', 'VAR_RESULT', 9], ['frontier_get', 99]])).toBe(0);
  });

  it('la descripción de un objeto se enseña y se quita, si está encendida', async () => {
    const shown: unknown[] = [];
    const answers = { showItemDescription: async (view: unknown) => void shown.push(view) } as unknown as Answers;
    const show: Order[] = [['setvar', 'VAR_0x8006', 'ITEM_POTION'], ['showitemdescription'], ['hideitemdescription']];
    const off = await startGame(SAVE, answers);
    const before = off.calls.length;
    await orders(off, ...show);
    const plain = off.calls.slice(before);
    const on = await startGame(SAVE, answers, 7, { 'items.showDescription': 'always' } as never);
    const from = on.calls.length;
    await orders(on, ...show);
    expect(on.calls.slice(from).length).toBeGreaterThan(plain.length);
  });

  it('una evolución especial por guion', async () => {
    const game = await startGame(SAVE);
    const before = player(game).data.party.map((m) => m.speciesId);
    await orders(game, ['tryspecialevo', 'EVO_TRIGGER_SPIN', 'TRUE', 'FALSE']);
    expect(player(game).data.party.map((m) => m.speciesId)).toEqual(before);
  });
});

describe.skipIf(!hasKanto)('los barcos de las Islas Sete', () => {
  it('el menú de destinos no ofrece el sitio en el que se está, y guarda el elegido', async () => {
    const menus: (readonly string[])[] = [];
    const game = await startGame(kantoSaveNames[4]!, { choose: async (_prompt, options) => { menus.push(options); return 1; } }, 7, {}, KANTO);
    await orders(game, ['setvar', 'VAR_0x8004', 1], ['setvar', 'VAR_0x8005', 0], ['special', 'DrawSeagallopDestinationMenu']);
    const options = menus.at(-1)!;
    expect(new Set(options).size).toBe(options.length);
    expect(options.length).toBeGreaterThan(2);
    menus.length = 0;
    await orders(game, ['setvar', 'VAR_0x8004', 2], ['setvar', 'VAR_0x8005', 0], ['special', 'DrawSeagallopDestinationMenu']);
    expect(menus.at(-1)).not.toEqual(options);
    expect(await askInto(game, 'GetSelectedSeagallopDestination', ['setvar', 'VAR_RESULT', 4])).toBe(4);
  });
});
