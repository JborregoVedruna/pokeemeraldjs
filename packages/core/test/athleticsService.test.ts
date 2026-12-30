import { describe, expect, it, vi } from 'vitest';
import { EMPTY_ATHLETICS, EMPTY_BLENDER, ItemId, OBJ_EVENT_MON, ScriptEngine, SeededRandom, type AthleticsData, type AthleticsScreen, type AthleticsState, type GameConfig, type PlayerState, type PokemonData, type ScriptData } from '../src';
import { AthleticsService, type AthleticsHost } from '../src/application/athletics/AthleticsService';
import type { IAudioPort } from '../src/application/ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../src/application/ports/driven/IDataRepositoryPort';
import type { IScriptPresenterPort } from '../src/application/ports/driven/IScriptPresenterPort';
import { GameSession } from '../src/application/session/GameSession';
import { performanceOf, withoutDrink } from '../src/domain/athletics/AthleticDay';
import { chooseCheer, totalEventWins } from '../src/domain/athletics/AthleticsRules';
import { replaceBox } from '../src/domain/storage/PokemonStorage';
import { TABLES } from './athleticsKit';
import { TEST_BASE_CONFIG } from './emeraldConfig';
import { makePlayer, makePokemon, species } from './helpers';

const rival = (name: string) => ({ name, picture: `p_${name}`, line: 'Go!\\nTeam!\\pYeah!', team: ['pikachu', 'geodude', 'nadie'] });
const RIVALS = ['ANA', 'BEN', 'CAL', 'DAN'].map(rival);
/** Unas competiciones en miniatura: una sola copa con rivales, dos cosas a la venta y siete tarjetas. */
const DATA: AthleticsData = {
  tables: TABLES, performance: {}, natures: [], rivals: { courses: [RIVALS, RIVALS], supreme: [RIVALS.slice(0, 3)] },
  shop: { days: Array.from({ length: 7 }, () => [{ item: 'potion', price: 100 }, { item: 'nada', price: 5 }, { item: 'oran_berry', price: 5000 }]), nationalDays: [[], [{ item: 'potion', price: 1 }]], cards: Array.from({ length: 7 }, (_, i) => ({ item: 'potion', price: i })) },
  rooms: { trust: 'F_TRUST', potential: 'F_POTENTIAL', friendship: 'F_FRIENDSHIP' }, music: { opening: 'm_open', event: 'm_event', last: 'm_last', closing: 'm_end' }, sounds: {}, statues: [{ look: 'VAR_A', hide: 'F_A' }, { look: 'VAR_B', hide: 'F_B' }],
  fruits: [{ item: 'oran_berry', flavors: [6, 0, 0, 0, 0], spill: 'others' }, { item: 'nada', flavors: [0, 5, 0, 0, 0], spill: 'any' }],
  offers: [{ seller: 'ROCKY', fans: 7, juice: { mildness: 20, flavors: [40, 0, 0, 5, 0] } }, { seller: 'KIM', fans: 1, juice: { mildness: 0, flavors: [0, 0, 0, 0, 0] } }],
};
const ITEMS = new Map([['potion', { name: 'POTION', pocket: 'items' }], ['oran_berry', { name: 'ORAN BERRY', pocket: 'berries' }]]);
const TEAM: readonly PokemonData[] = [makePokemon('pikachu', 20, ['tackle'], { nickname: 'SPARKY' }), makePokemon('geodude', 20, ['tackle']), makePokemon('squirtle', 20, ['tackle']), makePokemon('snorlax', 5, ['tackle'], { isEgg: true })];

