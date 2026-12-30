import { describe, expect, it, vi } from 'vitest';
import { ARCADE_EVENT, DefaultPokemonFactory, ItemId, SeededRandom, type ChallengeData, type ChallengeRun, type PokemonData } from '../src';
import { ChallengeFlow } from '../src/application/challenge/ChallengeFlow';
import { ChallengeService } from '../src/application/challenge/ChallengeService';
import type { IDataRepositoryPort } from '../src/application/ports/driven/IDataRepositoryPort';
import type { IScriptPresenterPort } from '../src/application/ports/driven/IScriptPresenterPort';
import { GameSession } from '../src/application/session/GameSession';
import { CHALLENGE_DATA } from './challengeKit';
import { makePlayer, makePokemon, MOVES, move, SPECIES, species } from './helpers';

const held = (id: string, level: number, item: string | null = null, patch: Partial<PokemonData> = {}): PokemonData => makePokemon(id, level, ['tackle'], { heldItemId: item && ItemId(item), ...patch });
/** Un equipo con el que se puede entrar en todas: cuatro distintos con objetos distintos y dos Snorlax. */
const TEAM: readonly PokemonData[] = [held('snorlax', 60, 'leftovers'), held('pikachu', 50, 'light_ball'), held('squirtle', 40, 'mystic_water'), held('geodude', 35), held('snorlax', 45, 'quick_claw')];
/** Las instalaciones y las reglas, por su número en los guiones. */
const [TOWER, FACTORY, HALL, CASTLE, ARCADE] = [0, 1, 2, 3, 4] as const;

/** Un reto listo para jugar. `screens`: lo que contesta cada pantalla. */
const start = (party: readonly PokemonData[] = TEAM, screens: Partial<Record<keyof IScriptPresenterPort, unknown>> = {}, data: ChallengeData | null = CHALLENGE_DATA) => {
  const session = new GameSession();
  session.player = makePlayer({ x: 1, y: 1 }, 'down', party, { name: 'GOLD' });
  const repository = {
    ...(data ? { getChallenges: async () => data } : {}), getAllSpecies: async () => SPECIES, getSpecies: async (id: string) => species(id), getAllMoves: async () => MOVES, getMove: async (id: string) => move(id), getItem: async (id: string) => ({ name: id.toUpperCase() }),
  } as unknown as IDataRepositoryPort;
  const service = new ChallengeService(session, repository, new SeededRandom(5), new DefaultPokemonFactory());
  const said: string[] = [];
  const presenter = { showMessage: async (pages: readonly string[]) => void said.push(pages.join('|')), closeMessage: async () => undefined, chooseHalfParty: async () => null, choose: async () => -1, chooseFromList: async () => -1, ...screens } as unknown as IScriptPresenterPort;
  const host = { numberOf: (kind: string, id: string) => (id ? kind.length * 100 + id.length : 0), save: vi.fn(async () => undefined), partyChanged: vi.fn(), uncover: vi.fn(async () => undefined) };
  const flow = new ChallengeFlow(service, repository, presenter, host);
  /** Hace una función y dice el número que deja. */
  const value = async (name: string, ...args: number[]): Promise<number | undefined> => (await service.call(name, args))?.value;
  const run = (): ChallengeRun => service.run!;
  const now = (): readonly PokemonData[] => session.requirePlayer().data.party;
  return { session, service, flow, host, said, value, run, now, call: (name: string, ...args: number[]) => service.call(name, args), show: (name: string, ...args: number[]) => flow.run(name, args, false) };
};

