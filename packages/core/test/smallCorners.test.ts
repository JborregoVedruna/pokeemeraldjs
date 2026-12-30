import { describe, expect, it } from 'vitest';
import {
  BerryBlenderGame, Collision, EMPTY_GAME_CONFIG, followerReply, GameSession, GridOverworldEngine, InMemoryEventPublisher, MapId, MartFlow, matchCallMessage, seekRematch,
  trainerFlag, WorldMap, type FollowersConfig, type FollowerSituation, type GameConfig, type IAudioPort, type IDataRepositoryPort, type IScriptPresenterPort, type Item, type MapTile, type MatchCallData, type RematchConfig, type WorldMapData,
} from '../src';
import { AmbientCries } from '../src/application/world/AmbientCries';
import { makePlayer, makePokemon, MidRandom, POKE_BALL, POTION } from './helpers';

/** Rincones sueltos del dominio: cuestas, gritos de fondo, licuadora, llamadas, revanchas, tienda y quien sigue al jugador. */
const small = (special: Record<string, Partial<MapTile>> = {}, overrides: Partial<WorldMapData> = {}): WorldMap => {
  const tiles: MapTile[] = [];
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) tiles.push({ collision: Collision.Passable, elevation: 3, behavior: 'normal', ...special[`${x},${y}`] } as MapTile);
  return new WorldMap({ id: MapId('Test'), name: 'Test', width: 5, height: 5, tiles, warps: [], connections: [], encounters: [], events: [], music: null, weather: null, tiledAsset: '', ...overrides });
};
const fixed = (value: number) => ({ nextInt: (n: number) => Math.min(n - 1, value) });

describe('andar por sitios raros', () => {
  const engine = new GridOverworldEngine({ encountersEnabled: false });
  const step = (map: WorldMap, at: { x: number; y: number }, direction: 'up' | 'left' | 'right', occupied: { x: number; y: number }[] = []) =>
    engine.step({ player: makePlayer(at, direction), map, direction, running: false, occupied: occupied.map((o) => ({ ...o, equals: (p: { x: number; y: number }) => p.x === o.x && p.y === o.y })) as never }, new MidRandom());

  it('en la cuesta de barro se resbala hasta abajo, o hasta que hay alguien', () => {
    const mud = small({ '2,1': { behavior: 'muddy_slope' }, '2,2': { behavior: 'muddy_slope' }, '2,3': { behavior: 'muddy_slope' } });
    const slid = step(mud, { x: 2, y: 2 }, 'up');
    expect(slid.player.position.toJSON()).toEqual({ x: 2, y: 4 });
    expect(slid.events.find((e) => e.type === 'player.slid')).toMatchObject({ from: { x: 2, y: 1 }, to: { x: 2, y: 4 } });
    // Con alguien justo debajo, se queda donde ha llegado.
    const stopped = step(mud, { x: 1, y: 1 }, 'right', [{ x: 2, y: 2 }]);
    expect([stopped.player.position.toJSON(), stopped.events.some((e) => e.type === 'player.slid')]).toEqual([{ x: 2, y: 1 }, false]);
  });

  it('las escaleras de lado llevan también una fila arriba o abajo, si está libre', () => {
    const stairs = small({ '2,2': { behavior: 'side_stairs_left' }, '3,2': { behavior: 'side_stairs_left' } });
    const free = step(stairs, { x: 2, y: 2 }, 'right');
    expect(free.outcome.kind).toBe('moved');
    const to = free.player.position.toJSON();
    expect([to.x, Math.abs(to.y - 2)]).toEqual([3, 1]);
    expect(step(stairs, { x: 2, y: 2 }, 'right', [to]).outcome.kind).toBe('blocked');
  });

  it('un bordillo con alguien al otro lado no se salta', () => {
    const ledge = small({ '3,2': { behavior: 'ledge_east', collision: Collision.Blocked } });
    expect(step(ledge, { x: 2, y: 2 }, 'right').player.position.toJSON()).toEqual({ x: 4, y: 2 });
    expect(step(ledge, { x: 2, y: 2 }, 'right', [{ x: 4, y: 2 }]).outcome.kind).toBe('blocked');
  });
});

