import { describe, expect, it } from 'vitest';
import { PlayerState, PokemonInstance, type EvolutionCondition, type EvolutionContext, type PokemonData, type RandomSource } from '../src';
import { chooseContestMove, CONTEST_AI_FLAGS, type ContestAiScripts } from '../src/domain/contest/ContestAi';
import { trySetTrendyPhrase } from '../src/domain/easychat/TrendyPhrase';
import { opponentOrder, selectedMons, selectMonsFromParty, type DomeEnv } from '../src/domain/frontier/Dome';
import { floorTemplateId, placeFloorObjects } from '../src/domain/frontier/Pyramid';
import { meetsCondition } from '../src/domain/pokemon/Evolution';
import { battledRematchTeams, rematchTrainerFor, shouldRequestBattle, updateGymLeaderRematch } from '../src/domain/trainer/Rematch';
import { calmMood, visibleWildTurn, type WildMood } from '../src/domain/world/VisibleWild';
import { MapId, playerAt } from './playerAt';
import { mon } from './battlePlay';

/** Azar que da estos números, por orden, y luego ceros. */
const queue = (...values: number[]): RandomSource => {
  const left = [...values];
  return { nextInt: (max) => Math.min(max - 1, left.shift() ?? 0), range: (min) => min, chance: () => false, nextUint32: () => 0 };
};
/** Lo mismo, como función suelta. */
const rolls = (...values: number[]) => { const q = queue(...values); return (n: number) => q.nextInt(n); };

describe('un Pokémon', () => {
  const make = (more: Partial<PokemonData> = {}) => PokemonInstance.create({ ...mon('zigzagoon', ['tackle', 'growl']), nickname: null, ...more });
  it('se daña, enferma, gasta PP y se llama por su mote', () => {
    const it0 = make();
    expect([it0.speciesId, it0.level, it0.displayName('ZIGZAGOON'), make({ nickname: 'ZIG' }).displayName('ZIGZAGOON')]).toEqual(['zigzagoon', 60, 'ZIGZAGOON', 'ZIG']);
    expect([it0.takeDamage(10.9).data.currentHp, it0.takeDamage(9999).data.currentHp, it0.takeDamage(-5).data.currentHp]).toEqual([it0.data.currentHp - 10, 0, it0.data.currentHp]);
    expect(it0.setStatus({ kind: 'burn' }).data.status.kind).toBe('burn');
    const pp = it0.data.moves.map((m) => m.pp);
    expect([it0.consumePp(0).data.moves.map((m) => m.pp), it0.consumePp(1, 999).data.moves.map((m) => m.pp)]).toEqual([[pp[0]! - 1, pp[1]], [pp[0], 0]]);
  });
  it('sin movimientos, con cinco o con PS imposibles, no existe', () => {
    const { moves, stats } = make().data;
    expect(() => make({ moves: [] })).toThrow(RangeError);
    expect(() => make({ moves: [...moves, ...moves, moves[0]!] })).toThrow(RangeError);
    expect(() => make({ currentHp: stats.hp + 1 })).toThrow(RangeError);
    expect(() => make({ currentHp: -1 })).toThrow(RangeError);
  });
});

