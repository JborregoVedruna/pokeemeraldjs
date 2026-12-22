import { describe, expect, it } from 'vitest';
import { roamerMove, roamerToOtherSet, type RoamersConfig } from '../src';

// FASE 22 tanda 4: los errantes de roamer.c.
const CONFIG: RoamersConfig = {
  species: ['latias', 'latios'], level: 40, encounterOdds: 4, otherSetOdds: 16, max: 1,
  locationSets: [['A', 'B', 'C'], ['B', 'A', 'C'], ['C', 'A', 'B']],
};
const fixed = (...values: number[]) => {
  let i = 0;
  return { nextInt: (n: number) => (values[i++] ?? 0) % n, range: (a: number) => a, chance: () => false, nextUint32: () => 0 };
};

describe('errantes (roamer.c)', () => {
  it('RoamerMoveToOtherLocationSet nunca se queda en la misma ruta', () => {
    expect(roamerToOtherSet('A', CONFIG, fixed(0, 0, 1))).toBe('B');
  });
  it('RoamerMove va a una vecina de su juego, sin repetir la de hace dos mapas', () => {
    // 1 (no salta de juego), y luego elige entre B y C sin C (hace dos mapas).
    expect(roamerMove('A', CONFIG, 'C', fixed(1, 0))).toBe('B');
  });
  it('1 de cada 16 salta a otro juego de rutas', () => {
    expect(roamerMove('A', CONFIG, null, fixed(0, 2))).toBe('C');
  });
});