describe('los gritos de fondo', () => {
  /** Un mapa con agua en su casilla 0,0 y esas tablas. */
  const setup = (methods: string[], at: { x: number; y: number }, roll = 0, ability = 'none') => {
    let now = 0;
    const cries: unknown[] = [];
    const session = new GameSession();
    const lead = makePokemon('torchic', 10, undefined, { abilityId: ability } as never);
    session.player = makePlayer(at, 'down', [lead]);
    const encounters = methods.map((method) => ({ method, encounterRate: 20, slots: [{ speciesId: method === 'water' ? 'tentacool' : 'zigzagoon', minLevel: 3, maxLevel: 3, weight: 100 }] }));
    session.currentMap = small({ '0,0': { behavior: 'deep_water' } }, { encounters: encounters as never });
    const config = { ...EMPTY_GAME_CONFIG, field: { ...EMPTY_GAME_CONFIG.field, ambientCries: { waterOnly: [], halveAbility: 'swarm' } } } as unknown as GameConfig;
    const cry = new AmbientCries(session, { playCry: (id: string, how: unknown) => { cries.push([id, how]); } } as unknown as IAudioPort, fixed(roll) as never, { now: () => now } as never);
    cry.onMapLoaded(session.currentMap, config);
    return { cries, pass: (frames: number) => { now += (frames * 1000) / 59; cry.tick(config); } };
  };

  it('el primero tarda más de 1200 fotogramas, y luego se repite', () => {
    const { cries, pass } = setup(['land'], { x: 2, y: 2 });
    pass(1000);
    expect(cries).toEqual([]);
    pass(400);
    expect(cries).toEqual([['zigzagoon', { pan: -44, volume: 50 }]]);
    pass(700);
    expect(cries).toHaveLength(1);
    pass(700);
    expect(cries).toHaveLength(2);
  });

  it('con Enjambre el siguiente llega en la mitad de tiempo', () => {
    const { cries, pass } = setup(['land'], { x: 2, y: 2 }, 0, 'swarm');
    pass(1300);
    pass(700);
    expect(cries).toHaveLength(2);
  });

  it('los de agua solo se oyen estando en el agua', () => {
    const dry = setup(['water'], { x: 2, y: 2 });
    dry.pass(1400);
    const wet = setup(['water'], { x: 0, y: 0 });
    wet.pass(1400);
    expect([dry.cries.length, wet.cries.length]).toEqual([0, 1]);
    // Con los dos, ocho de cada diez veces es de tierra.
    const both = (roll: number) => { const s = setup(['land', 'water'], { x: 0, y: 0 }, roll); s.pass(5000); return (s.cries[0] as [string])[0]; };
    expect([both(79), both(80)]).toEqual(['zigzagoon', 'tentacool']);
  });
});

describe('la licuadora, el primer rival', () => {
  /** Lo que saca con esa tirada y esa velocidad cuando la flecha pasa por su sitio. */
  const score = (roll: number, speed: number, master = false): string[] => {
    const game = new BerryBlenderGame(2, master, fixed(roll * 655));
    game.speed = speed;
    const got: string[] = [];
    for (let i = 0; i < 400 && got.length === 0; i++) got.push(...game.step(false).filter((e) => e.player === 1).map((e) => e.score));
    return got.slice(0, 1);
  };
  it('el Maestro nunca falla; los demás, según la velocidad y la suerte', () => {
    expect(score(0, 400, true)).toEqual(['best']);
    // Despacio solo saca BIEN (un error del original que se conserva).
    expect(score(99, 400)).toEqual(['good']);
    expect([score(90, 1000), score(50, 1000)]).toEqual([['best'], ['good']]);
    expect([score(95, 1800), score(80, 1800)]).toEqual([['best'], ['good']]);
  });
});