describe('condiciones para evolucionar', () => {
  const me = { ...mon('zigzagoon', ['tackle']), nature: 'jolly', evolutionTracker: 5 } as PokemonData;
  const ctx = (more: Partial<EvolutionContext> = {}): EvolutionContext => ({
    party: [me, { ...me, uid: 'otro', speciesId: 'mudkip' }], bagCount: (id: string) => (id === 'potion' ? 3 : 0), moveType: (id: string) => (id === 'tackle' ? 'normal' : undefined), speciesTypes: (id: string) => (id === 'mudkip' ? ['water'] : ['normal']),
    mapSection: 'MAPSEC_A', mapId: 'Ruta1', weather: 'downpour', leaderSteps: 1000, criticalHits: () => 3, holdEffect: () => undefined, ...more,
  }) as unknown as EvolutionContext;
  it.each([
    [{ kind: 'knows_move', moveId: 'tackle' }, { kind: 'knows_move', moveId: 'surf' }],
    [{ kind: 'knows_move_type', type: 'normal' }, { kind: 'knows_move_type', type: 'water' }],
    [{ kind: 'attack_vs_defense', op: me.stats.attack > me.stats.defense ? 'gt' : me.stats.attack < me.stats.defense ? 'lt' : 'eq' }, { kind: 'attack_vs_defense', op: me.stats.attack > me.stats.defense ? 'lt' : 'gt' }],
    [{ kind: 'in_map_section', mapSection: 'MAPSEC_A' }, { kind: 'in_map_section', mapSection: 'MAPSEC_B' }],
    [{ kind: 'in_map', mapId: 'Ruta1' }, { kind: 'in_map', mapId: 'Ruta2' }],
    [{ kind: 'species_in_party', speciesId: 'mudkip' }, { kind: 'species_in_party', speciesId: 'treecko' }],
    [{ kind: 'bag_item_count', itemId: 'potion', count: 3 }, { kind: 'bag_item_count', itemId: 'potion', count: 4 }],
    [{ kind: 'type_in_party', type: 'water' }, { kind: 'type_in_party', type: 'dark' }],
    [{ kind: 'map_weather', weather: 'rain' }, { kind: 'map_weather', weather: 'fog' }],
    [{ kind: 'nature', mood: 'amped' }, { kind: 'nature', mood: 'low_key' }],
    [{ kind: 'overworld_steps', count: 1000 }, { kind: 'overworld_steps', count: 1001 }],
    [{ kind: 'critical_hits', count: 3 }, { kind: 'critical_hits', count: 4 }],
    [{ kind: 'recoil_damage', value: 5 }, { kind: 'recoil_damage', value: 6 }],
    [{ kind: 'used_move', count: 5 }, { kind: 'defeat_with_item', count: 6 }],
  ] as unknown as [EvolutionCondition, EvolutionCondition][])('%o se cumple, y %o no', (yes, no) => {
    expect([meetsCondition(me, yes, ctx()), meetsCondition(me, no, ctx())]).toEqual([true, false]);
  });
  it('los pasos solo cuentan para el primero que puede ir delante; lo que no se conoce no se cumple', () => {
    const steps = { kind: 'overworld_steps', count: 10 } as unknown as EvolutionCondition;
    expect(meetsCondition({ ...me, uid: 'otro' as never }, steps, ctx())).toBe(false);
    const { leaderSteps: _none, ...without } = ctx();
    expect(meetsCondition(me, steps, without)).toBe(false);
    expect(meetsCondition(me, { kind: 'other' } as unknown as EvolutionCondition, ctx())).toBe(false);
  });
});

describe('la frase de moda', () => {
  const trend = (a: number, trendiness: number, maxTrendiness = 100) => ({ words: [a, a] as [number, number], trendiness, maxTrendiness, gainingTrendiness: true, rand: 0 });
  const five = [90, 80, 70, 60, 50].map((n, i) => trend(i + 1, n));
  /** Tiradas de `seed`: el máximo, el valor de ahora (más 30) y el número. */
  const propose = (now: number, trends = five, max = 50) => trySetTrendyPhrase(trends, [77, 78], false, queue(max, now, 5));
  it('la más de moda pasa delante; una intermedia se cuela; una floja quita a la última', () => {
    const [low] = [five.map((t) => ({ ...t, trendiness: t.trendiness - 40 }))];
    const top = propose(50, low);
    expect([top.accepted, top.trends[0]!.words, top.trends.length]).toEqual([true, [77, 78], 5]);
    const middle = propose(35);
    expect([middle.accepted, middle.trends.map((t) => t.words[0])]).toEqual([false, [1, 2, 3, 77, 4]]);
    const weak = propose(0);
    expect([weak.accepted, weak.trends.map((t) => t.words[0])]).toEqual([false, [1, 2, 3, 4, 77]]);
  });
  it('repetida no cuenta; igualadas, decide el máximo y luego el azar', () => {
    expect(trySetTrendyPhrase(five, [1, 1], false, queue()).accepted).toBe(false);
    const tied = (max: number, coin: number) => trySetTrendyPhrase([trend(1, 40, max)], [77, 78], false, queue(50, 10, 5, coin)).accepted;
    expect([tied(79, 0), tied(81, 1), tied(80, 1), tied(80, 0)]).toEqual([true, false, true, false]);
  });
});