describe('empezar, seguir y dejar un reto', () => {
  it('sin datos, o con una función que no existe, no hay nada que hacer', async () => {
    expect(await start(TEAM, {}, null).call('open', 0)).toBeNull();
    expect(await start().call('nada')).toBeNull();
    await expect(start().call('battle')).rejects.toThrow('No hay ningún reto en marcha');
    // Si el fichero de los datos no está, tampoco.
    const broken = start(TEAM, {}, CHALLENGE_DATA);
    (broken.service as unknown as { repository: { getChallenges: () => Promise<never> } }).repository.getChallenges = () => Promise.reject(new Error('no'));
    expect(await broken.service.load()).toBeNull();
  });

  it('el Castillo: el equipo va al 50, curado y sin objetos, y al salir vuelve el de siempre', async () => {
    const t = start([held('snorlax', 60, 'leftovers', { currentHp: 5 }), ...TEAM.slice(1)]);
    await t.call('open', CASTLE, 0, 0, 0, 1, 2);
    expect(t.now().map((m) => [m.level, m.heldItemId, m.currentHp === m.stats.hp])).toEqual([[50, null, true], [50, null, true], [40, null, true]]);
    expect(t.run()).toMatchObject({ facility: 'castle', battle: 0, streak: 0, round: 0 });
    expect(t.run().trainers).toHaveLength(7);
    expect(t.run().rivals).toHaveLength(3);
    // Diez puntos por entrar.
    expect(await t.value('castle_points')).toBe(10);
    await t.call('leave');
    expect(t.now()[0]).toMatchObject({ level: 60, heldItemId: 'leftovers', currentHp: 5 });
    await t.call('leave');
    expect(t.now()).toHaveLength(5);
  });

  it('la Torre se empieza en el mostrador y el equipo se pone al entrar', async () => {
    const t = start();
    await t.call('open', TOWER, 0, 0);
    expect(t.now()).toHaveLength(5);
    t.service.chose([0, 1, 2]);
    expect(await t.value('picked')).toBe(1);
    expect([await t.value('chosen', 1), await t.value('chosen', 5)]).toEqual([1, 255]);
    await t.call('prepare');
    await t.call('enter');
    // Aquí sí llevan sus objetos.
    expect(t.now().map((m) => m.heldItemId)).toEqual(['leftovers', 'light_ball', 'mystic_water']);
    // Con las reglas de dobles, cuatro por rival.
    await t.call('forfeit');
    await t.call('open', TOWER, 1, 0);
    await t.call('prepare');
    expect(t.run().rivals).toHaveLength(4);
  });

  it('descansar guarda el equipo del reto, y seguir lo recupera', async () => {
    const t = start();
    await t.call('open', ARCADE, 0, 0, 0, 1, 2);
    t.service.setParty(t.now().map((m) => ({ ...m, currentHp: 7 })));
    await t.call('rest');
    await t.call('leave');
    expect([await t.value('saved'), t.now().length]).toEqual([1, 5]);
    await t.call('open', ARCADE, 0, 1);
    expect([await t.value('saved'), t.now().length, t.now()[0]!.currentHp]).toEqual([0, 3, 7]);
    expect(t.run().party).toBeUndefined();
    // El de la Torre se sigue desde el mostrador.
    await t.call('rest');
    await t.call('resume');
    expect(await t.value('saved')).toBe(0);
    await t.call('forget');
    await t.call('resume');
    expect(t.service.run).toBeNull();
  });

  it('dejarlo sin descansar pierde la racha', async () => {
    const t = start();
    expect(await t.value('forfeit')).toBe(0);
    await t.call('open', CASTLE, 1, 0, 0, 1, 2);
    await t.call('next');
    await t.call('complete');
    expect(t.service.kept()).toMatchObject({ alive: true, streak: 1, record: 1 });
    expect(await t.value('forfeit')).toBe(1);
    expect(t.service.kept('castle:1')).toMatchObject({ alive: false, record: 1 });
    await t.call('break', FACTORY, 0, 1);
    expect(t.service.kept('factory:0:1').alive).toBe(false);
  });

  it('con la racha viva se sigue contando desde donde se dejó, y con ella los puntos', async () => {
    const t = start();
    await t.call('open', CASTLE, 0, 0, 0, 1, 2);
    for (let i = 0; i < 7; i++) await t.call('next');
    await t.call('complete');
    await t.call('leave');
    await t.call('open', CASTLE, 0, 0, 0, 1, 2, 255);
    expect(t.run()).toMatchObject({ streak: 7, round: 1, battle: 0, slots: [0, 1, 2] });
    expect(await t.value('castle_points')).toBe(20);
    expect(await t.value('continuing')).toBe(1);
    await t.call('lose');
    await t.call('leave');
    await t.call('open', CASTLE, 0, 0, 0, 1, 2);
    expect([t.run().streak, await t.value('castle_points'), await t.value('continuing')]).toEqual([0, 10, 0]);
  });
});

