import { describe, expect, it } from 'vitest';
import {
  factoryFixedIv, factoryMonId, generateOpponentMons, generateRentals, monsByIndex, moveBattleStyle, mostCommonType,
  opponentBattleStyle, pastRentalsRank,
} from '../src/domain/frontier/Factory';
import type { FrontierMonData } from '../src/domain/frontier/Frontier';

// FASE 23, tanda 6: la Fábrica Batalla (battle_factory.c).

const cfg = {
  functions: {}, data: {},
  rentalRanges: [[110, 199], [162, 266], [267, 371], [372, 467], [468, 563], [564, 659], [660, 755], [372, 849], [372, 467], [468, 563], [564, 659], [660, 755], [372, 881], [372, 881], [372, 881], [372, 881]],
  fixedIvs: [[3, 6], [6, 9], [9, 12], [12, 15], [15, 18], [21, 31], [31, 31], [31, 31]],
  styles: ['NONE', 'PREPARATION', 'SLOW_STEADY', 'ENDURANCE', 'HIGH_RISK', 'WEAKENING', 'UNPREDICTABLE', 'WEATHER'],
  effectStyles: { haze: 3, ohko: 4, confuse: 2 },
  requiredMoveCounts: [3, 3, 3, 2, 2, 2, 2],
  types: ['none', 'normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel', 'mystery', 'fire', 'water', 'grass'],
  pastRentalRanks: [15, 22, 29, 36, 43],
};

const mon = (index: number, speciesId: string, heldItemId?: string): FrontierMonData => ({ index, speciesId, ...(heldItemId ? { heldItemId } : {}), moves: [], evs: {}, nature: 'hardy', ball: 'poke' });

describe('Fábrica Batalla: rangos e IV', () => {
  it('GetFactoryMonId: el rango del desafío (el mejor, el siguiente; desde el 7, siempre el 7; abierto, +8)', () => {
    expect(factoryMonId(cfg, true, 0, false, () => 0)).toBe(110);
    expect(factoryMonId(cfg, true, 0, true, () => 0)).toBe(162);
    expect(factoryMonId(cfg, true, 12, false, (n) => n - 1)).toBe(849);
    expect(factoryMonId(cfg, false, 0, false, () => 0)).toBe(372);
  });

  it('IV fijos, el del último combate y el tope de la tabla; rango de alquileres por cambios', () => {
    expect(factoryFixedIv(cfg, 0, false)).toBe(3);
    expect(factoryFixedIv(cfg, 0, true)).toBe(6);
    expect(factoryFixedIv(cfg, 20, false)).toBe(31);
    expect(pastRentalsRank(cfg, 0)).toBe(0);
    expect(pastRentalsRank(cfg, 22)).toBe(2);
    expect(pastRentalsRank(cfg, 99)).toBe(5);
  });
});

describe('Fábrica Batalla: alquileres y rival', () => {
  const byIndex = monsByIndex({ a: mon(0, 'pikachu', 'leftovers'), b: mon(1, 'pikachu'), c: mon(2, 'pikachu'), d: mon(3, 'eevee', 'leftovers'), e: mon(4, 'unown'), f: mon(5, 'mew'), g: mon(6, 'onix'), h: mon(7, 'zubat'), i: mon(8, 'abra') });

  it('seis sin repetir ficha, una especie como mucho dos veces, sin objetos repetidos y sin Unown', () => {
    let n = 0;
    const ids = generateRentals(() => n++ % 9, byIndex, 6, true);
    const species = ids.map((id) => byIndex[id]?.[1].speciesId);
    expect(new Set(ids).size).toBe(6);
    expect(species.filter((s) => s === 'pikachu').length).toBeLessThanOrEqual(2);
    expect(species).not.toContain('unown');
    expect(species).not.toContain('eevee');
  });

  it('el rival: sin las especies de los alquileres, ni repetidas, ni por encima del tope', () => {
    let n = 0;
    const ids = generateOpponentMons(() => n++ % 9, byIndex, ['mew'], 7);
    const species = ids.map((id) => byIndex[id]?.[1].speciesId);
    expect(species).not.toContain('mew');
    expect(species).not.toContain('abra');
    expect(new Set(species).size).toBe(3);
  });
});

describe('Fábrica Batalla: pistas del rival', () => {
  it('el tipo más común (dos tipos por Pokémon); empate arriba = ninguno', () => {
    expect(mostCommonType([['water'], ['water', 'ground'], ['grass']], cfg.types)).toBe(cfg.types.indexOf('water'));
    expect(mostCommonType([['water'], ['fire'], ['grass']], cfg.types)).toBe(cfg.types.length);
  });

  it('el estilo de cada movimiento y el del rival (más de dos estilos: de todo)', () => {
    expect(moveBattleStyle(cfg, { effect: 'haze', accuracy: 0 })).toBe(3);
    expect(moveBattleStyle(cfg, { effect: 'hit', accuracy: 90, recharge: true })).toBe(4);
    expect(moveBattleStyle(cfg, { effect: 'recoil', accuracy: 100, recoil: 33 })).toBe(4);
    expect(moveBattleStyle(cfg, { effect: 'non_volatile_status', accuracy: 90, status: true })).toBe(2);
    expect(moveBattleStyle(cfg, { effect: 'hit', accuracy: 100 })).toBe(0);
    expect(opponentBattleStyle(cfg, [4, 4, 0, 0])).toBe(4);
    expect(opponentBattleStyle(cfg, [4, 4, 5, 5, 6, 6])).toBe(cfg.styles.length);
    expect(opponentBattleStyle(cfg, [1, 1])).toBe(0);
  });
});