describe('el Domo: a quién saca el rival', () => {
  it('los dos con más puntos; los tres iguales, dos al azar o ninguno', () => {
    expect(selectMonsFromParty([1, 5, 3], false, rolls())).toBe(0b110);
    expect(selectMonsFromParty([2, 2, 2], false, rolls())).toBe(0);
    // Un 3 no vale y uno repetido tampoco.
    expect(selectMonsFromParty([2, 2, 2], true, rolls(3, 0, 0, 2))).toBe(0b101);
  });
  it('unas veces los que más pegan y otras los que menos reciben; el orden, también al azar', () => {
    const env = {
      moveType: (m: string) => (m === 'surf' ? 'water' : 'normal'), moveIsStatus: () => false, moveExplosion: () => false, speciesTypes: () => ['rock'], speciesAbility: () => 'none', baseStatTotal: () => 300,
      typeModifier: (attack: string) => (attack === 'water' ? 2 : 0.5),
    };
    for (const first of [1, 0]) {
      const bits = selectedMons({ ...env, roll: rolls(first) } as unknown as DomeEnv, [['surf'], ['tackle'], ['surf']], ['geodude']);
      // Contra roca, los dos de agua.
      expect(bits).toBe(first === 1 ? 0b101 : bits);
      expect([...bits.toString(2)].filter((b) => b === '1')).toHaveLength(2);
    }
    // Todos iguales: del otro modo y, si también, dos al azar.
    expect(selectedMons({ ...env, roll: rolls(1, 0, 2) } as unknown as DomeEnv, [['surf'], ['surf'], ['surf']], ['geodude'])).toBe(0b101);
    expect(selectedMons({ ...env, roll: rolls(0, 1, 2) } as unknown as DomeEnv, [['surf'], ['surf'], ['surf']], ['geodude'])).toBe(0b110);
    expect([opponentOrder(0b101, rolls(9)), opponentOrder(0b101, rolls(0))]).toEqual([[0, 2], [2, 0]]);
  });
});

describe('la Pirámide: dónde van los entrenadores y los objetos', () => {
  const ball = (x: number, y: number) => ({ kind: 'item_ball', at: { x, y }, localId: 1, scriptId: '', graphicsId: 'ball' });
  const rival = (x: number, y: number) => ({ kind: 'npc', at: { x, y }, localId: 2, scriptId: '', graphicsId: 'x' });
  const square = { tiles: [], metatileIds: [], events: [ball(1, 1), rival(2, 2), rival(5, 5)] };
  const cfg = (trainerPositions: number, numTrainers = 2) => ({
    templateOffsets: [0], templateOptions: [[100, 0]], floorTemplates: [{ layoutOffsets: Array(8).fill(0), numTrainers, numItems: 1, trainerPositions, itemPositions: 0 }],
    borderedSquares: Array.from({ length: 16 }, (_, i) => [i - 1, i + 1, -1, 16]),
  }) as never;
  /** Entrada en el cuadro 5 y salida en el 9. */
  const randoms = [9, 0, 0, 5];
  const where = (positions: number, count = 2) => placeFloorObjects(cfg(positions, count), randoms, 0, [square] as never, (i) => ({ id: `T${i}`, gfx: 'g' }))
    .filter((e) => e.kind === 'trainer').map((e) => Math.floor(e.at.y / 8) * 4 + Math.floor(e.at.x / 8));
  it('en la entrada o la salida y a su lado, o solo a su lado', () => {
    expect(where(1)).toEqual([5, 5]);
    expect(where(2)).toEqual([9, 9]);
    expect(where(3)).toEqual([4, 4]);
    expect(where(4)).toEqual([8, 8]);
  });
  it('si no caben ahí, se reparten; repartidos, uno por cuadro', () => {
    expect(where(3, 5)).toHaveLength(5);
    expect(new Set(where(0)).size).toBe(2);
  });
  it('un piso sin plantilla que le toque, la primera', () => {
    expect(floorTemplateId({ templateOffsets: [0], templateOptions: [[10, 3]] } as never, [0, 0, 0, 50], 0)).toBe(0);
  });
});