/** El servicio listo. `lists` y `picks`: lo que se va eligiendo en las listas y en el equipo. */
const start = ({ athletics, data = DATA as AthleticsData | null, lists = [], picks = [], screens = true, chosen = [0, 1, 2], seed = 5, day = 4, marks, national = false, party = TEAM }: {
  readonly athletics?: Partial<AthleticsState>; readonly data?: AthleticsData | null; readonly lists?: readonly number[]; readonly picks?: readonly number[]; readonly screens?: boolean; readonly chosen?: readonly number[] | null; readonly seed?: number; readonly day?: number; readonly national?: boolean; readonly party?: readonly PokemonData[];
  /** Los resultados de una prueba, en vez de los que salgan de jugarla. */
  readonly marks?: (event: number) => number[];
} = {}) => {
  const session = new GameSession();
  session.player = makePlayer({ x: 1, y: 1 }, 'down', party, { name: 'GOLD', ...(athletics ? { athletics: { ...EMPTY_ATHLETICS, ...athletics } } : {}) });
  const repository = { ...(data ? { getAthletics: async () => data } : {}), getAllItems: async () => ITEMS, getSpecies: async (id: string) => (id === 'nadie' ? Promise.reject(new Error('no')) : species(id)) } as unknown as IDataRepositoryPort;
  const shown: AthleticsScreen[] = [];
  const said: string[] = [];
  const [at, mons] = [[...lists], [...picks]];
  const rows: { title?: string; rows: readonly { label: string; value?: string }[] }[] = [];
  const presenter = {
    ...(screens ? { athletics: async (screen: AthleticsScreen) => { shown.push(screen); if (screen.kind === 'event' && marks) screen.event.scores = () => marks(screen.index); return screen.kind === 'pick' ? chosen : null; } } : {}),
    showMessage: async (pages: readonly string[]) => void said.push(pages.join('|')), closeMessage: async () => undefined, showTextWindow: vi.fn(async () => undefined), closeTextWindow: vi.fn(async () => undefined),
    chooseFromList: async (request: (typeof rows)[number]) => { rows.push(request); return at.shift() ?? -1; }, choosePartyMon: async () => mons.shift() ?? -1,
  };
  const songs: string[] = [];
  const host = { now: () => new Date(2026, 0, day, 12).getTime(), uncover: vi.fn(async () => undefined), restoreMusic: vi.fn(), partyChanged: vi.fn(), section: () => null, speciesNumber: (id: string) => (id === 'pikachu' ? 25 : 0), national: async () => national } satisfies AthleticsHost;
  const service = new AthleticsService(session, repository, presenter as unknown as IScriptPresenterPort, { playMusic: (song: string) => void songs.push(song) } as unknown as IAudioPort, new SeededRandom(seed), host);
  const call = (name: string, ...args: number[]) => service.run(name, args, false);
  return { session, service, presenter, shown, said, rows, songs, host, call, player: () => session.requirePlayer(), value: async (name: string, ...args: number[]) => (await call(name, ...args))?.value, quiet: (name: string, ...args: number[]) => service.run(name, args, true) };
};
/** Mete objetos en la mochila. */
const give = (t: ReturnType<typeof start>, id: string, pocket: 'items' | 'berries', n: number): void => {
  const added = t.player().inventory.add(pocket, ItemId(id), n);
  if (added.ok) t.session.player = t.player().withInventory(added.value);
};

