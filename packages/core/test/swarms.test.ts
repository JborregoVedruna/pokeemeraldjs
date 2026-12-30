import { describe, expect, it } from 'vitest';
import {
  encounterTime, letterPersonality, SeededRandom, sizeInTenths, todaysSwarm, unownLetter, wildLetters, withSwarm,
  type EncounterTable, type GameConfig, type LetterWildsConfig, type SwarmsConfig,
} from '../src';
import { makePlayer } from './helpers';

const SWARMS: SwarmsConfig = {
  flag: 'SWARMS', variable: 'PLACE',
  places: [{ mapId: 'Route', method: 'land', section: 'S1', species: 'ditto' }, { mapId: 'Lake', method: 'fishing', section: 'S2', species: 'squirtle' }],
};
const player = (flags: readonly string[], place = 0) => makePlayer({ x: 1, y: 1 }, 'down', [], { flags: [...flags] }).setVar('PLACE', place);
const table = (method: EncounterTable['method']): EncounterTable => ({
  method, rate: 10, slots: ['pidgey', 'rattata'].map((speciesId) => ({ speciesId, minLevel: 2, maxLevel: 4, weight: 50 })), broadcasts: { swarm: { 0: 'ditto' } },
}) as unknown as EncounterTable;

describe('las apariciones masivas', () => {
  it('no hay hasta que empiezan, y cada día son en un sitio', () => {
    expect(todaysSwarm(undefined, player(['SWARMS']))).toBeNull();
    expect(todaysSwarm(SWARMS, player([]))).toBeNull();
    expect([0, 1, 2].map((n) => todaysSwarm(SWARMS, player(['SWARMS'], n))?.mapId)).toEqual(['Route', 'Lake', 'Route']);
    expect(todaysSwarm({ ...SWARMS, places: [] }, player(['SWARMS']))).toBeNull();
  });

  it('solo cambian la tabla de su mapa y de su forma de encontrarlos', () => {
    const [route, lake] = SWARMS.places as [SwarmsConfig['places'][number], SwarmsConfig['places'][number]];
    const first = (t: EncounterTable | undefined) => String(t?.slots[0]?.speciesId);
    expect(first(withSwarm(table('land'), 'Route', route))).toBe('ditto');
    expect(first(withSwarm(table('water'), 'Route', route))).toBe('pidgey');
    expect(first(withSwarm(table('land'), 'Lake', route))).toBe('pidgey');
    expect(first(withSwarm(table('fishing_good'), 'Lake', lake))).toBe('ditto');
    expect([first(withSwarm(table('land'), 'Route', null)), withSwarm(undefined, 'Route', route)]).toEqual(['pidgey', undefined]);
  });

  it('van con la hora de los encuentros, si el juego las tiene', () => {
    const config = { features: { 'encounters.byTime': true }, swarms: SWARMS } as unknown as GameConfig;
    expect(encounterTime(config, 'day', player(['SWARMS'], 1))?.swarm?.mapId).toBe('Lake');
    expect(encounterTime(config, 'day')).not.toHaveProperty('swarm');
    expect(encounterTime({ ...config, swarms: undefined } as unknown as GameConfig, 'day', player([]))).not.toHaveProperty('swarm');
  });
});

describe('las letras de los Unown', () => {
  const LETTERS: LetterWildsConfig = { groups: [{ flag: 'ONE', letters: [0, 1, 2] }, { flag: 'TWO', letters: [25] }], maps: { Hall: [26, 27] }, song: 'signal' };

  it('salen las que se han soltado; en un mapa suyo, solo las de allí', () => {
    expect(wildLetters(LETTERS, player([]), 'Cave')).toEqual([]);
    expect(wildLetters(LETTERS, player(['ONE', 'TWO']), 'Cave')).toEqual([0, 1, 2, 25]);
    expect(wildLetters(LETTERS, player(['ONE']), 'Hall')).toEqual([26, 27]);
  });

  it('la personalidad da siempre una de las pedidas, y se llega a todas', () => {
    const random = new SeededRandom(4);
    const all = Array.from({ length: 28 }, (_, i) => i);
    const seen = new Set(Array.from({ length: 400 }, () => unownLetter(letterPersonality(all, null, random))));
    expect(seen.size).toBe(28);
    for (const letter of all) expect(unownLetter(letterPersonality([letter], null, random))).toBe(letter);
  });

  it('con su canción, la mitad de las veces sale una que falta', () => {
    const random = new SeededRandom(9);
    const fresh = Array.from({ length: 400 }, () => unownLetter(letterPersonality([0, 1, 2, 3], [0, 1, 2], random))).filter((letter) => letter === 3).length;
    // La mitad fijas y, de la otra mitad, una de cada cuatro.
    expect(fresh / 400).toBeGreaterThan(0.52);
    expect(fresh / 400).toBeLessThan(0.73);
    // Si no falta ninguna, cualquiera.
    expect([0, 1]).toContain(unownLetter(letterPersonality([0, 1], [0, 1], random)));
  });
});

it('un tamaño en décimas de pulgada', () => {
  // 90 cm son 35,4 pulgadas; 25,4 mm, una justa.
  expect([sizeInTenths(900), sizeInTenths(254), sizeInTenths(0)]).toEqual([354, 100, 0]);
});
