import {
  BATTLE_RULES, CHAMPIONS, GAME_RULES, RULE_GENERATIONS, RuledData, changesFor, chosenGeneration, environmentValue, featuresWithRules, gen, parseRuleChoice, patched, patchedAll, withRule,
  type GenerationData,
} from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { FetchDataRepository } from '../../../packages/pokeengine/src/boot/FetchDataRepository';
import { loadDomainServices } from '../../../packages/pokeengine/src/boot/domainServices';
import { data, startGame } from './harness';

describe('elegir las reglas de combate', () => {
  it('lo guardado se limpia de lo que no valga', () => {
    expect(parseRuleChoice(undefined)).toBe(GAME_RULES);
    expect(parseRuleChoice(null)).toBe(GAME_RULES);
    expect(parseRuleChoice({ all: 99, each: 'x' })).toEqual(GAME_RULES);
    expect(parseRuleChoice({ all: 3, each: { critChance: 1, noExiste: 2, burnDamage: 0.5 } })).toEqual({ all: 3, each: { critChance: 1 } });
  });

  it('todas a una generación, alguna suelta y vuelta atrás', () => {
    const all = { all: 4, each: {} };
    const one = withRule(all, 'critChance', 1);
    expect([chosenGeneration(one, 'critChance'), chosenGeneration(one, 'burnDamage'), chosenGeneration(GAME_RULES, 'burnDamage')]).toEqual([1, 4, null]);
    expect(withRule(one, 'critChance', null)).toEqual(all);
    const features = featuresWithRules({ 'battle.frostbite': true }, one);
    expect(Object.keys(features)).toHaveLength(BATTLE_RULES.length + 1);
    expect([gen({ features }, 'critChance'), gen({ features }, 'burnDamage')]).toEqual([1, 4]);
    expect(featuresWithRules(undefined, GAME_RULES)).toEqual({});
    expect(RULE_GENERATIONS).toEqual([null, 1, 2, 3, 4, 5, 6, 7, 8, 9, CHAMPIONS]);
  });

  it('los cambios de los datos: solo los de las reglas que no están como en el juego', () => {
    const list = [{ rule: 'updatedMoveData', from: 1, to: 5, changes: 'viejo' }, { rule: 'updatedMoveTypes', from: 1, to: 1, changes: 'tipo' }] as const;
    expect(changesFor(list, { 'rules.updatedMoveData': 3 }, undefined)).toEqual(['viejo']);
    expect(changesFor(list, { 'rules.updatedMoveData': 6 }, undefined)).toEqual([]);
    // Un juego que ya las trae así tiene los datos puestos.
    expect(changesFor(list, { 'rules.updatedMoveData': 3 }, { 'rules.updatedMoveData': 3 })).toEqual([]);
    const move = { id: 'a', power: 80, multiHit: true };
    expect(patched(move, [undefined])).toBe(move);
    expect(patched(move, [{ power: 60, multiHit: null }])).toEqual({ id: 'a', power: 60 });
    const all = new Map([['a', move]]);
    expect(patchedAll(all, [])).toBe(all);
    expect(patchedAll(all, [{ a: { power: 1 } }]).get('a')?.power).toBe(1);
  });

  it('las mismas instancias cambian por dentro y vuelven', async () => {
    const repo = new FetchDataRepository('');
    const { catalog } = await loadDomainServices(repo, { nextInt: () => 0 } as never);
    const [moves, abilities, chart, config] = [await repo.getAllMoves(), await repo.getAllAbilities(), await repo.getTypeChart(), await repo.getGameConfig()];
    const now = (): unknown[] => [catalog.moves.get('tackle')!.power, catalog.moves.get('bite')!.type, catalog.moves.get('crunch')!.category, chart.multiplier('ghost', 'steel'), chart.multiplier('dragon', 'fairy'), gen(config, 'critChance'), gen(catalog, 'critChance')];
    const latest = now();
    expect(latest).toEqual([40, 'dark', 'physical', 1, 0, 9, 9]);
    await repo.chooseRules({ all: 3, each: {} });
    expect(now()).toEqual([35, 'dark', 'special', 0.5, 0, 3, 3]);
    await repo.chooseRules({ all: 1, each: {} });
    expect(catalog.moves.get('bite')!.type).toBe('normal');
    await repo.chooseRules(GAME_RULES);
    expect(now()).toEqual(latest);
    expect([await repo.getAllMoves(), await repo.getAllAbilities(), await repo.getGameConfig()]).toEqual([moves, abilities, config]);
    expect(await repo.getAllMoves()).toBe(moves);
  });

  it('sin datos de otras generaciones solo cambian las reglas', () => {
    const generations: GenerationData | undefined = undefined;
    const ruled = new RuledData({ moves: new Map(), abilities: new Map(), typeChart: { fire: { grass: 2 } }, own: {}, features: {}, ...(generations ? { generations } : {}) });
    ruled.choose({ all: 2, each: {} });
    expect(gen(ruled, 'critChance')).toBe(2);
    expect(ruled.typeChart.multiplier('fire', 'grass')).toBe(2);
  });

  it('la partida las pide por la aplicación', async () => {
    const game = await startGame('01-littleroot', {}, 7, { 'rules.critChance': 5 });
    await game.app.rules.choose({ all: 3, each: {} });
    expect(gen(await game.app.queries.gameConfig(), 'burnDamage')).toBe(3);
    await game.app.rules.choose(GAME_RULES);
    expect(gen(await game.app.queries.gameConfig(), 'burnDamage')).toBe(9);
    expect(gen(await game.app.queries.gameConfig(), 'critChance')).toBe(5);
  });

  it('la animación de Poder Secreto de cada sitio y generación', async () => {
    const { battleEnvironments: environments } = await data.getGameConfig();
    const at = (generation: number, place = 'cave'): string | null => environmentValue({ environments, features: { 'rules.secretPowerAnimation': generation } }, place, 'secretPowerAnimation', 'secretPowerAnimation');
    expect([at(3), at(9), at(3, 'grass'), at(9, 'grass')]).toEqual(['bite', 'rock_throw', 'needle_arm', 'needle_arm']);
    expect(at(9, 'no_existe')).toBeNull();
    const moves = await data.getAllMoves();
    for (const [place, values] of Object.entries(environments ?? {})) for (const id of Object.values(values.secretPowerAnimation ?? {})) expect([place, id, moves.has(id as never)]).toEqual([place, id, true]);
  });
});