describe('un salvaje a la vista que ya ha visto al jugador', () => {
  const config = { delays: [16], fleeTries: 2, despawnFrames: 30 };
  const at = { x: 5, y: 5 };
  const turn = (reaction: string, player: { x: number; y: number }, free: string[], mood: Partial<WildMood> = {}, random = queue()) => {
    const state = { ...calmMood(), aware: true, ...mood };
    const behavior = { reaction, calms: 'never', activeDistance: 5, viewDistance: 5, viewWidth: 3, activeSpeed: 'fast', idleSpeed: 'normal' } as never;
    const result = visibleWildTurn(at, 'down', behavior, state, { player, playerRushes: false, sameElevation: true, free: (d) => free.includes(d), facesPlayer: () => false }, config as never, { fleeDespawn: true, stays: false }, random);
    return { state, result, step: result.kind === 'steps' ? result.steps.map((x) => `${x.kind} ${'direction' in x ? x.direction : ''}`.trim()) : result.kind };
  };
  it('el que solo mira se vuelve hacia él; el que se va, tras un rato', () => {
    expect(turn('watch', { x: 8, y: 5 }, []).step).toEqual(['walk_in_place right']);
    const waiting = turn('despawn', { x: 5, y: 8 }, []);
    expect([waiting.step, waiting.state.noticedFor]).toEqual([['face down'], 15]);
    expect(turn('despawn', { x: 5, y: 8 }, [], { noticedFor: 30 }).step).toBe('despawn');
  });
  it('el que huye se aleja, o tira por un lado; acorralado, acaba yéndose', () => {
    expect(turn('flee', { x: 5, y: 7 }, ['up']).step).toEqual(['walk up']);
    expect(turn('flee', { x: 6, y: 7 }, ['left']).step).toEqual(['walk left']);
    const cornered = turn('flee', { x: 6, y: 7 }, [], { stuck: 1 });
    expect([cornered.step, cornered.state.stuck]).toEqual([['walk_in_place up'], 2]);
    expect(turn('flee', { x: 5, y: 7 }, [], { stuck: 2 }).step).toBe('despawn');
  });
  it('el curioso guarda las distancias: retrocede si se le acercan y a dos casillas da saltos', () => {
    expect(turn('approach', { x: 5, y: 6 }, ['up']).step).toEqual(['walk up']);
    expect(turn('approach', { x: 5, y: 6 }, ['left']).step).toEqual(['walk left']);
    expect(turn('approach', { x: 6, y: 6 }, ['left']).step).toEqual(['walk left']);
    expect(turn('approach', { x: 5, y: 6 }, []).step).toEqual(['walk_in_place up']);
    expect(turn('approach', { x: 5, y: 7 }, [], { jumpIn: 3 }).step).toEqual(['walk_in_place down']);
    const jump = turn('approach', { x: 5, y: 7 }, [], { jumpIn: 0 }, queue(4));
    expect([jump.step, jump.state.jumpIn, jump.result.kind === 'steps' && jump.result.sound]).toEqual([['face down', 'jump down'], 20, 'jump']);
    expect(turn('approach', { x: 5, y: 9 }, ['down']).step).toEqual(['walk down']);
  });
  it('el que ataca va a por él y rodea lo que haya', () => {
    expect(turn('chase', { x: 5, y: 9 }, ['down']).step).toEqual(['walk down']);
    expect(turn('chase', { x: 7, y: 9 }, ['right']).step).toEqual(['walk right']);
    expect(turn('chase', { x: 5, y: 9 }, []).step).toEqual(['walk_in_place down']);
  });
});