describe('una copa', () => {
  it('sin datos, sin esa función o si no se elige equipo, no se juega', async () => {
    expect(await start({ data: null }).call('course', 0, 0)).toBeNull();
    expect(await start().call('nada')).toBeNull();
    const broken = start();
    (broken.service as unknown as { repository: unknown }).repository = { getAthletics: () => Promise.reject(new Error('no')) };
    expect(await broken.call('points')).toBeNull();
    const left = start({ chosen: null });
    expect([await left.value('course', 0, 0), left.host.uncover.mock.calls.length]).toEqual([1, 1]);
    // Sin pantallas tampoco hay a quién preguntar, y en silencio no se intenta.
    expect(await start({ screens: false }).value('course', 0, 0)).toBe(1);
    const quiet = start();
    expect([(await quiet.quiet('course', 0, 0))?.value, quiet.shown.length]).toEqual([1, 0]);
  });

  it('elegir, tres pruebas con su cartel y sus resultados, y la ceremonia', async () => {
    const t = start();
    expect(await t.value('candidates')).toBe(3);
    expect(await t.value('course', 0, 0)).toBe(0);
    expect(t.shown.map((s) => s.kind)).toEqual(['pick', 'stage', 'card', 'event', 'results', 'card', 'event', 'results', 'card', 'event', 'results', 'stage']);
    expect(t.songs).toEqual(['m_open', 'm_event', 'm_event', 'm_last', 'm_end']);
    const opening = t.shown[1] as Extract<AthleticsScreen, { kind: 'stage' }>;
    expect(opening.teams[0]).toMatchObject({ name: 'GOLD', picture: null, mons: [{ species: 'pikachu', name: 'SPARKY' }, { species: 'geodude' }, { species: 'squirtle' }] });
    // Una especie que no se encuentra sale con su identificador; la frase del rival, en sus páginas.
    expect(opening.teams[1]?.mons[2]?.name).toBe('nadie');
    expect(opening.lines.filter(({ team }) => team === 1).map((l) => l.text)).toEqual(expect.arrayContaining(['Go!\nTeam!', 'Yeah!']));
    // Lo que queda guardado es lo que se cuenta al volver.
    const state = t.service.state();
    const results = t.shown[10] as Extract<AthleticsScreen, { kind: 'results' }>;
    expect(await t.value('total')).toBeGreaterThanOrEqual(results.rows[0]!.total);
    expect([await t.value('earned'), await t.value('place')]).toEqual([await t.value('total'), expect.any(Number)]);
    expect(state.stats.joined).toBe(1);
    // La mejor marca de una copa solo la deja quien la gana.
    expect(state.courses[0]).toBeNull();
    expect([t.host.restoreMusic.mock.calls.length, t.host.uncover.mock.calls.length]).toEqual([1, 1]);
    // La segunda vez ya hay una mejor marca que enseñar.
    await t.call('course', 0, 1);
    expect(t.shown.filter((s) => s.kind === 'card').at(-1)).toMatchObject({ best: expect.any(String) });
  });

  it('quien gana lo celebra: medalla, mejor marca y música; la carrera la gana el que menos tarda', async () => {
    const t = start({ marks: (event) => (event === 0 ? [900, 1500, 1600, 1700] : [60, 3, 2, 1]) });
    await t.call('course', 0, 0);
    const lines = (t.shown.at(-1) as Extract<AthleticsScreen, { kind: 'stage' }>).lines;
    expect([await t.value('place'), lines.filter(({ winner }) => winner === 0).length > 1]).toEqual([0, true]);
    expect(t.service.state().courses[0]).toMatchObject({ points: await t.value('total') });
    expect(t.service.state().medals).toMatchObject({ pikachu: 1, geodude: 1, squirtle: 1 });
    // Al ganar todas las copas se abren las salas.
    for (const course of [1, 2, 3, 4]) await t.call('course', course, 0);
    expect([t.player().hasFlag('F_TRUST'), t.player().hasFlag('F_POTENTIAL')]).toEqual([true, true]);
  }, 60_000);

  it('si empatan, se dice y decide el sorteo', async () => {
    const places = new Set<number | undefined>();
    for (let seed = 1; seed <= 10; seed++) {
      const t = start({ seed, marks: () => [5, 5, 5, 5] });
      await t.call('course', 1, 0);
      const last = t.shown.at(-1) as Extract<AthleticsScreen, { kind: 'stage' }>;
      const place = await t.value('place');
      expect(last.lines.some(({ winner }) => winner === 0)).toBe(place === 0);
      places.add(place);
    }
    expect(places.size).toBeGreaterThan(1);
  }, 60_000);

  it('una copa que no está en los datos se juega sin rivales', async () => {
    const t = start();
    expect(await t.value('course', 3, 0)).toBe(0);
    expect((t.shown[1] as Extract<AthleticsScreen, { kind: 'stage' }>).teams).toHaveLength(1);
  });
});

