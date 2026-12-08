import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BREEDING_RULES,
  EMPTY_DAYCARE,
  ItemId,
  PARENTS,
  SeededRandom,
  compatibility,
  createDaycareEgg,
  daycareCost,
  daycareStep,
  depositInDaycare,
  eggCycleStep,
  eggSpeciesOf,
  hatchEgg,
  levelsGained,
  withdrawFromDaycare,
  type BreedingCatalog,
  type DaycareSlot,
  type Item,
  type PokemonData,
  type RandomSource,
} from '../src';
import { MOVES, SPECIES, makePokemon } from './helpers';

const item = (id: string, holdEffect?: string): Item => ({
  id: ItemId(id), name: id, pocket: 'items', price: 0, usage: 'none', effect: { kind: 'none' }, description: '', icon: '',
  ...(holdEffect ? { holdEffect } : {}),
});
const CATALOG: BreedingCatalog = {
  species: SPECIES,
  moves: MOVES,
  items: new Map([
    ['everstone', item('everstone', 'prevent_evolve')],
    ['destiny_knot', item('destiny_knot', 'destiny_knot')],
    ['light_ball', item('light_ball', 'light_ball')],
  ]),
};

/** Aleatoriedad fija: nextInt devuelve siempre 0 (las tiradas "salen"). */
class ZeroRandom implements RandomSource {
  nextInt(): number { return 0; }
  range(min: number): number { return min; }
  chance(): boolean { return true; }
  nextUint32(): number { return 0x12345678; }
  shuffle<T>(items: readonly T[]): T[] { return [...items]; }
  pick<T>(items: readonly T[]): T { return items[0] as T; }
}

const ME = { name: 'BRENDAN', id: 1234 };
const OTHER = { name: 'WALLY', id: 9999 };
// Zigzagoon (genderRatio 127): personalidad con byte bajo 0 = hembra, 255 = macho.
const female = (id: string, level = 10, patch: Partial<PokemonData> = {}): PokemonData => makePokemon(id, level, undefined, { personality: 0x100, originalTrainer: ME, ...patch });
const male = (id: string, level = 10, patch: Partial<PokemonData> = {}): PokemonData => makePokemon(id, level, undefined, { personality: 0x1ff, originalTrainer: OTHER, ...patch });
const slots = (...mons: PokemonData[]): DaycareSlot[] => mons.map((mon) => ({ mon, steps: 0 }));

describe('Guardería: compatibilidad (GetDaycareCompatibilityScore)', () => {
  it('misma especie de distinto entrenador se lleva muy bien; del mismo, bien', () => {
    expect(compatibility(slots(female('zigzagoon'), male('zigzagoon')), CATALOG)).toBe(PARENTS.max);
    expect(compatibility(slots(female('zigzagoon'), male('zigzagoon', 10, { originalTrainer: ME })), CATALOG)).toBe(PARENTS.medium);
  });
  it('mismo sexo, sin grupo en común o sin huevos descubiertos: incompatibles', () => {
    expect(compatibility(slots(male('zigzagoon'), male('zigzagoon')), CATALOG)).toBe(PARENTS.incompatible);
    expect(compatibility(slots(female('zigzagoon'), male('pichu')), CATALOG)).toBe(PARENTS.incompatible);
  });
  it('con Ditto: del mismo entrenador, poco; de otro, normal', () => {
    expect(compatibility(slots(female('zigzagoon'), makePokemon('ditto', 10, undefined, { originalTrainer: ME })), CATALOG)).toBe(PARENTS.low);
    expect(compatibility(slots(female('zigzagoon'), makePokemon('ditto', 10, undefined, { originalTrainer: OTHER })), CATALOG)).toBe(PARENTS.medium);
  });
});