describe('las llamadas', () => {
  const rule = (text: string, more: Record<string, unknown> = {}) => ({ text, strVars: [], requires: null, sets: null, ...more });
  const DATA = {
    special: [
      { id: 'prof', kind: 'professor', texts: [] },
      { id: 'boss', kind: 'leader', texts: [rule('hola'), rule('tras la medalla', { requires: 'F1' }), rule('entrenando', { rematchStart: true }), rule('felicidades'), rule('listo'), rule('otra vez')] },
    ],
    professor: { intro: 'soy yo', seenCaught: 'vistos', ratings: ['malo', 'regular', 'bueno'] },
  } as unknown as MatchCallData;
  const NONE = { seen: 0, caught: 0, total: 100 };
  const says = (id: string, flags: string[], dex = NONE, rematch = { ready: false, battled: 0 }) =>
    matchCallMessage(DATA, makePlayer({ x: 0, y: 0 }, 'down', [], { flags }), id, () => 0, dex, 'CLEAR', null, rematch).map((m) => m.text);

  it('el profesor valora la Pokédex', () => {
    const rating = (caught: number) => says('prof', [], { seen: 90, caught, total: 100 }).at(-1);
    expect(says('prof', [])).toEqual(['soy yo', 'vistos', 'malo']);
    expect([rating(49), rating(50), rating(100)]).toEqual(['malo', 'regular', 'bueno']);
  });

  it('un líder habla según la historia y, al terminarla, según sus revanchas', () => {
    expect([says('boss', []), says('boss', ['F1']), says('boss', ['F1', 'CLEAR'])]).toEqual([['hola'], ['entrenando'], ['felicidades']]);
    expect([says('boss', ['F1', 'CLEAR'], NONE, { ready: true, battled: 0 }), says('boss', ['F1', 'CLEAR'], NONE, { ready: false, battled: 2 })]).toEqual([['listo'], ['otra vez']]);
  });
});

describe('las revanchas con el Buscapelea', () => {
  const CONFIG = {
    entries: [{ trainers: ['A1', '', 'A3', 'A4'], mapId: 'Route1', mapSec: null }], specialStart: 1, badgeCount: 0, stepMax: 255, chancePercent: 31, seeker: { tierFlags: ['F1', 'F2', 'F3'] },
  } as unknown as RematchConfig;
  const next = (flags: string[]) => ['A1', '', 'A3', 'A4'][seekRematch(makePlayer({ x: 0, y: 0 }, 'down', [], { flags }), CONFIG, 'A1', []).data.rematch!.seeking!['A1']!];
  it('toca el primer equipo sin vencer, si la historia ha llegado a él', () => {
    expect(next(['F2'])).toBe('A3');
    // Vencidos todos, el último; si aún no toca, el anterior que haya.
    expect(next([trainerFlag('A3'), 'F3'])).toBe('A4');
    expect(next([trainerFlag('A3')])).toBe('A3');
    expect(next([trainerFlag('A3'), trainerFlag('A4'), 'F3'])).toBe('A4');
  });
});

