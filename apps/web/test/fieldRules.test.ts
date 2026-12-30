import type { FeatureConfig, PokemonData } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { ExecuteBattleTurnUseCase, patched } from '@pokejs/core';
import { startGame, type Answers, type Game } from './harness';
import { orders } from './orders';

/** Los ajustes por generación de fuera del combate, jugando. */
const player = (g: Game) => g.app.session.requirePlayer();
/** Una partida con esas funciones encendidas. */
const start = async (features: FeatureConfig, answers: Answers = {}): Promise<Game> => {
  const game = await startGame('02-oldale', answers);
  const config = await game.app.scripts.gameConfig();
  Object.assign(game.app.scripts, { config: { ...config, features: { ...config.features, ...features } }, engine: null });
  return game;
};
/** Cambia a los del equipo. */
const party = (game: Game, change: (mon: PokemonData, i: number) => PokemonData, size = 6): void => {
  game.app.session.player = player(game).with({ party: player(game).data.party.slice(0, size).map(change) });
};

describe('el veneno al andar', () => {
  const poisoned = (hp: number) => (mon: PokemonData): PokemonData => ({ ...mon, currentHp: hp, status: { kind: 'poison' } });
  const steps = async (game: Game, n: number): Promise<boolean[]> => {
    const out: boolean[] = [];
    for (let i = 0; i < n; i++) out.push(await game.app.scripts.poisonStep());
    return out;
  };

  it('con la configuración de expansion no duele', async () => {
    const game = await start({});
    party(game, poisoned(2), 1);
    expect(await steps(game, 8)).not.toContain(true);
    expect(player(game).data.party[0]!.currentHp).toBe(2);
  });

  it('en la 4.ª generación, cada cuatro pasos quita uno y a 1 PS se pasa', async () => {
    const game = await start({ 'mechanics.poisonDamage': 4 });
    party(game, poisoned(3), 1);
    expect(await steps(game, 4)).toEqual([false, false, false, false]);
    expect(player(game).data.party[0]!.currentHp).toBe(2);
    game.said.length = 0;
    expect((await steps(game, 4))[3]).toBe(true);
    expect(player(game).data.party[0]).toMatchObject({ currentHp: 1, status: { kind: 'none' } });
    expect(game.said.join(' ')).toMatch(/survived the poisoning/);
  });

  it('en la 3.ª, sin nadie en pie se vuelve al Centro', async () => {
    const game = await start({ 'mechanics.poisonDamage': 3 });
    party(game, poisoned(1), 1);
    game.said.length = 0;
    expect((await steps(game, 4))[3]).toBe(true);
    expect(game.said.join(' ')).toMatch(/fainted/);
    // Al llegar, curado.
    expect(player(game).data.party[0]!.currentHp).toBeGreaterThan(1);
  });
});

describe('los repelentes', () => {
  it('sin el menú se ofrece solo el primero, y con la variable, el último usado', async () => {
    const count = async (features: FeatureConfig, last?: string) => {
      const game = await start(features);
      await orders(game, ['additem', 'ITEM_REPEL', 1], ['additem', 'ITEM_MAX_REPEL', 1]);
      if (last) game.app.session.player = player(game).with({ lastSprayItem: last });
      await orders(game, ['specialvar', 'VAR_TEMP_1', 'GetSprayCount']).catch(() => undefined);
      return game;
    };
    const scripts = (game: Game) => game.app.scripts as unknown as { spraySpecial(action: string, run: object, silent: boolean): Promise<{ temps: Record<string, number> }> };
    const ask = async (game: Game, action: string) => (await scripts(game).spraySpecial(action, { temps: {}, strVars: [] }, true)).temps['VAR_RESULT'];
    const normal = await count({});
    const single = await count({ 'items.sprayMenu': false });
    expect([await ask(normal, 'spray.count'), await ask(single, 'spray.count')]).toEqual([2, 1]);
    const first = await ask(normal, 'spray.first');
    const remembers = await count({ 'items.lastSprayVariable': 'VAR_PRUEBA' }, 'max_repel');
    expect(await ask(remembers, 'spray.first')).not.toBe(first);
  });
});

