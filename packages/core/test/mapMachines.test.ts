import { describe, expect, it } from 'vitest';
import { machinePlace, parseMovementStep, rideAt, ridePath, tilesWithMachines, type MapMachine, type MapTile } from '../src';

const box = { image: 'machines/x.png', width: 16, height: 16 };
/** Un montacargas de dos sitios: en el primero abre (1,0) y cierra (2,0); en el segundo, al revés. */
const lift: MapMachine = {
  variable: 'VAR_LIFT', ...box,
  places: [
    { x: 0, y: 0, opens: [[1, 0]], closes: [[2, 0], [9, 9]], rides: [{ at: [1, 0], to: 1, when: { variable: 'VAR_KEY', value: 2 } }, { at: [0, 0], to: 1 }] },
    { x: 0, y: 0, opens: [[2, 0]], closes: [[1, 0]] },
  ],
};
const tile = (collision: number, elevation: number): MapTile => ({ collision, elevation, behavior: 'normal' }) as MapTile;
const vars = (values: Record<string, number>) => (name: string): number => values[name] ?? 0;

describe('las máquinas de un mapa', () => {
  it('cada una está donde dice su variable', () => {
    expect(machinePlace(lift, vars({ VAR_LIFT: 1 }))).toBe(lift.places[1]);
    expect(machinePlace(lift, vars({ VAR_LIFT: 7 }))).toBeUndefined();
  });

  it('abre y cierra casillas según dónde esté, y lo abierto queda a la altura del suelo', () => {
    const tiles = [tile(0, 3), tile(1, 0), tile(0, 4)];
    expect(tilesWithMachines(tiles, 3, [lift], vars({}))).toEqual([tile(0, 3), tile(0, 3), tile(1, 4)]);
    expect(tilesWithMachines(tiles, 3, [lift], vars({ VAR_LIFT: 1 }))).toEqual([tile(0, 3), tile(1, 0), tile(0, 4)]);
    expect(tilesWithMachines(tiles, 3, [lift], vars({ VAR_LIFT: 5 }))).toEqual(tiles);
    // Lo que abre una gana a lo que cierra otra.
    const wall: MapMachine = { variable: 'VAR_WALL', ...box, places: [{ x: 0, y: 0, closes: [[1, 0]] }] };
    expect(tilesWithMachines(tiles, 3, [lift, wall], vars({}))[1]?.collision).toBe(0);
  });

  it('el viaje sale de la casilla que se pisa, si el interruptor lo deja', () => {
    expect(rideAt([lift], { x: 0, y: 0 }, vars({}))).toEqual({ machine: 0, ride: { at: [0, 0], to: 1 } });
    expect(rideAt([lift], { x: 1, y: 0 }, vars({}))).toBeNull();
    expect(rideAt([lift], { x: 1, y: 0 }, vars({ VAR_KEY: 2 }))?.ride.to).toBe(1);
    expect(rideAt([lift], { x: 0, y: 0 }, vars({ VAR_LIFT: 1 }))).toBeNull();
  });

  it('el camino pasa por un punto cada fotograma', () => {
    expect(ridePath({ at: [0, 0], to: 0, path: [[4, 0], [4, -2]], speed: 2 })).toEqual([[2, 0], [4, 0], [4, -2]]);
    expect(ridePath({ at: [0, 0], to: 0, path: [[2, 0], [0, 0]] })).toEqual([[1, 0], [2, 0], [1, 0], [0, 0]]);
    expect(ridePath({ at: [0, 0], to: 0 })).toEqual([]);
  });

  it('un movimiento cambia a alguien de aspecto', () => {
    expect(parseMovementStep('transform_itako_')).toEqual({ kind: 'transform', graphicsId: 'itako_' });
  });
});