describe('las cuentas y los registros', () => {
  it('lo que se pregunta por su número, los seguidores y los puntos', async () => {
    const t = start({ athletics: { eventWins: [3, 0, 0, 0, 0, 0, 0, 0, 0, 0], points: 50 } });
    expect([await t.value('stat', 0), await t.value('stat', 10), await t.value('stat', 99)]).toEqual([3, 0, 0]);
    await t.call('fans', 0, 9);
    await t.call('fans', 1, 4);
    expect(await t.value('stat', 11)).toBe(5);
    await t.call('give_points', 25);
    await t.call('take_points', 5);
    expect([await t.value('points'), await t.value('has_points', 70), await t.value('has_points', 71)]).toEqual([70, 1, 0]);
    expect((await t.call('course_name', 2, 0))?.strVars).toHaveProperty('2');
    // Sin nada guardado también contesta.
    expect([await start().value('points'), await start().value('stat')]).toEqual([0, 0]);
  });

  it('el cuadro de puntos y las tres hojas de los registros', async () => {
    const t = start({ athletics: { eventWins: Array(10).fill(2) as number[], stats: { joined: 4 } } });
    await t.call('points_box', 1);
    await t.call('points_box', 0);
    expect([t.presenter.showTextWindow.mock.calls.length, t.presenter.closeTextWindow.mock.calls.length]).toEqual([1, 1]);
    for (const page of [0, 1, 2, 3]) await t.call('records', page);
    const tables = t.shown as Extract<AthleticsScreen, { kind: 'table' }>[];
    expect(tables.map((s) => s.rows.length)).toEqual([6, 10, 9, 0]);
    expect([tables[0]?.rows[0]?.value, tables[0]?.rows[4]?.value, tables[1]?.rows[0]?.value, tables[2]?.rows[0]?.value]).toEqual(['4', '20', '2', '0']);
    // En silencio no se enseña nada.
    for (const name of ['points_box', 'records', 'board', 'daily_shop', 'card_shop', 'juice']) expect(await t.quiet(name)).toEqual({});
    expect(t.shown).toHaveLength(4);
  });

  it('los paneles: copas, medallas, récords y trofeos', async () => {
    const empty = start();
    for (const board of [0, 1, 2, 3]) await empty.call('board', board);
    expect((empty.shown as Extract<AthleticsScreen, { kind: 'table' }>[]).map((s) => s.rows[0]?.value)).toEqual(['---', undefined, '---', '0/10']);
    const t = start({ athletics: {
      courses: [{ points: 9999, team: ['pikachu'] }, null, null, null, null] as unknown as AthleticsState['courses'], medals: { pikachu: 31, nadie: 1 },
      records: [[{ score: 100, team: ['pikachu'] }], [{ score: 1, team: ['pikachu'] }], [], [], [], [], [{ score: 1536, team: [] }], [], [], []] as unknown as AthleticsState['records'],
    } });
    for (const board of [0, 1, 2, 3]) await t.call('board', board);
    const [courses, medals, records, trophies] = t.shown as Extract<AthleticsScreen, { kind: 'table' }>[];
    expect(courses?.rows[0]).toMatchObject({ value: '9999', team: ['pikachu'], trophy: 2 });
    expect(medals?.rows).toEqual([expect.objectContaining({ team: ['pikachu'], medals: 31 }), { label: 'nadie', team: ['nadie'], medals: 1 }]);
    expect(records?.rows.map((r) => r.trophy)).toEqual([2, 0, undefined, undefined, undefined, undefined, 0, undefined, undefined, undefined]);
    expect(trophies?.rows[0]?.value).toBe('2/10');
  });

  it('las estatuas del último equipo campeón, y las que faltan se esconden', async () => {
    const t = start({ athletics: { statues: [{ species: 'pikachu', gender: 'male' }] as unknown as AthleticsState['statues'] } });
    await t.call('statues');
    expect([t.player().getVar('VAR_A'), t.player().hasFlag('F_A'), t.player().hasFlag('F_B')]).toEqual([OBJ_EVENT_MON | 25, false, true]);
  });

  it('la presentación escoge lo que más se ha hecho', () => {
    const wins = { ...EMPTY_ATHLETICS, eventWins: [0, 900, 0, 0, 0, 0, 0, 0, 0, 0] };
    expect(chooseCheer(wins, new SeededRandom(1)).value).toBe(900);
    expect(totalEventWins(wins)).toBe(900);
    expect(chooseCheer(EMPTY_ATHLETICS, new SeededRandom(1)).value).toBe(0);
  });

  it('las formas sin su propio rendimiento usan el de su especie, y lo desconocido, uno corriente', () => {
    const own = { base: [1, 1, 1, 1, 1], least: [], most: [], size: 2, large: true };
    expect([performanceOf({ deoxys: own }, 'deoxys_attack'), performanceOf({ deoxys: own }, 'deoxys')]).toEqual([own, own]);
    expect(performanceOf({}, 'nadie').base).toHaveLength(5);
  });
});