describe('los regalos', () => {
  it('Sincronía les pasa su naturaleza en la 7.ª generación', async () => {
    const natureOf = async (generation: number) => {
      const game = await start({ 'mechanics.synchronizeNature': generation });
      party(game, (mon) => ({ ...mon, abilityId: 'synchronize' as never, nature: 'quirky' }), 1);
      const natures = new Set<string>();
      for (let i = 0; i < 4; i++) {
        await orders(game, ['givemon', 'SPECIES_ZIGZAGOON', 5]);
        natures.add(player(game).data.party.at(-1)!.nature);
      }
      return [...natures];
    };
    expect(await natureOf(7)).toEqual(['quirky']);
    expect(await natureOf(9)).not.toEqual(['quirky']);
  });
});

describe('el PC', () => {
  it('el menú de las cajas, en el orden de cada generación', async () => {
    const menu = async (generation: number): Promise<string> => {
      let labels = '';
      const game = await start({ 'mechanics.pcMenuOrder': generation }, { choose: async (_prompt: string, options: readonly string[]) => { labels ||= options.join(' / '); return -1; }, runPokemonStorage: async () => undefined } as never);
      await orders(game, ['special', 'ShowPokemonStorageSystemPC']);
      return labels;
    };
    expect([await menu(3), await menu(5), await menu(9)]).toEqual([
      expect.stringMatching(/^WITHDRAW.*DEPOSIT.*MOVE/i), expect.stringMatching(/^DEPOSIT.*WITHDRAW.*MOVE/i), expect.stringMatching(/^MOVE.*DEPOSIT.*WITHDRAW/i),
    ]);
  });

  it('al soltar a uno, el objeto que llevaba vuelve a la mochila desde la 8.ª generación', async () => {
    const left = async (generation: number): Promise<number> => {
      let asked = false;
      const game = await start({ 'mechanics.pcReleasedItem': generation }, {
        choose: async () => (asked ? -1 : ((asked = true), 0)),
        runPokemonStorage: async (pc: { release(spot: object): Promise<unknown> }) => void (await pc.release({ area: 'box', box: 0, index: 0 })),
      } as never);
      const mon = { ...player(game).data.party[0]!, uid: 'caja', heldItemId: 'leftovers' as never };
      game.app.session.player = player(game).with({ boxes: Array.from({ length: 14 }, (_, i) => Array.from({ length: 30 }, (_, k) => (i + k === 0 ? mon : null))) as never });
      const before = player(game).inventory.quantityOf('leftovers' as never);
      await orders(game, ['special', 'ShowPokemonStorageSystemPC']);
      expect(player(game).data.boxes[0]?.[0] ?? null).toBeNull();
      return player(game).inventory.quantityOf('leftovers' as never) - before;
    };
    expect([await left(7), await left(9)]).toEqual([0, 1]);
  });
});

