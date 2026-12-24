import {
  RELEARN_KINDS, activeRelearnKinds, feature, fieldMoveType, itemWith, pokerusAfterBattle, pokerusRules, pokerusShown, relearnableMoves, speciesWith,
  type FeatureConfig, type MoveRelearnerView, type PokemonData, type RandomSource,
} from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, dataWith, readSave, startGame } from './harness';

const party = (): PokemonData[] => (readSave('01-littleroot') as { player: { party: PokemonData[] } }).player.party;
/** Un Pokémon de esa especie, con los movimientos de `moves`. */
const mon = (speciesId: string, level = 50, moves: string[] = ['tackle']): PokemonData =>
  ({ ...party()[0]!, speciesId, level, abilityId: 'none', heldItemId: null, moves: moves.map((moveId) => ({ moveId, pp: 5, ppUps: 0 })) }) as unknown as PokemonData;

describe('Recordar movimientos', () => {
  const list = async (features: FeatureConfig, who: PokemonData, kind: (typeof RELEARN_KINDS)[number], script = false, bag: string[] = []): Promise<string[]> => {
    const repo = dataWith(features);
    const g = await startGame('01-littleroot', {}, 5, features);
    let player = g.app.session.requirePlayer();
    for (const id of bag) {
      const added = player.inventory.add('tm_hm', id as never);
      if (added.ok) player = player.withInventory(added.value);
    }
    return relearnableMoves(kind, who, { config: await repo.getGameConfig(), player, species: await repo.getAllSpecies(), items: await repo.getAllItems(), script }).map(String);
  };
  it('por nivel; con las funciones, sin mirar el nivel y los de la preevolución', async () => {
    const low = await list({}, mon('gardevoir', 5), 'level');
    const all = await list({ 'relearner.anyLevel': true }, mon('gardevoir', 5), 'level');
    expect(all.length).toBeGreaterThan(low.length);
    const own = new Set(await list({ 'relearner.anyLevel': true }, mon('charmeleon', 5), 'level'));
    const both = await list({ 'relearner.anyLevel': true, 'relearner.preEvolution': true }, mon('charmeleon', 5), 'level');
    expect(both.some((m) => !own.has(m))).toBe(true);
    expect(new Set(both).size).toBe(both.length);
  });
  it('los huevo son los de la primera de su línea; los de MT, solo con la MT (menos ante un personaje)', async () => {
    const species = await data.getAllSpecies();
    const base = species.get('ralts' as never)!;
    expect(await list({}, mon('gardevoir'), 'egg')).toEqual(base.eggMoves!.map(String));
    expect(await list({}, mon('gardevoir'), 'machine')).toEqual([]);
    expect(await list({}, mon('gardevoir'), 'machine', false, ['tm_calm_mind'])).toEqual(['calm_mind']);
    const any = await list({}, mon('gardevoir'), 'machine', true);
    expect(any.length).toBeGreaterThan(10);
    expect(await list({ 'relearner.allMachines': true }, mon('gardevoir'), 'machine')).toEqual(any);
    expect((await list({}, mon('gardevoir'), 'tutor')).length).toBeGreaterThan(3);
  });
  it('solo los de nivel, si el juego no enciende más', async () => {
    const g = await startGame('01-littleroot');
    const player = g.app.session.requirePlayer();
    const kinds = async (f: FeatureConfig): Promise<readonly string[]> => activeRelearnKinds(await dataWith(f).getGameConfig(), player);
    expect(await kinds({})).toEqual(['level']);
    expect(await kinds({ 'relearner.all': true })).toEqual([...RELEARN_KINDS]);
    expect(await kinds({ 'relearner.eggFlag': '*', 'relearner.machines': true })).toEqual(['level', 'egg', 'machine']);
  });

  const relearn = async (features: FeatureConfig, steps: (view: MoveRelearnerView, n: number) => number | 'next'): Promise<{ views: MoveRelearnerView[]; moves: PokemonData['moves'] }> => {
    const views: MoveRelearnerView[] = [];
    const g = await startGame('01-littleroot', {
      runMoveRelearner: async (first, onChoose) => {
        const ui = { message: async () => undefined, ask: async () => true, chooseMoveToForget: async () => 0 };
        let view = first;
        for (let n = 0; n < 4; n++) {
          views.push(view);
          const step = steps(view, n);
          if (step === 'next') view = (await view.next?.()) ?? view;
          else {
            const result = await onChoose(step, ui);
            if (result === true) return;
            if (result) view = result;
          }
        }
      },
    }, 5, features);
    await g.moveTo('01-littleroot', { mapId: 'Route102', position: { x: 10, y: 10 }, facing: 'up' }, { party: [mon('gardevoir', 60, ['tackle', 'cut', 'surf', 'fly'])] });
    await g.app.summary.relearn({ area: 'party', index: 0 });
    return { views, moves: g.app.session.requirePlayer().data.party[0]!.moves };
  };
  it('en la ficha se sigue tras aprender uno, y al salir se pregunta', async () => {
    const { views, moves } = await relearn({}, (_v, n) => (n === 0 ? 0 : -1));
    expect(views).toHaveLength(2);
    expect(views[0]!.next).toBeUndefined();
    const learned = views[0]!.moves[0]!.name;
    expect(views[1]!.moves).toHaveLength(views[0]!.moves.length - 1);
    expect(views[1]!.moves.map((m) => m.name)).not.toContain(learned);
    expect(moves[0]!.pp).toBeGreaterThan(5);
  });
  it('sin PP llenos, el nuevo se queda con los que le quedaban al olvidado; SELECT cambia de tipo; ordenados por nombre', async () => {
    expect((await relearn({ 'relearner.fullPp': false }, (_v, n) => (n === 0 ? 0 : -1))).moves[0]!.pp).toBe(5);
    const { views } = await relearn({ 'relearner.all': true, 'relearner.sorted': true }, (_v, n) => (n === 0 ? 'next' : -1));
    expect(views[0]!.moveText).toBe('level up move');
    expect(views[1]!.moveText).toBe('egg move');
    const names = views[0]!.moves.map((m) => m.name);
    expect(names).toEqual([...names].sort());
  });
  it('sin concursos, la pantalla no tiene su vista', async () => {
    expect((await relearn({ 'contest.hideData': true }, () => -1)).views[0]!.contest).toBe('hidden');
  });
});

