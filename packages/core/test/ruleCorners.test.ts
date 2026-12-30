import { describe, expect, it } from 'vitest';
import {
  EMPTY_GAME_CONFIG, GameSession, InMemoryEventPublisher, Inventory, ItemId, PlayerState, Storage, TilePosition,
  type GameConfig, type IDataRepositoryPort, type Nature, type PokemonData, type Species,
} from '../src';
import { MailService } from '../src/application/mail/MailService';
import { PokeblockService } from '../src/application/pokeblock/PokeblockService';
import { ManageSavesUseCase } from '../src/application/use-cases/ManageSavesUseCase';
import { advanceTree, BerryStage, stageMinutes, waterTree, type BerryInfo, type BerryTreeState } from '../src/domain/berries/BerryTree';
import { CLASSIC_BERRY_RULES } from '../src/domain/berries/BerryRules';
import { brainSymbol } from '../src/domain/frontier/Frontier';
import { rankingHallLines } from '../src/domain/frontier/FrontierResults';
import { ballModifier, type BallThrow } from '../src/domain/mechanics/PokeBalls';
import { resetRotatingNpcDaily, type RotatingNpcState } from '../src/domain/npc/RotatingNpc';
import { natureEffect, natureMultiplier } from '../src/domain/pokemon/Nature';
import { isValidEvs, isValidIvs } from '../src/domain/pokemon/Stats';
import { hideAndSeekMove } from '../src/domain/world/HideAndSeek';
import { makePlayer, makePokemon, MidRandom } from './helpers';

type FrontierConfig = NonNullable<GameConfig['frontier']>;
/** Reglas sueltas del dominio: bolas raras, naturalezas, topes, bayas que rebrotan, el escondite y los servicios de Pokécubos, cartas y partidas. */
const at = { x: 0, y: 0 };
const torchic = (patch: Partial<PokemonData> = {}): PokemonData => makePokemon('torchic', 10, undefined, patch);
const six = <T>(value: T) => ({ hp: value, attack: value, defense: value, spAttack: value, spDefense: value, speed: value });

describe('las bolas', () => {
  const throwIt = (ballId: string, more: Record<string, unknown> = {}, species: Record<string, unknown> = {}): number =>
    ballModifier({
      ballId, base: 1.5, wild: torchic(), wildSpecies: { evolutions: [], baseStats: six(50), weightHg: 25, ...species } as unknown as Species, wildTypes: ['fire'], player: null, turns: 0,
      context: { water: false, underwater: false, dark: false, owned: false, fishing: false }, ...more,
    } as unknown as BallThrow).multiplier;

  it('cada una mira lo suyo', () => {
    expect([throwIt('quick_ball'), throwIt('quick_ball', { turns: 1 })]).toEqual([5, 1]);
    expect([throwIt('moon_ball'), throwIt('moon_ball', {}, { evolutions: [{ item: 'moon_stone' }] })]).toEqual([1, 4]);
    expect([throwIt('fast_ball', {}, { baseStats: six(99) }), throwIt('fast_ball', {}, { baseStats: six(100) })]).toEqual([1, 4]);
    const asleep = { wild: torchic({ status: { kind: 'sleep', turnsLeft: 2 } }) };
    expect([throwIt('dream_ball'), throwIt('dream_ball', asleep), throwIt('dream_ball', { wild: torchic({ abilityId: 'comatose' as never }) })]).toEqual([1, 4, 4]);
    // La Ente Ball solo vale para los ultraentes; las demás, con ellos, casi nada.
    expect([throwIt('beast_ball'), throwIt('beast_ball', {}, { ultraBeast: true }), throwIt('ultra_ball', {}, { ultraBeast: true })]).toEqual([410 / 4096, 5, 410 / 4096]);
    expect(throwIt('great_ball')).toBe(1.5);
  });
});

describe('las cuentas de un Pokémon', () => {
  it('la naturaleza sube una y baja otra', () => {
    const { increased, decreased } = natureEffect('adamant' as Nature);
    expect([increased, decreased]).toEqual(['attack', 'spAttack']);
    expect(['attack', 'spAttack', 'speed'].map((s) => natureMultiplier('adamant' as Nature, s as never))).toEqual([1.1, 0.9, 1]);
    expect(natureMultiplier('hardy' as Nature, 'attack')).toBe(1);
  });

  it('los IV van de 0 a 31, y los EV tienen tope por cada una y en total', () => {
    expect([isValidIvs(six(31)), isValidIvs(six(32)), isValidIvs({ ...six(5), hp: -1 }), isValidIvs({ ...six(5), speed: 1.5 })]).toEqual([true, false, false, false]);
    expect([isValidEvs(six(80)), isValidEvs(six(100)), isValidEvs({ ...six(0), hp: 999 }), isValidEvs({ ...six(0), hp: -4 })]).toEqual([true, false, false, false]);
  });
});