describe('cómo va el reto', () => {
  it('combate, ronda, racha y jefe', async () => {
    const t = start();
    expect([await t.value('mode'), await t.value('level'), await t.value('allied')]).toEqual([0, 0, 0]);
    await t.call('open', CASTLE, 0, 0, 0, 1, 2);
    expect([await t.value('battle'), await t.value('battle_number'), await t.value('round'), await t.value('round_won'), await t.value('brain')]).toEqual([0, 1, 0, 0, 0]);
    t.service.update({ streak: 20, battle: 6 });
    expect([await t.value('brain'), await t.value('next'), await t.value('round_won'), await t.value('streak')]).toEqual([1, 7, 1, 21]);
    // El jefe se paga aparte.
    expect(await t.value('points')).toBe(20);
    expect([await t.value('warned'), await t.value('warned')]).toEqual([0, 1]);
    expect(await t.value('beaten')).toBe(0);
    await t.call('defeat_brain');
    expect([await t.value('beaten'), await t.value('ribbon')]).toEqual([1, 1]);
    t.session.lastBattleOutcome = 'win';
    expect(await t.value('result')).toBe(1);
    t.session.lastBattleOutcome = 'lose' as never;
    expect(await t.value('result')).toBe(0);
    expect(await t.call('save')).toEqual({ save: true });
    expect(await t.call('reset')).toEqual({ reset: true });
    await t.call('complete');
    expect(await t.value('record', CASTLE, 0, 0)).toBe(21);
    // La racha que sigue viva se puede consultar; la perdida o la que no se ha jugado, no.
    t.service.keep({ alive: true, streak: 7 }, 'castle:0');
    t.service.keep({ alive: false, streak: 7 }, 'hall:0');
    expect([await t.value('kept_streak', CASTLE, 0, 0), await t.value('kept_streak', 2, 0, 0), await t.value('kept_streak', 99, 0, 0)]).toEqual([7, 0, 0]);
  });

  it('los Puntos de Batalla', async () => {
    const t = start();
    expect(await t.value('battle_points')).toBe(0);
    await t.call('give_points', 12_000);
    expect(await t.value('battle_points')).toBe(9999);
    await t.call('take_points', 9990);
    expect([await t.value('has_points', 9), await t.value('has_points', 10)]).toEqual([1, 0]);
    await t.call('open', CASTLE, 0, 0, 0, 1, 2);
    t.service.update({ round: 1 });
    expect([await t.value('award'), await t.value('battle_points')]).toEqual([3, 12]);
  });

  it('quién viene y lo que dice', async () => {
    const t = start();
    await t.call('open', CASTLE, 0, 0, 0, 1, 2);
    t.service.update({ trainers: [5, 6] });
    expect(await t.value('rival_object')).toBe(1005);
    expect(await t.call('rival_name', 2)).toEqual({ strVars: { 2: 'N5' } });
    expect(await t.call('rival_line', 1)).toEqual({ line: 'Win 5' });
    expect(await t.call('rival_line', 9)).toEqual({ line: '' });
    expect(await t.call('type_name', 1, 2)).toEqual({ strVars: { 1: 'WATER' } });
    expect(await t.call('type_name', 1, 99)).toEqual({ strVars: { 1: '' } });
  });

  it('el combate: el rival, lo que gana y lo que suena; con el jefe, su música', async () => {
    const t = start();
    await t.call('open', CASTLE, 0, 0, 0, 1, 2);
    t.service.update({ trainers: [5, 6], rivals: [{ set: 1, iv: 9, level: 50, item: 'potion', status: 'burn', hp: 80 }, { set: 0, iv: 0, level: 50, item: null }] });
    const { battle } = (await t.call('fight'))!;
    expect(battle).toMatchObject({ double: false, second: null, partner: null, trainer: { id: 'CHALLENGE_5', name: 'N5', defeatText: '', battleMusic: 'seq_x', aiFlags: [] } });
    expect(battle!.trainer.party).toEqual([{ speciesId: 'bulbasaur', level: 50, nature: 'hardy', evs: { hp: 255 }, moves: ['tackle', 'rest'], ivs: { hp: 9, attack: 9, defense: 9, spAttack: 9, spDefense: 9, speed: 9 }, heldItemId: 'potion', hpPercent: 80, status: { kind: 'burn' } }]);
    // Se apuntan los PP con los que se entra.
    expect(t.run().startPp).toBeGreaterThan(0);
    t.service.update({ streak: 20, weather: 'rain' });
    const { battle: brain } = (await t.call('fight'))!;
    expect(brain).toMatchObject({ weather: 'rain', trainer: { battleMusic: 'seq_y', aiFlags: ['check_bad_move', 'try_to_faint', 'check_viability'] } });
  });

  it('con un aliado: dos rivales con dos cada uno, y él con los suyos', async () => {
    const t = start();
    await t.call('open', TOWER, 2, 0);
    t.service.chose([0, 1]);
    await t.call('make_allies');
    await t.call('ally', 1);
    await t.call('prepare');
    await t.call('enter');
    const { allies, rivals, trainers } = t.run();
    expect([allies!.length, allies![1]!.length, rivals.length, trainers.length]).toEqual([5, 2, 4, 14]);
    // Ninguno lleva lo del jugador.
    expect(allies!.flat().map((r) => CHALLENGE_DATA.sets[r.set]!.species)).not.toContain('snorlax');
    const { battle } = (await t.call('fight'))!;
    expect(battle).toMatchObject({ double: true, second: { id: `CHALLENGE_${trainers[1]}` }, partner: { id: 'CHALLENGE_301', backSprite: 'b.png' } });
    expect([battle!.trainer.party.length, battle!.second!.party.length, battle!.partner!.party.length]).toEqual([2, 2, 2]);
    expect([await t.value('allied'), await t.value('ally_object')]).toEqual([1, 1301]);
    const [first] = allies![1]!;
    expect(await t.call('ally_mon', 1, 0, 0)).toEqual({ name: { kind: 'species', id: CHALLENGE_DATA.sets[first!.set]!.species } });
    expect(await t.call('ally_mon', 1, 0, 1)).toEqual({ name: { kind: 'move', id: 'tackle' } });
    expect(await t.call('ally_mon', 9, 0, 0)).toEqual({ name: { kind: 'species', id: '' } });
    expect(await t.call('ally_mon', 9, 0, 1)).toEqual({ name: { kind: 'move', id: '' } });
    expect(await t.value('pair_ribbon')).toBe(0);
    t.service.update({ streak: 50 });
    expect(await t.value('pair_ribbon')).toBe(1);
    // Sin equipo o sin dibujo de aliado también se puede luchar.
    t.service.update({ ally: 4, allies: [] });
    expect((await t.call('fight'))!.battle!.partner).toMatchObject({ party: [], backSprite: '' });
  });
});