describe('Ficha y movimientos', () => {
  it('se cambia de sitio un movimiento, con sus PP', async () => {
    const g = await startGame('01-littleroot');
    const before = g.app.session.requirePlayer().data.party[0]!.moves;
    g.app.summary.swapMoves({ area: 'party', index: 0 }, 0, 1);
    const after = g.app.session.requirePlayer().data.party[0]!.moves;
    expect([after[0], after[1], ...after.slice(2)]).toEqual([before[1], before[0], ...before.slice(2)]);
  });
  it('las opciones de la ficha: mote y recordar', async () => {
    const options = async (f: FeatureConfig): Promise<unknown> => (await startGame('01-littleroot', {}, 5, f)).app.summary.options({ area: 'party', index: 0 });
    const on = (await options({})) as { rename: boolean; relearn: boolean };
    expect(on.rename).toBe(true);
    expect(await options({ 'summary.rename': false, 'relearner.inSummary': false })).toEqual({ rename: false, relearn: false });
  });
  it('el tipo de ahora de un movimiento, fuera de combate', async () => {
    const [moves, items, species] = await Promise.all([data.getAllMoves(), data.getAllItems(), data.getAllSpecies()]);
    const catalog = { moves, items, species } as never;
    const type = (who: PokemonData, move: string, weather = 'none'): string => fieldMoveType(who, moves.get(move as never)!, catalog, weather);
    expect(type(mon('castform'), 'weather_ball', 'rain')).toBe('water');
    expect(type({ ...mon('castform'), heldItemId: 'utility_umbrella' as never }, 'weather_ball', 'rain')).toBe('normal');
    expect(type({ ...mon('arceus'), heldItemId: 'flame_plate' as never }, 'judgment')).toBe('fire');
    expect(type({ ...mon('altaria'), abilityId: 'pixilate' as never }, 'tackle')).toBe('fairy');
    expect(type({ ...mon('delcatty'), abilityId: 'normalize' as never }, 'surf')).toBe('normal');
    expect(type(mon('pikachu'), 'surf')).toBe('water');
  });
});