describe('los topes', () => {
  it('ni siete en el equipo ni más objetos de los que caben', () => {
    const seven = Array.from({ length: 7 }, () => torchic());
    const player = makePlayer(at, 'down', seven.slice(0, 6));
    expect(() => PlayerState.fromJSON({ ...player.data, party: seven })).toThrow(RangeError);
    const more = player.withParty([...player.party, player.party[0]!]);
    expect(more.ok ? null : more.error.code).toBe('party.full');
    const empty = Inventory.empty();
    const codes = [0, -1, 1.5, 100_000].map((n) => { const r = empty.add('items', ItemId('potion'), n); return r.ok ? null : r.error.code; });
    expect(codes).toEqual(['inventory.invalid_quantity', 'inventory.invalid_quantity', 'inventory.invalid_quantity', 'inventory.full']);
  });

  it('una casilla son dos enteros, y sabe a cuánto está de otra', () => {
    expect(() => TilePosition.of(1.5, 0)).toThrow(RangeError);
    expect([TilePosition.of(1, 2).manhattan(TilePosition.of(4, 0)), String(TilePosition.of(1, 2))]).toEqual([5, '(1,2)']);
  });

  it('un Pokémon se encuentra esté donde esté, y se cambia en su sitio', () => {
    const [mine, boxed] = [torchic({ uid: 'a' as never }), torchic({ uid: 'b' as never })];
    const player = makePlayer(at, 'down', [mine], { boxes: [[], [null, boxed]] as never });
    expect([Storage.findMon(player, 'a'), Storage.findMon(player, 'b'), Storage.findMon(player, 'c')]).toEqual([{ area: 'party', index: 0 }, { area: 'box', box: 1, index: 1 }, null]);
    const renamed = Storage.replaceMonAt(player, { area: 'box', box: 1, index: 1 }, { ...boxed, nickname: 'PIO' });
    expect(renamed.data.boxes[1]![1]!.nickname).toBe('PIO');
    // En un hueco vacío no se pone nada.
    expect(Storage.replaceMonAt(player, { area: 'box', box: 1, index: 0 }, boxed)).toBe(player);
  });
});

describe('las bayas', () => {
  const ORAN = { item: 'oran_berry', name: 'ORAN', minYield: 2, maxYield: 3, growthHours: 4 } as BerryInfo;
  const ripe = (regrowthCount: number): BerryTreeState => ({ berry: 7, item: 'oran_berry', stage: BerryStage.Berries, minutes: 1, berryYield: 3, watered: 15, regrowthCount, stopGrowth: false }) as unknown as BerryTreeState;
  /** El árbol cuando ha pasado de sobra el rato en que las bayas aguantan. */
  const later = (tree: BerryTreeState) => advanceTree(ORAN, tree, stageMinutes(ORAN) * 4 + 1, new MidRandom());

  it('si no se recogen caen y rebrota, hasta diez veces', () => {
    expect(later(ripe(0))).toMatchObject({ stage: BerryStage.Sprouted, regrowthCount: 1, watered: 0, berryYield: 0 });
    expect(later(ripe(9))).toBeNull();
  });

  it('se riega cada etapa una vez; con bayas ya no sirve', () => {
    const taller = { ...ripe(0), stage: BerryStage.Taller, watered: 0 };
    expect(waterTree(taller, CLASSIC_BERRY_RULES)!.watered).toBe(0b100);
    expect(waterTree(ripe(0), CLASSIC_BERRY_RULES)).toBeNull();
  });
});

describe('el Frente', () => {
  const CONFIG = { brains: [{ streakAppearances: [21, 42, 21, 0] }], facilities: ['tower'], modes: { singles: 0 }, rankingHall: [{ facility: 'tower', mode: 'singles', title: 't', name: 'n', streak: 's' }] } as unknown as FrontierConfig;
  it('el equipo del Ás, con los dos símbolos, depende de la racha', () => {
    expect([[5, 0], [5, 1], [21, 2], [42, 2], [63, 2], [50, 2]].map(([streak, symbols]) => brainSymbol(CONFIG, 0, streak!, symbols!))).toEqual([0, 1, 0, 1, 1, 2]);
  });

  it('el salón de los récords pone al jugador el primero si tiene racha', () => {
    const lines = (records: Record<string, number>) => rankingHallLines(CONFIG, { records } as never, 0, 0, 'ANA');
    const empty = lines({});
    // La clave de la racha es la que usan las demás funciones del Frente.
    const all = lines(new Proxy({}, { get: () => 37 }));
    expect(all.slice(0, empty.length)).toEqual(empty);
    expect(all.slice(empty.length)).toEqual([{ key: 'frontier.ranking_hall_name', vars: { NAME: 'ANA' }, x: 24, y: 33 }, { key: 's', vars: { STR_VAR_2: expect.stringContaining('37') }, x: 200, y: 33, align: 'right' }]);
    expect(rankingHallLines(CONFIG, { records: {} } as never, 9, 0, 'ANA')).toEqual([]);
  });
});