describe('quién puede entrar', () => {
  it('sin huevos ni especies prohibidas, sin repetir especie ni objeto', async () => {
    const t = start();
    expect([await t.value('can_enter', 3), await t.value('can_enter', 4), await t.value('can_enter', 5)]).toEqual([1, 1, 0]);
    // Dos con el mismo objeto no pueden ir juntos.
    const same = start([held('snorlax', 50, 'leftovers'), held('pikachu', 50, 'leftovers'), held('squirtle', 50)]);
    expect([await same.value('can_enter', 2), await same.value('can_enter')]).toEqual([1, 0]);
    expect(await start([held('pikachu', 5, null, { isEgg: true })]).value('can_enter', 1)).toBe(0);
    expect((await t.call('choose', 2))!.choose).toEqual({ count: 2, eligible: [0, 1, 2, 3, 4], distinct: true });
    await t.call('open', TOWER, 1, 0);
    expect((await t.call('choose'))!.choose!.count).toBe(4);
    t.service.chose(null);
    expect(await t.value('picked')).toBe(0);
  });

  it('si los elegidos repiten especie u objeto', async () => {
    const t = start([held('snorlax', 50, 'leftovers'), held('pikachu', 50, 'leftovers'), held('squirtle', 50), held('snorlax', 50)]);
    expect(await t.value('repeated')).toBe(0);
    await t.call('open', TOWER, 0, 0);
    const answers: (number | undefined)[] = [];
    for (const slots of [[0, 2, 3], [0, 1, 2], [1, 2, 3]]) {
      t.service.chose(slots);
      answers.push(await t.value('repeated'));
    }
    expect(answers).toEqual([1, 2, 0]);
  });

  it('la Mansión pide nivel 30 y, por parejas, dos iguales', async () => {
    const t = start();
    expect([await t.value('can_hall'), await t.value('can_hall', 2)]).toEqual([1, 1]);
    expect((await t.call('choose_hall', 1))!.choose).toEqual({ count: 2, eligible: [0, 4], distinct: false });
    expect((await t.call('choose_hall', 0))!.choose!.eligible).toHaveLength(5);
    expect([t.service.sameKind([0, 4]), t.service.sameKind([0, 1])]).toEqual([true, false]);
    expect(await start([held('pikachu', 29)]).value('can_hall', 1)).toBe(0);
  });

  it('el juez mira los genes', async () => {
    const ivs = { hp: 10, attack: 31, defense: 5, spAttack: 0, spDefense: 1, speed: 2 };
    const t = start([held('snorlax', 50, null, { ivs })]);
    expect([await t.value('judge', 0, 0), await t.value('judge', 0, 1), await t.value('judge', 0, 2), await t.value('judge', 3, 0)]).toEqual([49, 123, 31, 0]);
  });

  it('los trofeos de la Torre, de uno en uno', async () => {
    const t = start();
    expect(await t.value('next_trophy')).toBe(0);
    t.service.keep({ record: 60 }, 'tower:0');
    expect([await t.value('next_trophy'), await t.value('trophy'), await t.value('trophy'), await t.value('trophy')]).toEqual([1, 1, 2, 0]);
    t.service.keep({ record: 100 }, 'tower:0');
    expect([await t.value('trophy'), await t.value('trophy')]).toEqual([3, 4]);
  });
});

describe('la Fábrica', () => {
  it('se eligen tres de seis, y tras ganar se cambia uno por uno del rival', async () => {
    const factorySelect = vi.fn(async (_mons: readonly PokemonData[]) => [5, 0, 2]);
    const factorySwap = vi.fn(async () => ({ player: 1, enemy: 2 }));
    const t = start(TEAM, { factorySelect, factorySwap });
    await t.call('open', FACTORY, 0, 0, 0);
    expect([t.now(), await t.value('level')]).toEqual([[], 0]);
    const offered = t.run().rentals!;
    expect((await t.show('rent'))!.value).toBe(1);
    expect(factorySelect.mock.calls[0]![0]).toHaveLength(6);
    expect(t.run().rentals).toEqual([offered[5], offered[0], offered[2]]);
    expect(t.now().map((m) => [String(m.speciesId), m.heldItemId ?? null])).toEqual([5, 0, 2].map((i) => [CHALLENGE_DATA.sets[offered[i]!.set]!.species, offered[i]!.item]));
    expect(t.host.uncover).toHaveBeenCalled();
    // Las pistas de quien viene.
    const [first] = t.run().rivals;
    expect(await t.call('hint_species', 0)).toEqual({ name: { kind: 'species', id: CHALLENGE_DATA.sets[first!.set]!.species } });
    expect((await t.show('hint_species', 0))!.value).toBe(700 + CHALLENGE_DATA.sets[first!.set]!.species.length);
    expect(await t.call('hint_species', 9)).toEqual({ name: { kind: 'species', id: '' } });
    expect((await t.call('hint_move'))!.name!.kind).toBe('move');
    t.service.update({ rivals: [{ set: 2, iv: 0, level: 50, item: null }, { set: 13, iv: 0, level: 50, item: null }] });
    expect(await t.value('hint_type')).toBe(1);
    t.service.update({ rivals: [{ set: 2, iv: 0, level: 50, item: null }, { set: 3, iv: 0, level: 50, item: null }] });
    expect(await t.value('hint_type')).toBe(255);
    // Después del combate, los de alquiler salen nuevos.
    t.service.setParty(t.now().map((m) => ({ ...m, currentHp: 1, heldItemId: null })));
    await t.service.afterBattle();
    expect(t.now().every((m) => m.currentHp === m.stats.hp)).toBe(true);
    const beaten = t.run().rivals;
    await t.call('next');
    t.service.update({ rivals: [...beaten, { set: 8, iv: 0, level: 50, item: 'quick_claw' }] });
    await t.call('call_rivals');
    expect((await t.show('trade'))!.value).toBe(1);
    expect(t.run().rentals![1]).toMatchObject({ set: 8 });
    expect(t.now()[1]).toMatchObject({ speciesId: 'snorlax', heldItemId: 'quick_claw' });
    expect(t.service.kept().swaps).toBe(1);
    await t.service.swapped(0, 9);
    expect(t.service.kept().swaps).toBe(1);
  });

  it('sin las pantallas, los tres primeros y sin cambios', async () => {
    const t = start();
    await t.call('open', FACTORY, 0, 0, 1);
    const offered = t.run().rentals!;
    await t.show('rent');
    expect(t.run().rentals).toEqual(offered.slice(0, 3));
    expect((await t.show('trade'))!.value).toBe(0);
    t.service.update({ rivals: [] });
    expect(await t.call('hint_move')).toEqual({ name: { kind: 'move', id: '' } });
  });
});

