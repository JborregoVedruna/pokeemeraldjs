import { describe, expect, it } from 'vitest';
import { frameOf, reachable } from '../../src/heartgold/frame';
import type { Place } from '../../src/heartgold/matrix';
import type { HeartGoldWorld } from '../../src/heartgold/world';

/** Un trozo de 32×32, todo cerrado menos lo que se dibuje: `.` suelo y `>`, `<`, `^`, `v`, un borde (cerrado) que se salta hacia allí; `R`, pared de escalada, y `W`, cascada. */
const worldOf = (...rows: readonly string[]): HeartGoldWorld => {
  const jumps: Readonly<Record<string, number>> = { '>': 56, '<': 57, '^': 58, v: 59, R: 75, W: 19 };
  return {
    matrix: () => ({ headers: null }),
    tile: (_: unknown, x: number, z: number) => ({ blocked: rows[z]?.[x] !== '.', behavior: jumps[rows[z]?.[x] ?? ''] ?? 0 }),
  } as unknown as HeartGoldWorld;
};
const place = { matrix: 'm', column: 0, row: 0, columns: 1, rows: 1 } as unknown as Place;
/** Hasta dónde se llega desde la casilla de arriba a la izquierda. */
const from = (...rows: readonly string[]): string[] => [...reachable(worldOf(...rows), place, [{ x: 0, z: 0 }])].sort();

describe('lo que se alcanza en un mapa de dentro', () => {
  it('por el suelo, sin pasar de las paredes', () => {
    expect(from('..#.', '#.##')).toEqual(['0,0', '1,0', '1,1']);
  });

  it('también lo de detrás de un borde que se salta', () => {
    expect(from('.>..')).toEqual(['0,0', '2,0', '3,0']);
    expect(from('.', 'v', '.')).toEqual(['0,0', '0,2']);
  });

  it('los bordes solo se saltan hacia su lado', () => {
    expect(from('.<.')).toEqual(['0,0']);
    expect(from('.', '^', '.')).toEqual(['0,0']);
  });

  it('las paredes de escalada y las cascadas se cruzan con su movimiento', () => {
    expect(from('.', 'R', 'R', '.')).toContain('0,3');
    expect(from('.W.')).toContain('2,0');
  });

  it('el mapa llega hasta donde se ve desde lo alcanzado', () => {
    const world = worldOf('.>.');
    // Siete casillas a la derecha de la última y cinco por debajo; por arriba y por la izquierda, el borde del trozo.
    expect(frameOf(world, place, reachable(world, place, [{ x: 0, z: 0 }]))).toEqual({ x: 0, z: 0, width: 10, height: 6 });
  });
});
