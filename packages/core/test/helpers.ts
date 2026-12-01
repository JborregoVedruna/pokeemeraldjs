import speciesJson from './fixtures/species.json';
import movesJson from './fixtures/moves.json';
import typeChartJson from './fixtures/type_chart.json';
import route101Json from './fixtures/Route101.json';
import {
  DefaultDamageCalculator,
  DefaultPokemonFactory,
  ItemId,
  MapId,
  PlayerState,
  SeededRandom,
  TypeChart,
  WorldMap,
  type BattleCatalog,
  type Direction,
  type Item,
  type Move,
  type PokemonData,
  type RandomSource,
  type Species,
  type TypeChartData,
  type WorldMapData,
} from '../src';

export const SPECIES = new Map((speciesJson as unknown as Species[]).map((s) => [s.id as string, s]));
export const MOVES = new Map((movesJson as unknown as Move[]).map((m) => [m.id as string, m]));
export const TYPE_CHART = new TypeChart(typeChartJson as unknown as TypeChartData);
export const ROUTE_101 = new WorldMap(route101Json as unknown as WorldMapData);

export const POKE_BALL: Item = {
  id: ItemId('poke_ball'), name: 'Poké Ball', pocket: 'poke_balls', price: 200, usage: 'battle',
  effect: { kind: 'poke_ball', catchMultiplier: 1 }, description: '', icon: '',
};
export const POTION: Item = {
  id: ItemId('potion'), name: 'Potion', pocket: 'items', price: 300, usage: 'both',
  effect: { kind: 'heal_hp', amount: 20 }, description: '', icon: '',
};

export const CATALOG: BattleCatalog = {
  species: SPECIES,
  moves: MOVES,
  items: new Map([[POKE_BALL.id as string, POKE_BALL], [POTION.id as string, POTION]]),
  typeChart: TYPE_CHART,
};

export const species = (id: string): Species => {
  const s = SPECIES.get(id);
  if (!s) throw new Error(`Especie ${id} no está en los fixtures`);
  return s;
};

export const move = (id: string): Move => {
  const m = MOVES.get(id);
  if (!m) throw new Error(`Movimiento ${id} no está en los fixtures`);
  return m;
};

/**
 * Aleatoriedad "a mitad de rango": evita críticos, falla los efectos secundarios
 * de baja probabilidad y acierta los movimientos con precisión ≥ 51 %. Determinista.
 */
export class MidRandom implements RandomSource {
  private counter = 0;
  nextInt(maxExclusive: number): number {
    return Math.floor(maxExclusive / 2);
  }
  range(min: number, max: number): number {
    return min + Math.floor((max - min) / 2);
  }
  chance(percent: number): boolean {
    return 50 < percent;
  }
  nextUint32(): number {
    this.counter = (this.counter + 0x9e3779b9) >>> 0;
    return this.counter;
  }
}

const factory = new DefaultPokemonFactory();

/** Crea un Pokémon con IVs 31, naturaleza neutra y los movimientos indicados. */
export const makePokemon = (
  id: string,
  level: number,
  moves?: readonly string[],
  patch: Partial<PokemonData> = {},
): PokemonData => {
  const mon = factory.create(
    {
      species: species(id),
      level,
      moves: MOVES,
      template: {
        speciesId: species(id).id,
        level,
        nature: 'hardy',
        ivs: { hp: 31, attack: 31, defense: 31, speed: 31, spAttack: 31, spDefense: 31 },
        ...(moves ? { moves: moves.map((m) => move(m).id) } : {}),
      },
    },
    new SeededRandom(level * 7 + id.length),
  );
  return { ...mon.toJSON(), ...patch };
};

export const makePlayer = (
  position: { x: number; y: number },
  facing: Direction,
  party: readonly PokemonData[] = [],
  patch: Partial<PlayerState['data']> = {},
): PlayerState =>
  PlayerState.fromJSON({
    name: 'Tester',
    gender: 'male',
    trainerId: 12345,
    location: { mapId: MapId('Route101'), position, facing },
    movementMode: 'walk',
    party,
    boxes: [],
    inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [] },
    money: 3000,
    flags: [],
    vars: {},
    pokedex: { seen: [], caught: [] },
    badges: [],
    repelStepsLeft: 0,
    playTimeMs: 0,
    ...patch,
  });

export const newDamageCalculator = (): DefaultDamageCalculator => new DefaultDamageCalculator();

