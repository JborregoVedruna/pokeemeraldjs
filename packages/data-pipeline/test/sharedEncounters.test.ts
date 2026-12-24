import { describe, expect, it } from 'vitest';
import { exclusiveSpecies, isOfVersion, shareSlots, type RawSlot, type RawZone } from '../src/lib/sharedEncounters';

const slot = (species: string, level = 5): RawSlot => ({ species, min_level: level, max_level: level });
const zone = (base_label: string, ...species: string[]): RawZone => ({ map: 'MAP_A', base_label, land_mons: { encounter_rate: 20, mons: species.map((s) => slot(s)) } });
const zones = [zone('sRoute4_FireRed', 'EKANS', 'SPEAROW'), zone('sRoute4_LeafGreen', 'SANDSHREW', 'SPEAROW'), zone('sForest_FireRed', 'KAKUNA'), zone('sForest_LeafGreen', 'METAPOD'), zone('sHill_FireRed', 'METAPOD')];

describe('los exclusivos de Verde Hoja en Rojo Fuego', () => {
  it('exclusivo es quien no sale en ninguna zona de la otra', () => {
    expect(isOfVersion(zones[0]!, 'FireRed')).toBe(true);
    // Metapod sale en otro sitio de Rojo Fuego: no cuenta.
    expect([...exclusiveSpecies(zones, 'FireRed', 'LeafGreen')]).toEqual(['SANDSHREW']);
    expect([...exclusiveSpecies([{}, ...zones], 'LeafGreen', 'FireRed')].sort()).toEqual(['EKANS', 'KAKUNA']);
  });

  it('se reparten el hueco al 50 %, cada uno con su nivel, y los demás salen igual que antes', () => {
    const shared = shareSlots([slot('EKANS', 8), slot('SPEAROW')], [slot('SANDSHREW', 9), slot('SPEAROW')], new Set(['SANDSHREW']), [0, 1], [35, 65]);
    expect(shared).toEqual([{ ...slot('EKANS', 8), weight: 35 }, { ...slot('SANDSHREW', 9), weight: 35 }, { ...slot('SPEAROW'), weight: 130 }]);
    const total = shared.reduce((n, s) => n + s.weight, 0);
    expect(shared[0]!.weight / total).toBeCloseTo(0.175);
    expect(shared[2]!.weight / total).toBeCloseTo(0.65);
  });

  it('sin exclusivos queda como estaba, y un hueco que no existe no sale', () => {
    expect(shareSlots([slot('KAKUNA')], [slot('METAPOD')], new Set(), [0, 7], [20])).toEqual([{ ...slot('KAKUNA'), weight: 20 }]);
    expect(shareSlots([slot('KAKUNA')], [], new Set(['X']), [0], [])).toEqual([{ ...slot('KAKUNA'), weight: 0 }]);
  });
});