describe('Guardería: dejar, pasos y recoger', () => {
  it('cada paso es un punto de experiencia; recoger cuesta 100 + 100 por nivel ganado', () => {
    let daycare = depositInDaycare(EMPTY_DAYCARE, female('zigzagoon', 5), CATALOG);
    for (let i = 0; i < 2000; i++) daycare = daycareStep(daycare, false, false, CATALOG, new ZeroRandom()).daycare;
    const slot = daycare.slots[0]!;
    expect(slot.steps).toBe(2000);
    const gained = levelsGained(slot, CATALOG);
    expect(gained).toBeGreaterThan(0);
    expect(daycareCost(slot, CATALOG)).toBe(100 + 100 * gained);
    const taken = withdrawFromDaycare(daycare, 0, CATALOG)!;
    expect(taken.mon.level).toBe(5 + gained);
    expect(taken.mon.stats.hp).toBeGreaterThan(slot.mon.stats.hp);
    expect(taken.daycare.slots.length).toBe(0);
  });

  it('con dos compatibles, cada 256 pasos del segundo puede aparecer un huevo', () => {
    let daycare = depositInDaycare(depositInDaycare(EMPTY_DAYCARE, female('zigzagoon'), CATALOG), male('zigzagoon'), CATALOG);
    let triggeredAt = -1;
    for (let i = 1; i <= 300 && triggeredAt < 0; i++) {
      const step = daycareStep(daycare, false, false, CATALOG, new ZeroRandom());
      daycare = step.daycare;
      if (step.eggTriggered) triggeredAt = i;
    }
    expect(triggeredAt).toBe(255);
  });
});

describe('Crianza: el huevo (_GiveEggFromDaycare)', () => {
  it('la especie es la primera de la línea de la madre y nace como huevo a nivel 1', () => {
    expect(eggSpeciesOf('raichu', CATALOG)).toBe('pichu');
    expect(eggSpeciesOf('combusken', CATALOG)).toBe('torchic');
    const egg = createDaycareEgg(slots(female('combusken', 20), makePokemon('ditto', 20, undefined, { originalTrainer: OTHER })), ME, CATALOG, new SeededRandom(7))!;
    expect(egg.speciesId).toBe('torchic');
    expect(egg.isEgg).toBe(true);
    expect(egg.level).toBe(DEFAULT_BREEDING_RULES.hatchLevel);
    expect(egg.friendship).toBe(SPECIES.get('torchic')!.eggCycles);
    expect(egg.originalTrainer).toEqual(ME);
  });

  it('la Piedra Eterna pasa la naturaleza; el Lazo Destino pasa 5 IV', () => {
    const mother = female('zigzagoon', 10, { nature: 'modest', heldItemId: 'everstone', ivs: { hp: 31, attack: 31, defense: 31, speed: 31, spAttack: 31, spDefense: 31 } });
    const father = male('zigzagoon', 10, { heldItemId: 'destiny_knot', ivs: { hp: 31, attack: 31, defense: 31, speed: 31, spAttack: 31, spDefense: 31 } });
    const egg = createDaycareEgg(slots(mother, father), ME, CATALOG, new SeededRandom(3))!;
    expect(egg.nature).toBe('modest');
    expect(Object.values(egg.ivs).filter((v) => v === 31).length).toBeGreaterThan(4);
  });

  it('Pichu nace con Placaje Eléctrico si un padre lleva Bola Luminosa', () => {
    const mother = female('pikachu', 30, { heldItemId: 'light_ball' });
    const egg = createDaycareEgg(slots(mother, male('pikachu', 30)), ME, CATALOG, new SeededRandom(5))!;
    expect(egg.speciesId).toBe('pichu');
    expect(egg.moves.some((m) => m.moveId === 'volt_tackle')).toBe(true);
  });

  it('los huevos pierden un ciclo cada 128 pasos (dos con Cuerpo Llama) y eclosionan al acabar', () => {
    const egg = { ...createDaycareEgg(slots(female('zigzagoon'), male('zigzagoon')), ME, CATALOG, new SeededRandom(1))!, friendship: 1 };
    let party: readonly PokemonData[] = [makePokemon('zigzagoon', 10), egg];
    let counter = 0;
    let hatchIndex: number | null = null;
    for (let i = 0; i < 128 * 3 && hatchIndex === null; i++) {
      const step = eggCycleStep(counter, party);
      counter = step.stepCounter;
      party = step.party;
      hatchIndex = step.hatchIndex;
    }
    expect(hatchIndex).toBe(1);
    expect(party[1]?.friendship).toBe(0);
    const withFlameBody = eggCycleStep(127, [makePokemon('slugma', 20, undefined, { abilityId: 'flame_body' as never }), { ...egg, friendship: 10 }]);
    expect(withFlameBody.party[1]?.friendship).toBe(8);
    const hatched = hatchEgg(party[1]!, ME, 'MAPSEC_ROUTE_117');
    expect(hatched.isEgg).toBe(false);
    expect(hatched.friendship).toBe(120);
    expect(hatched.met).toEqual({ level: 0, mapSection: 'MAPSEC_ROUTE_117' });
  });
});
