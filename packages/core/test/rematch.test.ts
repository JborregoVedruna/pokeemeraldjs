import { describe, expect, it } from 'vitest';
import {
  clearRematchWant,
  isReadyForRematch,
  matchCallFlag,
  rematchTrainerFor,
  requestRematch,
  shouldTryRematchBattle,
  stepRematchCounter,
  trainerFlag,
  updateRandomRematches,
  type RematchConfig,
} from '../src';
import { makePlayer } from './helpers';

// FASE 15, tanda 6: revanchas de entrenadores (gRematchTable, trainerRematches, Match Call).

const CONFIG: RematchConfig = {
  entries: [
    { trainers: ['TRAINER_HALEY_1', 'TRAINER_HALEY_2', 'TRAINER_HALEY_3'], mapId: 'Route104', mapSec: 'MAPSEC_ROUTE_104' },
    { trainers: ['TRAINER_WALLY_VR_1', 'TRAINER_WALLY_VR_2'], mapId: 'VictoryRoad', mapSec: null },
  ],
  specialStart: 1,
  badgeCount: 5,
  stepMax: 255,
  chancePercent: 31,
};
const BADGES = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'];

const player = (flags: string[]) => makePlayer({ x: 1, y: 1 }, 'down', [], { flags });

describe('revanchas', () => {
  it('el contador de pasos solo cuenta con 5 medallas y se queda en 255', () => {
    let p = player(['B1']);
    expect(stepRematchCounter(p, CONFIG, BADGES).data.rematch).toBeUndefined();
    p = player(BADGES.slice(0, 5));
    for (let i = 0; i < 300; i++) p = stepRematchCounter(p, CONFIG, BADGES);
    expect(p.data.rematch?.steps).toBe(255);
  });

  it('al entrar en su mapa, un registrado puede querer revancha (31 %) y el contador vuelve a 0', () => {
    let p = player([...BADGES.slice(0, 5), matchCallFlag('TRAINER_HALEY_1'), trainerFlag('TRAINER_HALEY_1')]);
    for (let i = 0; i < 255; i++) p = stepRematchCounter(p, CONFIG, BADGES);
    // Tirada de 31 o más: no.
    expect(updateRandomRematches(p, CONFIG, BADGES, 'Route104', () => 31).data.rematch?.wants).toEqual({});
    // Tirada de 30: sí, con el siguiente equipo (HALEY_2).
    const after = updateRandomRematches(p, CONFIG, BADGES, 'Route104', () => 30);
    expect(after.data.rematch).toEqual({ wants: { TRAINER_HALEY_1: 1 }, steps: 0 });
    expect(isReadyForRematch(after, CONFIG, 'TRAINER_HALEY_1')).toBe(true);
    expect(shouldTryRematchBattle(after, CONFIG, 'TRAINER_HALEY_1')).toBe(true);
    expect(rematchTrainerFor(after, CONFIG, 'TRAINER_HALEY_1')).toBe('TRAINER_HALEY_2');
    // En otro mapa, o sin registrar, nada.
    expect(updateRandomRematches(p, CONFIG, BADGES, 'Route105', () => 0).data.rematch?.wants).toEqual({});
  });

  it('tras la revancha ya no la quiere; la siguiente es contra el equipo que falta', () => {
    let p = player([...BADGES.slice(0, 5), trainerFlag('TRAINER_HALEY_1')]);
    p = requestRematch(p, CONFIG, 'TRAINER_HALEY_1');
    expect(rematchTrainerFor(p, CONFIG, 'TRAINER_HALEY_1')).toBe('TRAINER_HALEY_2');
    p = clearRematchWant(p.setFlag(trainerFlag('TRAINER_HALEY_2')), CONFIG, 'TRAINER_HALEY_2');
    expect(isReadyForRematch(p, CONFIG, 'TRAINER_HALEY_1')).toBe(false);
    // WasSecondRematchWon: ya vencido en la segunda, el script sigue yendo a la revancha (que no lucha si no la quiere).
    expect(shouldTryRematchBattle(p, CONFIG, 'TRAINER_HALEY_1')).toBe(true);
    expect(rematchTrainerFor(p, CONFIG, 'TRAINER_HALEY_1')).toBe('TRAINER_HALEY_3');
  });

  it('sin haberle vencido, el MATCH CALL no le hace querer revancha', () => {
    const p = requestRematch(player([]), CONFIG, 'TRAINER_HALEY_1');
    expect(isReadyForRematch(p, CONFIG, 'TRAINER_HALEY_1')).toBe(false);
  });
});