describe('las tiendas de puntos', () => {
  it('se compra una vez cada cosa, se cobra, y se avisa si no llega o no cabe', async () => {
    const t = start({ athletics: { points: 205 }, lists: [0, 0, 1, 2] });
    expect(await t.value('in_stock')).toBe(1);
    await t.call('daily_shop');
    expect(t.player().inventory.quantityOf(ItemId('potion'))).toBe(1);
    expect([await t.value('points'), t.service.state().bought]).toEqual([105, [0]]);
    // Comprar, repetir, algo que no se puede llevar y algo demasiado caro.
    expect(t.said).toHaveLength(4);
    expect(new Set(t.said).size).toBe(4);
    expect(t.rows[0]?.rows.map((r) => r.label)).toEqual(['POTION', 'nada', 'ORAN BERRY']);
    // Al día siguiente vuelve a haber de todo.
    t.service.daysPassed(1);
    expect(t.service.state().bought).toEqual([]);
    t.service.daysPassed(1);
  });

  it('con la Pokédex Nacional se vende otra cosa; un día sin nada, nada', async () => {
    expect(await start({ national: true, day: 4 }).value('in_stock')).toBe(0);
    expect(await start({ national: true, day: 5 }).value('in_stock')).toBe(1);
    expect(await start({ national: true, day: 6 }).value('in_stock')).toBe(0);
  });

  it('las tarjetas salen de seis en seis', async () => {
    const t = start({ athletics: { points: 99 }, lists: [1, 0] });
    await t.call('card_shop');
    expect([t.service.state().cards, await t.value('cards'), t.rows[0]?.rows.length]).toEqual([[0, 1], 2, 6]);
    const next = start({ athletics: { cards: [0, 1, 2, 3, 4, 5] } });
    await next.call('card_shop');
    expect(next.rows[0]?.rows).toHaveLength(1);
    // Con todas compradas ya no se abre.
    const all = start({ athletics: { cards: [0, 1, 2, 3, 4, 5, 6] } });
    await all.call('card_shop');
    expect(all.rows).toHaveLength(0);
  });
});