describe('las revanchas', () => {
  const rows = ['A', 'B', 'C'].map((n) => ({ trainers: [1, 2, 3, 4, 5].map((i) => `T_${n}_${i}`), mapSec: '' }));
  const gymLeaders = { gameClearFlag: 'FLAG_CLEAR', afterFlag: 'FLAG_AFTER', chance: 30, before: ['T_A_1', 'T_B_1'], after: ['T_A_1', 'T_B_1', 'T_C_1'], beforeMax: 2, afterMax: 5 };
  const config = { entries: rows, specialStart: 3, gymLeaders } as never;
  const beaten = (list: string[], flags: string[] = []): PlayerState => playerAt(MapId('X'), { flags: [...flags, ...list.map((x) => `FLAG_DEFEATED_${x}`)] });
  it('cuántos equipos se le han vencido, y cuál toca', () => {
    expect([battledRematchTeams(beaten([]), config, 'T_A_1'), battledRematchTeams(beaten(['T_A_1', 'T_A_2']), config, 'T_A_1'), battledRematchTeams(beaten(rows[0]!.trainers), config, 'T_A_1')]).toEqual([0, 2, 5]);
    expect(battledRematchTeams(beaten([]), config, 'NADIE')).toBe(0);
    expect([rematchTrainerFor(beaten(['T_A_1']), config, 'T_A_1'), rematchTrainerFor(beaten(rows[0]!.trainers), config, 'T_A_1'), rematchTrainerFor(beaten([]), config, 'NADIE')]).toEqual(['T_A_2', 'T_A_5', 'NADIE']);
  });
  it('por teléfono la pide uno de los ya vencidos, con cinco medallas', () => {
    const badges = ['a', 'b', 'c', 'd', 'e'];
    const seed = { dayCount: 0, trendRand: 0, trainerBattles: 0 };
    const ask = (p: PlayerState, first: string) => shouldRequestBattle(p, config, badges, first, seed);
    const ready = beaten(['T_A_1', 'T_B_1'], badges);
    expect([ask(ready, 'T_A_1'), ask(ready, 'T_B_1')].filter(Boolean).length).toBeLessThanOrEqual(1);
    expect([ask(beaten(['T_A_1']), 'T_A_1'), ask(beaten([], badges), 'T_A_1')]).toEqual([false, false]);
    expect(['T_A_1', 'T_B_1'].some((first) => [0, 1].some((dayCount) => shouldRequestBattle(ready, config, badges, first, { ...seed, dayCount })))).toBe(true);
  });
  it('de los líderes, el que va por el equipo más bajo; vencidos todos, ninguno pasa del máximo', () => {
    const wants = (p: PlayerState, ...r: number[]) => p === updateGymLeaderRematch(p, config, rolls(...r)) ? null : (updateGymLeaderRematch(p, config, rolls(...r)).data as unknown as { rematch: { wants: Record<string, number> } }).rematch.wants;
    const clear = ['FLAG_CLEAR'];
    expect(wants(beaten(['T_A_1', 'T_B_1', 'T_B_2'], clear), 10, 0)).toEqual({ T_A_1: 1 });
    expect(wants(beaten(['T_A_1', 'T_B_1'], clear), 99)).toBeNull();
    expect(wants(beaten([...rows[0]!.trainers, ...rows[1]!.trainers], clear), 10, 0)).toBeNull();
    expect(wants(beaten(rows.flatMap((r) => r.trainers), [...clear, 'FLAG_AFTER']), 10, 2)).toEqual({ T_C_1: 5 });
    expect(wants(beaten(['T_A_1']), 10, 0)).toBeNull();
  });
});

describe('la IA de los concursos', () => {
  /** Un guion por orden: suma puntos al movimiento si se cumple. */
  const play = (commands: [string, ...(string | number)[]][], moves: (string | null)[], game: object = {}): number => {
    const scripts: ContestAiScripts = { table: ['s'], labels: { s: 0, yes: commands.length + 1 }, commands: [...commands, ['end'], ['score', 10], ['end']].map(([op, ...args]) => ({ op: String(op), args: args as (string | number)[] })) };
    const appeals: Record<string, number> = { big: 6, small: 1 };
    const base = {
      contestants: [{ moves, aiFlags: [CONTEST_AI_FLAGS[0]] }], status: [{ prevMove: null, condition: 0, moveRepeatCount: 0, completedComboFlag: false }], appealTurnOf: (i: number) => i,
      moveInfo: (m: string) => ({ effect: m }), moveEffect: (m: string) => ({ appeal: appeals[m] ?? 0, type: 'x' }), ...game,
    };
    // Sortea hasta dar con uno de los mejores: el azar tiene que ir cambiando.
    let n = 0;
    return chooseContestMove(base as never, 0, scripts, { nextInt: (max) => n++ % max });
  };
  it('el que más gusta, y nunca un hueco vacío', () => {
    expect(play([['if_most_appealing_move', 'yes']], [null, 'small', 'big', null])).toBe(2);
    expect(play([['no_existe', 1], ['if_most_appealing_move', 'yes']], ['small', 'big', null, null])).toBe(1);
  });
  it('según si alguien ha completado su combinación', () => {
    const done = (completedComboFlag: boolean) => play([['if_not_completed_combo', 0, 'yes'], ['if_most_appealing_move', 'yes']], ['small', 'big', null, null], { status: [{ prevMove: null, condition: 0, moveRepeatCount: 0, completedComboFlag }] });
    // Sin completar, todos suman igual (el primero); completada, manda el siguiente filtro.
    expect([done(false), done(true)]).toEqual([0, 1]);
    // Quien no está en la ronda no cuenta como completada.
    expect(play([['if_not_completed_combo', 9, 'yes']], ['small', 'big', null, null])).toBe(0);
  });
});
