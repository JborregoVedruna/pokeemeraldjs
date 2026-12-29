import { describe, expect, it } from 'vitest';
import { platformStates, spun, type Platform } from '../../src/heartgold/platforms';

/** Una plataforma ancha con el botón de girar en (0, 0). */
const wide: Platform = { model: 1, x: 0, z: 0, turn: 0, shape: 0 };
const inside = (x0: number, z0: number, x1: number, z1: number) => (x: number, z: number): boolean => x >= x0 && x <= x1 && z >= z0 && z <= z1;

describe('las plataformas de Endrino', () => {
  it('una casilla gira en el sentido de las agujas del reloj', () => {
    expect([0, 1, 2, 3].map((turn) => spun([1, 0], turn))).toEqual([[1, 0], [0, 1], [-1, 0], [0, -1]]);
  });

  it('sin sitio no se mueve: choca y se queda donde está', () => {
    const [only, ...more] = platformStates(wide, () => false);
    expect(more).toEqual([]);
    expect(only?.floor).toHaveLength(18);
    expect(only?.floor[0]).toEqual([-1, -1]);
    expect(only?.moves).toEqual([
      { button: [1, 0], to: 0, path: [], quarters: 0, bumps: true },
      { button: [-1, 0], to: 0, path: [], quarters: 0, bumps: true },
      { button: [0, 0], to: 0, path: [], quarters: 0, bumps: true },
    ]);
  });

  it('va de lado lo que mide de ancho, y vuelve por el mismo sitio', () => {
    const states = platformStates(wide, inside(-2, -2, 7, 4));
    expect(states.map(({ x, z, turn }) => [x, z, turn])).toEqual([[0, 0, 0], [5, 0, 0]]);
    expect(states[0]?.moves[0]).toEqual({ button: [1, 0], to: 1, path: [[5, 0]], quarters: 0, bumps: false });
    expect(states[1]?.moves[1]).toMatchObject({ to: 0, path: [[-5, 0]], bumps: false });
  });

  it('si topa a medio camino, vuelve a donde estaba', () => {
    const [state] = platformStates(wide, inside(-2, -2, 5, 4));
    expect(state?.moves[0]).toEqual({ button: [1, 0], to: 0, path: [[3, 0], [0, 0]], quarters: 0, bumps: true });
  });

  it('con sitio de sobra gira un cuarto de vuelta, y si algo le estorba a medias, vuelve', () => {
    // Un corral de 13×13 con el botón en el centro: gira pero no cabe yéndose de lado.
    const pen = inside(-6, -6, 6, 6);
    const turns = platformStates(wide, pen).filter(({ x, z }) => x === 0 && z === 0).map(({ turn }) => turn);
    expect(turns).toEqual([0, 1, 2, 3]);
    // Con una piedra en lo que barre, no llega.
    const [state] = platformStates(wide, (x, z) => pen(x, z) && !(x === -4 && z === 0));
    const turn = state?.moves[2];
    expect(turn?.bumps).toBe(true);
    expect(turn?.to).toBe(0);
    expect(turn?.quarters).toBeGreaterThan(0);
    expect(turn?.quarters).toBeLessThan(1);
  });

  it('la estrecha ocupa menos de lado', () => {
    const states = platformStates({ ...wide, shape: 1 }, inside(-2, -2, 5, 5));
    expect(states.map(({ x }) => x)).toEqual([0, 4]);
  });
});