describe('el zumo', () => {
  it('el puesto de cada día, con su precio y sus seguidores', async () => {
    const t = start();
    const offer = await t.call('offer', 0);
    expect(offer).toMatchObject({ value: 0, strVars: { 0: 'ROCKY', 4: '45', 5: '20' } });
    expect(await t.value('offer_price', 0)).toBe(Number(offer?.strVars?.[2]));
    expect([await t.value('offer_fans', 0), await t.value('offer_fans', 9), await t.value('offer_price', 9)]).toEqual([7, 0, 0]);
    expect(await start({ day: 5 }).value('offer', 0)).toBe(1);
    expect(await start({ data: { ...DATA, offers: [] } }).call('offer', 0)).toEqual({ value: 0 });
  });

  it('se lo bebe uno del equipo: cambia lo que rinde y le gusta; los huevos no beben', async () => {
    const t = start({ picks: [-1, 3, 0, 1] });
    expect([await t.value('drink', 0), await t.value('drink', 0)]).toEqual([0, 0]);
    expect(await t.value('drink', 0)).toBe(1);
    const mon = t.player().data.party[0]!;
    expect(mon.drink?.[0]).toBeGreaterThan(0);
    expect(mon.friendship).toBeGreaterThan(TEAM[0]!.friendship);
    expect(t.host.partyChanged).toHaveBeenCalledTimes(1);
    // Un zumo que no existe no hace nada, pero se bebe. Y sin pantalla de equipo, nadie.
    expect(await t.value('drink', 9)).toBe(1);
    expect((await t.quiet('drink', 0))?.value).toBe(0);
    delete (t.presenter as { choosePartyMon?: unknown }).choosePartyMon;
    expect(await t.value('drink', 0)).toBe(0);
    // Al guardarlo en una caja se pierde.
    expect(withoutDrink(mon)).not.toHaveProperty('drink');
    expect(withoutDrink(TEAM[0]!)).toBe(TEAM[0]);
    expect(replaceBox(t.player(), 0, [mon]).data.boxes[0]?.[0]).not.toHaveProperty('drink');
  });

  it('la batidora: echar frutos, andar cien pasos y dar de beber', async () => {
    // Sin frutos, uno que no está en la lista de objetos, mirar y dar con todo vacío.
    const t = start({ lists: [0, 1, 2, 3] });
    await t.call('juice');
    expect(t.said).toHaveLength(4);
    expect(t.said[0]).toBe(t.said[1]);
    expect(t.said[2]).toBe(t.said[3]);
    await t.service.afterStep();
    expect(t.player().data).not.toHaveProperty('juice.queue');

    // Seis frutos: el sexto no cabe.
    const full = start({ lists: [0, 0, 0, 0, 0, 0, 2], picks: [-1, 0] });
    give(full, 'oran_berry', 'berries', 9);
    await full.call('juice');
    expect(full.player().inventory.quantityOf(ItemId('oran_berry'))).toBe(4);
    expect(full.service.blender().queue).toHaveLength(5);
    for (let i = 0; i < 100; i++) await full.service.afterStep();
    expect(full.service.blender()).toMatchObject({ queue: [], servings: 3 });
    const before = full.service.blender().juice!.mildness;
    full.service.daysPassed(1);
    expect(full.service.blender().juice!.mildness).toBe(before + 10);

    // Mirar cómo ha quedado, arrepentirse y dar de beber.
    const drink = start({ lists: [2, 3, 3], picks: [-1, 0] });
    drink.session.player = drink.player().with({ juice: full.service.blender() });
    await drink.call('juice');
    expect(drink.service.blender().servings).toBe(2);
    expect(drink.rows[0]?.rows.at(-1)?.value).toBe('×3');
    // Una batidora vacía no cambia al andar.
    drink.session.player = drink.player().with({ juice: EMPTY_BLENDER });
    await drink.service.afterStep();
    expect(drink.player().data.juice).toBe(EMPTY_BLENDER);
  });

  it('sin jugador, o sin datos, andar no hace nada raro', async () => {
    const t = start({ data: null });
    t.session.player = t.player().with({ juice: { ...EMPTY_BLENDER, queue: [0], mixSteps: 99 } });
    await t.service.afterStep();
    expect(t.service.blender()).toMatchObject({ queue: [], servings: 3, juice: { flavors: [0, 0, 0, 0, 0] } });
    (t.session as { player: PlayerState | null }).player = null;
    await expect(t.service.afterStep()).resolves.toBeUndefined();
  });
});

it('la orden `athletics` pasa sus números, y la variable donde dejar lo que salga', () => {
  /** Corre una orden hasta lo que pide. */
  const effect = (...args: readonly (string | number)[]) => {
    const engine = new ScriptEngine({ labels: { Main: { kind: 'script', commands: [{ op: 'setvar', args: ['VAR_X', 6] }, { op: 'athletics', args }] } }, constants: {} } as unknown as ScriptData, TEST_BASE_CONFIG as GameConfig);
    return engine.next(engine.start('Main'), { player: makePlayer({ x: 1, y: 1 }, 'down', []), speciesName: (s) => s, moveName: () => '', tmMoveName: () => null }).effect;
  };
  expect(effect('stat', 'VAR_RESULT', 'VAR_X')).toEqual({ kind: 'athletics', name: 'stat', resultVar: 'VAR_RESULT', args: [6] });
  expect(effect('points_box', 0, 1)).toEqual({ kind: 'athletics', name: 'points_box', resultVar: null, args: [1] });
});