describe('objetos y evoluciones', () => {
  const evs = (hp: number) => ({ hp, attack: 0, defense: 0, speed: 0, spAttack: 0, spDefense: 0 });
  /** Usa ese objeto con el primero del equipo. */
  const use = async (features: FeatureConfig, item: string, mon: Partial<PokemonData>, more: object = {}): Promise<PokemonData> => {
    const game = await start(features);
    // El catálogo de objetos lee la configuración del repositorio.
    const repository = (game.app.scripts as unknown as { repository: { getGameConfig(): Promise<object> } }).repository;
    const config = await game.app.scripts.gameConfig();
    repository.getGameConfig = async () => config;
    party(game, (m) => ({ ...m, ...mon }), 1);
    await orders(game, ['additem', `ITEM_${item.toUpperCase()}`, 1]);
    await game.app.commands.dispatch({ type: 'item.use', itemId: item as never, targetUid: player(game).data.party[0]!.uid, ...more });
    learnt = game.app.session.pendingFormMove?.moveId ?? null;
    return player(game).data.party[0]!;
  };
  /** Lo que se le enseña al último después de cambiar de forma. */
  let learnt: string | null = null;


  it('las bayas que bajan EV: diez o, en la 4.ª generación, de golpe a 100', async () => {
    const after = async (generation: number, hp: number) => (await use({ 'mechanics.berryEvJump': generation }, 'pomeg_berry', { evs: evs(hp), friendship: 0 })).evs.hp;
    expect([await after(9, 200), await after(4, 200), await after(4, 50)]).toEqual([190, 100, 40]);
  });

  it('las vitaminas llegan a 252 o, hasta la 5.ª, a su propio tope', async () => {
    const after = async (generation: number) => (await use({ 'mechanics.evCap': generation }, 'hp_up', { evs: evs(250) })).evs.hp;
    expect([await after(9), await after(5)]).toEqual([252, 255]);
  });

  it('al evolucionar a nivel 1, los movimientos de nivel 1 no se aprenden desde la 8.ª', async () => {
    const learnt = async (generation: number) => {
      const game = await start({ 'mechanics.evolutionLevelOneMoves': generation });
      const evolution = game.app.scripts.evolution as unknown as { evolve(uid: string, into: string, canStop: boolean): Promise<boolean>; config: object };
      evolution.config = await game.app.scripts.gameConfig();
      party(game, (m) => ({ ...m, speciesId: 'abra' as never, level: 1, moves: [{ moveId: 'teleport' as never, pp: 5, ppUps: 0 }] }), 1);
      await evolution.evolve(player(game).data.party[0]!.uid, 'kadabra', false);
      return player(game).data.party[0]!.moves.length;
    };
    const [now, before] = [await learnt(9), await learnt(7)];
    expect(before).toBeGreaterThan(now);
  });

  it('el Catálogo Rotom, de vuelta a su forma base, enseña Impactrueno siempre o, hasta la 8.ª, solo si no le queda ninguno', async () => {
    const taught = async (generation: number, ...moves: string[]): Promise<[string, string | null]> => {
      const mon = await use({ 'mechanics.formMenuBaseMove': generation }, 'rotom_catalog', { speciesId: 'rotom_heat' as never, moves: moves.map((moveId) => ({ moveId: moveId as never, currentPp: 5, ppUps: 0 })) as never }, { choice: 0 });
      return [String(mon.speciesId), learnt];
    };
    expect(await taught(9, 'overheat', 'uproar')).toEqual(['rotom', 'thunder_shock']);
    expect(await taught(8, 'overheat', 'uproar')).toEqual(['rotom', null]);
    expect(await taught(8, 'overheat')).toEqual(['rotom', 'thunder_shock']);
  });

  it('la Baya Aranja de Shuckle se vuelve Zumo de Baya en la 2.ª generación', async () => {
    const held = async (generation: number, roll: number) => {
      const game = await start({ 'mechanics.heldBerryJuice': generation });
      party(game, (m) => ({ ...m, speciesId: 'shuckle' as never, heldItemId: 'oran_berry' as never }), 1);
      const config = await game.app.scripts.gameConfig();
      const turn = { data: { getGameConfig: async () => config, getAllItems: async () => new Map() }, session: game.app.session, events: { publish: () => undefined }, random: { nextInt: () => roll } };
      await (ExecuteBattleTurnUseCase.prototype as unknown as { pickUpItems(this: object, facility: boolean): Promise<void> }).pickUpItems.call(turn, false);
      return player(game).data.party[0]!.heldItemId;
    };
    expect([await held(2, 0), await held(2, 1), await held(9, 0)]).toEqual(['berry_juice', 'oran_berry', 'oran_berry']);
  });
});

it('la categoría y el efecto de los concursos de otra generación se juntan', () => {
  const move = { id: 'absorb', contest: { category: 'clever', effect: 'nuevo', comboMoves: ['growth'] } };
  expect(patched(move, [{ contest: { category: 'smart' } }, { contest: { effect: 'viejo' } }] as never).contest).toEqual({ category: 'smart', effect: 'viejo', comboMoves: ['growth'] });
});
