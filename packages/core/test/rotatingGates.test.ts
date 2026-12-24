import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkRotatingGates, rotateOrientation, type GameConfig } from '../src';

const config = JSON.parse(readFileSync(new URL('../../../packages/pokeemerald/public/data/game_config.json', import.meta.url), 'utf8')) as GameConfig;
const cfg = config.rotatingGates!;
const gates = cfg.puzzles['FortreeCity_Gym']!;
// La T1 de (9, 12) mira al norte (orientación 0): brazos cortos al norte, al este y al sur.
const index = gates.findIndex((g) => g.x === 9 && g.y === 12);
const orientations = gates.map((g) => g.orientation);
const free = (): boolean => false;

describe('Puertas giratorias (rotating_gate.c)', () => {
  it('empujar un brazo hace girar la puerta si nada lo impide', () => {
    expect(checkRotatingGates(cfg, gates, orientations, 'up', 9, 11, free)).toEqual({ kind: 'rotate', gate: index, rotation: 'anticlockwise' });
  });

  it('si el brazo chocaría con una pared al girar, no se puede pasar', () => {
    expect(checkRotatingGates(cfg, gates, orientations, 'up', 9, 11, () => true)).toEqual({ kind: 'blocked' });
  });

  it('donde no hay brazo (la T1 no tiene brazos largos) se pasa sin más', () => {
    expect(checkRotatingGates(cfg, gates, orientations, 'up', 10, 11, free)).toEqual({ kind: 'none' });
  });

  it('las orientaciones dan la vuelta', () => {
    expect(rotateOrientation(0, 'anticlockwise')).toBe(3);
    expect(rotateOrientation(3, 'clockwise')).toBe(0);
  });
});