describe('la Mansión', () => {
  it('se elige el tipo, el rival es de él y la casilla sube al ganar', async () => {
    const chooseHallCell = vi.fn(async (_board: { cells: readonly { type: string | null; name: string; rank: number }[] }) => 1);
    const t = start(TEAM, { chooseHallCell });
    await t.call('open', HALL, 0, 0, 0);
    // No se toca el nivel, ni sus objetos, y todavía no hay rival.
    expect([t.now()[0]!.level, t.now()[0]!.heldItemId, t.run().rivals]).toEqual([60, 'leftovers', []]);
    await t.call('prepare');
    expect((await t.show('hall_board'))!.value).toBe(1);
    const [board] = chooseHallCell.mock.calls[0]!;
    expect(board).toMatchObject({ initial: 0, boss: false });
    expect([board.cells.length, board.cells[1], board.cells[17]]).toEqual([18, { type: 'fire', name: 'FIRE', rank: 0 }, { type: null, name: '???', rank: 0 }]);
    expect(['charmander', 'torchic', 'slugma']).toContain(CHALLENGE_DATA.hallSets[t.run().rivals[0]!.set]!.species);
    expect((await t.call('fight'))!.battle!.trainer.party).toHaveLength(1);
    await t.call('hall_raise');
    expect([await t.value('cell_rank'), await t.value('hall_maxed')]).toEqual([1, 0]);
    await t.call('next');
    await t.call('complete');
    expect(await t.call('own_species', 0)).toEqual({ name: { kind: 'species', id: 'snorlax' } });
    expect(await t.call('own_species', 4)).toEqual({ name: { kind: 'species', id: '' } });
    // Lo que se mira en el vestíbulo.
    expect([await t.value('hall_alive', 0), await t.value('hall_alive', 1), await t.value('used_species'), await t.value('total_streak')]).toEqual([1, 0, 1, 1]);
    expect(await t.call('hall_species', 0)).toEqual({ name: { kind: 'species', id: 'snorlax' } });
    expect(await t.call('hall_species', 1)).toEqual({ name: { kind: 'species', id: '' } });
  });

  it('por parejas el rival lleva dos iguales; sin pantalla, la primera casilla; y la jefa se mete en medio', async () => {
    const t = start();
    await t.call('open', HALL, 1, 0, 0, 4);
    await t.call('call_rivals');
    expect(t.run().rivals[0]).toEqual(t.run().rivals[1]);
    expect((await t.show('hall_board'))!.value).toBe(0);
    expect(t.service.bossNext).toBe(false);
    t.service.update({ mode: 0, streak: 49 });
    expect(t.service.bossNext).toBe(true);
    expect(start().service.bossNext).toBe(false);
  });

  it('los premios por la suma de los récords', async () => {
    const t = start();
    const prize = async (given: number): Promise<[number | undefined, unknown, number | undefined]> => {
      const out = (await t.call('hall_prize', given, 0, 1, 2, 3))!;
      return [out.value, out.strVars, await t.value('battle_points')];
    };
    expect(await prize(0)).toEqual([0, { 0: '0', 1: '10', 2: '10', 3: '0' }, 0]);
    t.service.keep({ best: { snorlax: 8, pikachu: 4 } }, 'hall:0');
    expect(await prize(0)).toEqual([1, { 0: '12', 1: '10', 2: '30', 3: '1' }, 1]);
    expect(await t.value('hall_prizes')).toBe(1);
    expect((await prize(1))[0]).toBe(2);
    t.service.keep({ best: { snorlax: 50 } }, 'hall:0');
    expect(await prize(1)).toEqual([1, { 0: '50', 1: '30', 2: '30', 3: '3' }, 4]);
    expect((await prize(2))[0]).toBe(3);
  });
});