it('el personaje que rota vuelve a hacer lo suyo cada día', () => {
  const reset = (man: Record<string, unknown>) => resetRotatingNpcDaily(man as unknown as RotatingNpcState);
  expect([reset({ kind: 'bard', songChanged: true }), reset({ kind: 'hipster', taughtWord: true }), reset({ kind: 'trader', traded: true }), reset({ kind: 'storyteller', recorded: true })])
    .toEqual([{ kind: 'bard', songChanged: false }, { kind: 'hipster', taughtWord: false }, { kind: 'trader', traded: false }, { kind: 'storyteller', recorded: false }]);
  expect(reset({ kind: 'giddy', taleCounter: 3 })).toEqual({ kind: 'giddy', taleCounter: 3 });
});

describe('el que se esconde', () => {
  /** Hacia dónde huye con una roca en 5,5 y el jugador en esa casilla (de `from`, sin moverse). */
  const flee = (mon: [number, number], from: [number, number], blocked: string[] = []) =>
    hideAndSeekMove({ steps: 1, mon: { x: mon[0], y: mon[1] }, from: { x: from[0], y: from[1] }, to: { x: from[0], y: from[1] }, rocks: [[5, 5]], canStep: (x, y) => !blocked.includes(`${x},${y}`) }).direction;
  it('rodea la roca para ponerse al otro lado', () => {
    // El jugador, encima de la roca en su misma columna; él, por debajo.
    expect([flee([4, 7], [5, 3]), flee([6, 7], [5, 3])]).toEqual(['right', 'left']);
    expect(['up', 'down']).toContain(flee([5, 7], [5, 3]));
    expect([flee([7, 4], [3, 5]), flee([7, 6], [3, 5])]).toEqual(['down', 'up']);
  });
  it('sin salida, no se mueve', () => {
    expect(flee([1, 1], [1, 2], ['1,0', '0,1', '2,1'])).toBeNull();
  });
});

describe('los Pokécubos', () => {
  const block = (spicy: number) => ({ color: 1, spicy, dry: 0, sweet: 0, bitter: 0, sour: 0, feel: 20 });
  const setup = (patch: Partial<PokemonData> = {}) => {
    const session = new GameSession();
    session.player = makePlayer(at, 'down', [torchic(patch)], { pokeblocks: [block(10), block(20), block(30)] as never });
    return { session, service: new PokeblockService(session, new InMemoryEventPublisher()) };
  };
  it('se tiran, se mueven y se dan', () => {
    const { session, service } = setup({ nature: 'adamant' as Nature });
    service.move(0, 2);
    expect(service.list().map((b) => b.spicy)).not.toEqual([10, 20, 30]);
    service.toss(0);
    expect(service.list()).toHaveLength(2);
    // A uno firme le gusta lo picante.
    const [first] = service.list();
    const fed = service.feed(0, 0)!;
    expect([fed.reaction, fed.after.cool > fed.before.cool, session.requirePlayer().data.party[0]!.condition!.cool]).toEqual([1, true, fed.after.cool]);
    expect(service.list()).not.toContain(first);
  });
  it('un huevo o uno con el brillo al máximo no se lo comen', () => {
    expect([setup({ isEgg: true }).service.feed(0, 0), setup().service.feed(0, 9), setup().service.feed(3, 0)]).toEqual([null, null, null]);
    const full = setup({ condition: { cool: 0, beauty: 0, cute: 0, smart: 0, tough: 0, sheen: 255 } as never });
    expect([full.service.feed(0, 0), full.service.list().length]).toEqual([null, 3]);
    expect(new PokeblockService(new GameSession(), new InMemoryEventPublisher()).list()).toEqual([]);
  });
});

describe('las cartas y las partidas', () => {
  it('sin cartas o sin frases no hay pantalla para escribir', async () => {
    const session = new GameSession();
    session.player = makePlayer(at, 'down');
    const service = (easyChat: unknown, config: unknown = EMPTY_GAME_CONFIG) =>
      new MailService(session, { getGameConfig: async () => config, getEasyChat: async () => easyChat } as unknown as IDataRepositoryPort, new InMemoryEventPublisher());
    expect(await service(null).composeRequest()).toBeNull();
    expect(await service({ screens: {} }).composeRequest()).toBeNull();
  });

  it('solo se importa lo que es una partida', async () => {
    const saved: string[] = [];
    const saves = new ManageSavesUseCase({ load: async () => null, save: async (slot: string) => { saved.push(slot); } } as never, new InMemoryEventPublisher());
    const code = async (data: unknown) => { const r = await saves.import('1', data); return r.ok ? 'ok' : r.error.code; };
    const player = makePlayer(at, 'down', [torchic()]).data;
    expect(await Promise.all([null, 'x', {}, { version: 1 }].map(code))).toEqual(Array(4).fill('import.invalid'));
    expect(await code({ version: 1, player: { ...player, party: Array(7).fill(torchic()) } })).toBe('import.invalid');
    expect(await code({ version: 9999, player })).toBe('import.unsupported_version');
    expect([await code({ version: 1, player }), saved]).toEqual(['ok', ['1']]);
  });
});