describe('la tienda sin pantallas', () => {
  const KEY = { ...POTION, id: 'letter', name: 'Letter', pocket: 'items', price: 0 } as unknown as Item;
  /** Lo que se dice en la tienda con esas respuestas. */
  const visit = async (choose: number[], list: number[], player: Record<string, unknown>, quantity: number[] = []) => {
    const said: string[] = [];
    const session = new GameSession();
    session.player = makePlayer({ x: 0, y: 0 }, 'down', [], player as never);
    const presenter = {
      showMessage: async (pages: readonly string[]) => { said.push(pages.join(' ')); return true; }, choose: async () => choose.shift() ?? 2, chooseFromList: async () => list.shift() ?? -1,
      chooseQuantity: async () => quantity.shift() ?? 0, showMoney: async () => {}, showCoins: async () => {}, closeMessage: async () => {},
    } as unknown as IScriptPresenterPort;
    const all = new Map<string, Item>([POKE_BALL, POTION, KEY].map((i) => [String(i.id), i]));
    const repository = { getItem: async (id: string) => all.get(id) ?? Promise.reject(new Error(id)), getGameConfig: async () => EMPTY_GAME_CONFIG } as unknown as IDataRepositoryPort;
    await new MartFlow(session, repository, presenter, { playSound: () => {} } as unknown as IAudioPort, new InMemoryEventPublisher()).run(['ITEM_POKE_BALL', 'ITEM_POTION']);
    return { said, money: session.requirePlayer().data.money, balls: session.requirePlayer().inventory.quantityOf(POKE_BALL.id) };
  };
  const bag = (pockets: Record<string, unknown[]>) => ({ items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [], ...pockets });

  it('sin dinero o sin sitio no se compra, y cada cosa se dice a su manera', async () => {
    const poor = await visit([0, 2], [0, -1], { money: 10 });
    expect([poor.money, poor.balls]).toEqual([10, 0]);
    const full = await visit([0, 2], [0, -1], { money: 5000, inventory: bag({ poke_balls: [{ itemId: POKE_BALL.id, quantity: 999 }] }) });
    expect([full.money, full.balls]).toEqual([5000, 999]);
    expect(full.said.length).toBe(poor.said.length);
    expect(full.said).not.toEqual(poor.said);
  });

  it('lo que no tiene precio no se vende', async () => {
    const before = await visit([1, 2], [-1], { money: 0, inventory: bag({ items: [{ itemId: KEY.id, quantity: 1 }] }) });
    const tried = await visit([1, 2], [0, -1], { money: 0, inventory: bag({ items: [{ itemId: KEY.id, quantity: 1 }] }) });
    expect([tried.said.length - before.said.length, tried.money]).toEqual([1, 0]);
  });
});

describe('el Pokémon que sigue al jugador', () => {
  const EMOTIONS = ['happy', 'neutral', 'sad', 'upset', 'angry', 'pensive', 'love', 'surprise', 'curious', 'music', 'poisoned'];
  const list = Array.from({ length: 8 }, (_, i) => ({ text: `t${i}` }));
  const CONFIG = {
    messages: Object.fromEntries(EMOTIONS.map((e) => [e, { script: e, random: 1, list: list.map((m) => ({ ...m, text: `${e}-${m.text}` })) }])), conditional: [], goodWeather: 'sunny', gymMusic: ['mus_gym'], gymTypes: { GYM: 'fire' },
    special: { goodWeather: { emotion: 'happy', index: 1 }, veryLowHp: { emotion: 'sad', index: 2 }, veryLowHp2: { emotion: 'sad', index: 3 }, lowHp: { emotion: 'sad', index: 4 }, gymAdvantage: { emotion: 'happy', index: 5 }, gymDisadvantage: { emotion: 'sad', index: 6 } },
  } as unknown as FollowersConfig;
  const base = makePokemon('torchic', 10);
  /** Contesta con ese ánimo; `random` da: el sorteo del ánimo, el mensaje, si es especial y cuál. */
  const reply = (hp: number, effect: number | null, rolls: number[]) => {
    const s = {
      mon: { ...base, friendship: 0, currentHp: Math.max(1, Math.floor(base.stats.hp * hp)) }, species: 'x', types: [], at: { x: 0, y: 0 }, map: 'M', mapSection: 'GYM', weather: 'none', music: effect === null ? null : 'mus_gym', time: 'day', naturalLight: false,
      behaviorAt: () => null, effectiveness: () => effect ?? 1, poisonHeals: false,
    } as unknown as FollowerSituation;
    const queue = [...rolls];
    return followerReply(CONFIG, s, (n) => Math.min(n - 1, queue.shift() ?? 0)).text;
  };
  it('se queja si va muy mal, y opina del gimnasio', () => {
    // 10 de alegría, 15 neutral y luego la tristeza (30 si va mal).
    expect(reply(0.1, null, [30, 0, 1, 0, 1, 1])).toBe('sad-t2');
    expect(reply(0.4, null, [30, 0, 1, 0])).toBe('sad-t4');
    expect(reply(1, 0.5, [0, 0, 1, 0])).toBe('happy-t5');
    expect(reply(1, 2, [26, 0, 1, 0])).toBe('sad-t6');
    expect(reply(1, 1, [0, 0, 1, 0])).toBe('happy-t0');
  });
});