describe('el Castillo', () => {
  it('los puntos del combate, los caídos con un PS, y las compras', async () => {
    const t = start();
    await t.call('open', CASTLE, 0, 0, 0, 1, 2);
    await t.call('fight');
    t.service.setParty(t.now().map((m, i) => (i === 0 ? { ...m, currentHp: 0 } : m)));
    // Dos en pie y enteros, y sin gastar PP.
    expect(await t.value('earn')).toBe(7 + 7 + 8);
    expect([t.now()[0]!.currentHp, await t.value('lost_someone'), await t.value('castle_points')]).toEqual([1, 1, 32]);
    await t.call('spend', 30);
    expect(await t.value('castle_points')).toBe(2);
    expect(t.service.passPrice).toBe(50);
  });

  /** Un puesto del Castillo: en la lista se va eligiendo por su rótulo; `who`, a quién. */
  const shop = async (counter: string, picks: string[], points: number, who: number[] = [], ranks = [1, 1, 1], change: (party: readonly PokemonData[]) => readonly PokemonData[] = (p) => p) => {
    const lists: string[][] = [];
    const t = start(TEAM, {
      chooseFromList: async ({ rows }: { rows: readonly { label: string }[] }) => {
        lists.push(rows.map((r) => r.label));
        const wanted = picks.shift();
        return wanted === undefined ? -1 : rows.findIndex((r) => r.label === wanted);
      },
      choose: async () => who.shift() ?? -1,
    });
    await t.call('open', CASTLE, 0, 0, 0, 1, 2);
    t.service.keep({ points, ranks });
    t.service.setParty(change(t.now()));
    const left = (await t.show(counter))!.value;
    return { t, lists, left };
  };

  it('curar: solo a quien le haga falta y con puntos', async () => {
    const hurt = (party: readonly PokemonData[]): PokemonData[] => party.map((m, i) => (i === 0 ? { ...m, currentHp: 1, moves: m.moves.map((s) => ({ ...s, pp: 0 })) } : m));
    const { t, lists, left } = await shop('heal_counter', ['Restore HP', 'Restore HP', 'Restore HP', 'Raise HEALING rank'], 30, [0, 1, -1], [1, 1, 1], hurt);
    expect(lists[0]).toEqual(['Restore HP', 'Raise HEALING rank', 'Rent a BERRY', 'Rent an item', 'Raise RENTAL rank']);
    expect([left, t.now()[0]!.currentHp === t.now()[0]!.stats.hp, t.said]).toEqual([20, true, ["It won't have any effect.", "You don't have enough CP."]]);
    const { t: full } = await shop('heal_counter', ['Restore PP', 'Restore all'], 100, [0, 1], [3, 1, 1], (p) => hurt(p).map((m) => ({ ...m, currentHp: 1 })));
    expect(full.now()[0]!.moves.every((s) => s.pp > 0)).toBe(true);
    expect([full.now()[0]!.currentHp, full.now()[1]!.currentHp]).toEqual([1, full.now()[1]!.stats.hp]);
  });

  it('subir de rango abre lo demás', async () => {
    const { t, lists } = await shop('heal_counter', ['Raise HEALING rank', 'Raise HEALING rank'], 250);
    expect(lists[1]).toContain('Restore PP');
    expect(lists[2]).toEqual(['Restore HP', 'Restore PP', 'Restore all', 'Rent a BERRY', 'Rent an item', 'Raise RENTAL rank']);
    expect([t.service.kept().ranks, t.service.kept().points]).toEqual([[3, 1, 1], 50]);
  });

  it('alquilar un objeto', async () => {
    const { t, lists, left } = await shop('heal_counter', ['Rent an item', 'POTION', 'Rent a BERRY', 'ORAN_BERRY', 'Rent an item', 'nada', 'Rent an item', 'LEFTOVERS'], 20, [1, -1], [1, 2, 1]);
    expect(lists[1]).toEqual(['POTION', 'LEFTOVERS']);
    // La baya se deja sin dar, y los Restos cuestan demasiado.
    expect([left, t.now().map((m) => m.heldItemId), t.said]).toEqual([15, [null, 'potion', null], ["You don't have enough CP."]]);
  });

  it('averiguar del rival y cambiarle el nivel', async () => {
    const { t, left } = await shop('scout_counter', ['Identify it', 'Check its stats', 'Check its moves', 'Raise its level', 'Raise its level', 'Lower its level', 'Lower its level', 'Lower its level', 'Identify it'], 30, [0, 0, 0, 0, 0, 0, 0, 0, -1], [1, 1, 3]);
    const { rivals } = t.run();
    expect(t.said[0]).toBe(species(CHALLENGE_DATA.sets[rivals[0]!.set]!.species).name);
    expect(t.said[1]).toMatch(/^HP \d+ {2}ATTACK \d+\nDEFENSE \d+/);
    expect(t.said[2]).toBe(`${move('tackle').name}\n${move('rest').name}`);
    expect(t.said.slice(3)).toEqual(["It won't have any effect.", "It won't have any effect."]);
    // De 55 a 50 y a 45: ahí se queda.
    expect([rivals[0]!.level, left]).toEqual([45, 30 - 1 - 2 - 5 - 1 - 1 - 1]);
  });
});