describe('Objetos', () => {
  it('las MT reutilizables no se gastan ni se llevan; los de evolucionar al intercambiar, desde la mochila', async () => {
    const tm = (await data.getItem('tm_calm_mind' as never))!;
    expect(tm.reusable).toBeUndefined();
    expect(itemWith(tm, { 'machines.reusable': true })).toMatchObject({ reusable: true, important: true });
    const scale = (await data.getItem('dragon_scale' as never))!;
    expect(scale.effect.kind).toBe('none');
    expect(itemWith(scale, { 'items.heldEvolution': true })).toMatchObject({ effect: { kind: 'evolution' }, usage: 'field' });
  });
  it('con la función, la Escama Dragón evoluciona a Seadra', async () => {
    const evolve = async (features: FeatureConfig): Promise<string> => {
      const g = await startGame('01-littleroot', {}, 5, features);
      const seadra = { ...mon('seadra'), uid: 'seadra-1' } as unknown as PokemonData;
      await g.moveTo('01-littleroot', { mapId: 'Route102', position: { x: 10, y: 10 }, facing: 'up' }, { party: [seadra] });
      const player = g.app.session.requirePlayer();
      const added = player.inventory.add('items', 'dragon_scale' as never);
      if (added.ok) g.app.session.player = player.withInventory(added.value);
      await g.send({ type: 'item.use', itemId: 'dragon_scale' as never, targetUid: 'seadra-1' as never });
      return String(g.app.session.requirePlayer().data.party[0]!.speciesId);
    };
    expect(await evolve({ 'items.heldEvolution': true })).toBe('kingdra');
    expect(await evolve({})).toBe('seadra');
  });
});

describe('Pokérus', () => {
  const always: RandomSource = { nextInt: () => 0, range: (min: number) => min, chance: () => true, nextUint32: () => 0 };
  const three = (): PokemonData[] => ['zigzagoon', 'wurmple', 'poochyena'].map((s) => mon(s));
  const days = (f: FeatureConfig, team = three()): number[] => pokerusAfterBattle(team, pokerusRules({ features: f }), always).map((m) => m.pokerus?.daysLeft ?? -1);
  it('los huevos no se contagian solos; con infectEggs, sí', () => {
    const eggs = three().map((m) => ({ ...m, isEgg: true }));
    expect(days({}, eggs)).toEqual([-1, -1, -1]);
    expect(days({ 'pokerus.infectEggs': true }, eggs)[0]).toBeGreaterThan(0);
  });
  it('con una flag, hasta que esté puesta no se coge; y apagado, nunca', async () => {
    const player = (await startGame('01-littleroot')).app.session.requirePlayer();
    expect(pokerusRules({ features: { 'pokerus.flag': 'FLAG_X' } }, player).infectionOdds).toBe(0);
    expect(pokerusRules({ features: { 'pokerus.flag': 'FLAG_X' } }, player.setFlag('FLAG_X')).infectionOdds).toBe(3);
    expect(days({ 'pokerus.enabled': false })).toEqual([-1, -1, -1]);
  });
  it('pasa a los dos de al lado con los días que le quedan, o a uno con los de su cepa', () => {
    const sick = (): PokemonData[] => three().map((m, i) => (i === 1 ? { ...m, pokerus: { strain: 3, daysLeft: 1 } } : m));
    expect(days({}, sick())).toEqual([1, 1, 1]);
    expect(days({ 'pokerus.spreadBothSides': false, 'pokerus.spreadKeepsDays': false }, sick())).toEqual([4, 1, -1]);
  });
  it('se ve en el equipo y en la ficha', () => {
    const egg = { ...mon('ralts'), isEgg: true, pokerus: { strain: 1, daysLeft: 2 } };
    expect(pokerusShown({ ...egg, isEgg: false }, {})).toBe('active');
    expect(pokerusShown({ ...egg, isEgg: false, pokerus: { strain: 1, daysLeft: 0 } }, {})).toBe('cured');
    expect(pokerusShown(egg, {})).toBeNull();
    expect(pokerusShown(egg, { features: { 'pokerus.visibleOnEgg': true } })).toBe('active');
  });
});

describe('Dibujos de Game Boy Advance', () => {
  it('cambian los de combate, con su sitio, y el icono por separado', async () => {
    const venusaur = (await data.getSpecies('venusaur' as never))!;
    expect(speciesWith(venusaur, {})).toBe(venusaur);
    const gba = speciesWith(venusaur, { 'graphics.gbaSprites': true });
    expect(gba.sprites.front).toBe('pokemon/venusaur/front_gba.png');
    expect(gba.sprites.icon).toBe(venusaur.sprites.icon);
    expect(gba.sprites.female?.front).toBeUndefined();
    expect(gba.battlePic).not.toEqual(venusaur.battlePic);
    expect(speciesWith(venusaur, { 'graphics.gbaIcons': true }).sprites).toMatchObject({ front: venusaur.sprites.front, icon: 'pokemon/venusaur/icon_gba.png' });
    expect(feature({}, 'graphics.gbaFootprints')).toBe(false);
  });
});
