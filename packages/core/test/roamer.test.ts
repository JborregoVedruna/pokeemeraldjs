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

import { MapId as MapIdOf, PlayerState as PlayerStateOf, updateGymLeaderRematch, type RematchConfig } from '../src';

describe('revanchas de los líderes (UpdateGymLeaderRematch)', () => {
  const player = (flags: string[]): PlayerStateOf =>
    PlayerStateOf.fromJSON({
      name: 'Ana', gender: 'male', trainerId: 1, location: { mapId: MapIdOf('Test'), position: { x: 0, y: 0 }, facing: 'down' },
      movementMode: 'walk', party: [], boxes: [], inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [] },
      money: 0, flags, vars: {}, pokedex: { seen: [], caught: [] }, badges: [], repelStepsLeft: 0, playTimeMs: 0,
    });
  const config: RematchConfig = {
    entries: [{ trainers: ['TRAINER_A_1', 'TRAINER_A_2', 'TRAINER_A_3'], mapId: 'X', mapSec: null }, { trainers: ['TRAINER_B_1', 'TRAINER_B_2'], mapId: 'Y', mapSec: null }],
    specialStart: 0, badgeCount: 5, stepMax: 255, chancePercent: 31,
    gymLeaders: { gameClearFlag: 'CLEAR', chance: 30, afterFlag: 'AFTER', after: ['TRAINER_A_1', 'TRAINER_B_1'], afterMax: 5, before: ['TRAINER_A_1'], beforeMax: 1, wildEvery: 60, trainerEvery: 20 },
  };
  it('sin terminar el juego no pasa nada', () => {
    const p = player(['FLAG_DEFEATED_TRAINER_A_1']);
    expect(updateGymLeaderRematch(p, config, () => 0)).toBe(p);
  });
  it('el líder vencido que va por el equipo más bajo pasa a querer ese equipo', () => {
    // A vencido una vez (siguiente: 1); B vencido dos (siguiente: 2) → el más bajo es A.
    const p = updateGymLeaderRematch(player(['CLEAR', 'AFTER', 'FLAG_DEFEATED_TRAINER_A_1', 'FLAG_DEFEATED_TRAINER_B_1', 'FLAG_DEFEATED_TRAINER_B_2']), config, () => 0);
    expect(p.data.rematch?.wants).toEqual({ TRAINER_A_1: 1 });
  });
  it('antes de la Nueva Malvalona solo hasta el primer equipo de revancha', () => {
    const p = updateGymLeaderRematch(player(['CLEAR', 'FLAG_DEFEATED_TRAINER_A_1', 'FLAG_DEFEATED_TRAINER_A_2']), config, () => 0);
    expect(p.data.rematch?.wants ?? {}).toEqual({});
  });
  it('con más de 30 en la tirada no pasa nada', () => {
    const p = player(['CLEAR', 'FLAG_DEFEATED_TRAINER_A_1']);
    expect(updateGymLeaderRematch(p, config, (n) => (n === 100 ? 31 : 0))).toBe(p);
  });
});