describe('el salón recreativo', () => {
  it('lo que se para en el tablero es lo que pasa', async () => {
    const spin = vi.fn(async (_board: { panels: readonly number[]; delay: number; random: boolean }) => 3);
    const t = start(TEAM, { spinArcadeBoard: spin });
    await t.call('open', ARCADE, 0, 0, 0, 1, 2);
    // Los rivales llegan sin nada en las manos.
    expect(t.run().rivals.every((r) => r.item === null)).toBe(true);
    const event = (await t.show('arcade_board'))!.value!;
    const [board] = spin.mock.calls[0]!;
    expect([board.panels[3], board.panels.length, board.delay, board.random]).toEqual([event, 16, 6, false]);
    expect(await t.value('event')).toBe(event);
    const none = start();
    await none.call('open', ARCADE, 0, 0, 0, 1, 2);
    expect(await none.value('event')).toBe(ARCADE_EVENT.nothing);
    expect(typeof (await none.show('arcade_board'))!.value).toBe('number');
  });

  it('a quién le cae, lo que reparte y lo que puntúa', async () => {
    const t = start();
    await t.call('open', ARCADE, 0, 0, 0, 1, 2);
    t.service.update({ trainers: [5] });
    await t.service.drawn(ARCADE_EVENT.berry);
    expect(await t.call('event_name', 1)).toEqual({ strVars: { 1: 'N5' } });
    expect(await t.call('event_gift')).toEqual({ name: { kind: 'item', id: 'oran_berry' } });
    expect((await t.show('event_gift'))!.value).toBe(410);
    await t.service.drawn(9 + ARCADE_EVENT.level);
    expect(await t.call('event_name', 1)).toEqual({ strVars: { 1: 'GOLD' } });
    expect(t.now().map((m) => m.level)).toEqual([53, 53, 43]);
    expect([await t.value('event_missed'), await t.value('event_points')]).toEqual([0, 3]);
    await t.service.drawn(ARCADE_EVENT.points);
    expect(await t.value('event_points')).toBe(1);
    // Congelar es a uno solo; y a un rival de acero o de veneno, el veneno no le hace nada.
    await t.service.drawn(9 + ARCADE_EVENT.freeze);
    expect(t.now().filter((m) => m.status.kind === 'freeze')).toHaveLength(1);
    t.service.update({ rivals: [{ set: 6, iv: 0, level: 50, item: null }] });
    await t.service.drawn(ARCADE_EVENT.poison);
    expect(await t.value('event_missed')).toBe(1);
  });

  it('el cursor va más deprisa, más despacio o a su aire', async () => {
    const t = start();
    await t.call('open', ARCADE, 0, 0, 0, 1, 2);
    for (const event of [ARCADE_EVENT.faster, ARCADE_EVENT.faster]) await t.service.drawn(event);
    expect(t.run().speed).toBe(4);
    for (let i = 0; i < 6; i++) await t.service.drawn(ARCADE_EVENT.slower);
    expect([t.run().speed, t.run().random]).toEqual([0, false]);
    await t.service.drawn(ARCADE_EVENT.random);
    expect(t.run().random).toBe(true);
  });

  it('con el cambio de equipos, cada uno lucha con el del otro y después recupera el suyo', async () => {
    const t = start([held('snorlax', 60, 'leftovers', { nickname: 'Bola' }), ...TEAM.slice(1)]);
    await t.call('open', ARCADE, 0, 0, 0, 1, 2);
    await t.service.drawn(9 + ARCADE_EVENT.item);
    await t.service.drawn(ARCADE_EVENT.swap);
    const theirs = t.run().rivals.map((r) => CHALLENGE_DATA.sets[r.set]!.species);
    const { battle } = (await t.call('fight'))!;
    expect(battle!.trainer.party.map((m) => [m.speciesId, m.nickname, m.heldItemId])).toEqual([['snorlax', 'Bola', 'potion'], ['pikachu', undefined, 'potion'], ['squirtle', undefined, 'potion']]);
    expect(t.now().map((m) => m.speciesId)).toEqual(theirs);
    t.service.setParty(t.now().map((m) => ({ ...m, currentHp: 0 })));
    await t.service.afterBattle();
    expect(t.now().map((m) => [m.speciesId, m.level, m.heldItemId, m.currentHp > 0])).toEqual([['snorlax', 50, null, true], ['pikachu', 50, null, true], ['squirtle', 40, null, true]]);
    // Tres caídos: seis puntos menos en el siguiente tablero.
    expect(t.run().condition).toBe(8 + 10);
    await t.call('forfeit');
    await t.service.afterBattle();
    expect(t.now()).toHaveLength(5);
  });
});

describe('la presentación de los jefes', () => {
  it('la lleva el jefe de una instalación con sus dibujos, y nadie más', async () => {
    /** Con qué se presenta el rival del combate de esa racha. */
    const shown = async (streak: number, brainShowcases?: ChallengeData['brainShowcases']): Promise<string | undefined> => {
      const t = start(TEAM, {}, { ...CHALLENGE_DATA, ...(brainShowcases ? { brainShowcases } : {}) });
      await t.call('open', TOWER, 0, 0, 0, 1, 2);
      t.service.update({ streak });
      await t.call('call_rivals');
      return (await t.call('fight'))!.battle!.trainer.showcase;
    };
    expect(await Promise.all([shown(20, { tower: 'palmer' }), shown(20, { hall: 'argenta' }), shown(20), shown(3, { tower: 'palmer' })])).toEqual(['palmer', undefined, undefined, undefined]);
  });
});

describe('la pantalla de récords', () => {
  /** Los textos de cada pantalla que se enseña. */
  const boards = () => {
    const seen: string[][] = [];
    const showTextWindow = async (_: unknown, lines: readonly { text: string }[]) => void seen.push(lines.map(({ text }) => text));
    return { seen, screens: { showTextWindow, closeTextWindow: vi.fn(async () => undefined), waitForButton: vi.fn(async () => undefined) } };
  };

  it('la del Castillo dice los puntos que se llevaban al hacer el récord', async () => {
    const { seen, screens } = boards();
    const t = start(TEAM, screens);
    await t.call('open', CASTLE, 0, 0, 0, 1, 2);
    t.service.update({ streak: 7 });
    await t.call('complete');
    // Gastar puntos después no cambia los del récord.
    t.service.keep({ points: 3 });
    await t.show('records', CASTLE, 0);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toEqual(expect.arrayContaining(['Castle Points', 'CURRENT', 'Win streak: 7', '3 CP', '10 CP']));
    expect([screens.waitForButton, screens.closeTextWindow].map((f) => f.mock.calls.length)).toEqual([1, 1]);
    // En silencio no se enseña nada.
    await t.flow.run('records', [CASTLE, 0], true);
    expect(seen).toHaveLength(1);
  });

  it('la de la Fábrica, con sus dos niveles y los cambios', async () => {
    const { seen, screens } = boards();
    const t = start(TEAM, screens);
    await t.show('records', FACTORY, 1);
    expect(seen[0]).toEqual(expect.arrayContaining(['Level 50', 'Open Level', 'Double Record', 'PREV']));
    // Una instalación que no existe es la primera.
    await t.show('records', 9, 0);
    expect(seen[1]![0]).toBe('BATTLE TOWER');
  });

  it('en la Mansión se elige de qué Pokémon, hasta que se sale', async () => {
    const { seen, screens } = boards();
    const answers = [1, 0, -1];
    const chooseFromList = vi.fn(async () => answers.shift() ?? -1);
    const t = start(TEAM, { ...screens, chooseFromList });
    // Sin ningún récord no hay nada que elegir.
    await t.show('records', HALL, 0);
    expect([seen.length, chooseFromList.mock.calls.length]).toEqual([1, 0]);
    t.service.keep({ alive: true, streak: 4, record: 9, species: 'snorlax', best: { snorlax: 9, pikachu: 2 } }, 'hall:0');
    await t.show('records', HALL, 0);
    expect(chooseFromList).toHaveBeenCalledTimes(3);
    expect(seen).toHaveLength(3);
    // Por orden de nombre: el segundo es el de ahora, y el otro no tiene racha.
    expect(seen[1]).toEqual(expect.arrayContaining(['CURRENT', 'Win streak: 4', 'Win streak: 9']));
    expect(seen[2]).toEqual(expect.arrayContaining(['PREV', 'Win streak: 0', 'Win streak: 2']));
  });
});

describe('lo que piden a la pantalla', () => {
  it('elegir equipo; en parejas de la Mansión, hasta que sean iguales', async () => {
    const answers = [[0, 1], [0, 4]];
    const chooseHalfParty = vi.fn(async () => answers.shift() ?? null);
    const t = start(TEAM, { chooseHalfParty });
    await t.show('choose_hall', 1);
    expect(chooseHalfParty).toHaveBeenCalledTimes(2);
    expect([await t.value('chosen', 0), await t.value('chosen', 1)]).toEqual([0, 4]);
    await t.show('choose', 3);
    expect(await t.value('picked')).toBe(0);
  });

  it('guardar y volver a la portada; en silencio, nada', async () => {
    const softReset = vi.fn(async () => undefined);
    const t = start(TEAM, { softReset });
    await t.show('save');
    await t.show('reset');
    expect([t.host.save, softReset, t.host.partyChanged].map((f) => f.mock.calls.length)).toEqual([1, 1, 2]);
    for (const name of ['save', 'reset', 'choose', 'heal_counter']) expect(await t.flow.run(name, [1], true)).toEqual({});
    expect([t.host.save.mock.calls.length, softReset.mock.calls.length]).toEqual([1, 1]);
    expect(await t.show('nada')).toBeNull();
    // Lo que dice el rival y el combate pasan tal cual.
    await t.call('open', CASTLE, 0, 0, 0, 1, 2);
    expect((await t.show('rival_line', 0))!.line).toMatch(/^Hi/);
    expect((await t.show('rival_name', 0))!.strVars).toBeDefined();
    expect((await t.show('fight'))!.battle).toBeDefined();
    await t.show('reset');
    const bare = start();
    expect(await bare.show('reset')).toEqual({});
  });

  it('curar al equipo entre combates', async () => {
    const t = start();
    await t.call('open', CASTLE, 0, 0, 0, 1, 2);
    t.service.setParty(t.now().map((m) => ({ ...m, currentHp: 1 })));
    await t.call('heal');
    expect(t.now().every((m) => m.currentHp === m.stats.hp)).toBe(true);
  });
});
