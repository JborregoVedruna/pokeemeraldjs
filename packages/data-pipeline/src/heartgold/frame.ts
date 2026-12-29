/**
 * El trozo de cada lugar que se queda en el mapa: los de fuera, enteros (se unen unos con otros); los demás, lo que se
 * pisa y lo que se llega a ver alrededor, porque en DS una habitación pequeña ocupa igualmente 32×32 casillas.
 */
import { LAND_SIZE } from './land';
import { placeHas, type Place } from './matrix';
import type { HeartGoldWorld } from './world';

/** Casillas que se ven a cada lado y arriba y abajo del jugador en la pantalla de GBA (15×10). */
const MARGIN = { x: 7, y: 5 } as const;

/** Hacia dónde se salta cada borde (`metatile_behavior.h`: 56 al este, 57 al oeste, 58 al norte y 59 al sur). */
const JUMPS: Readonly<Record<number, readonly [number, number]>> = { 56: [1, 0], 57: [-1, 0], 58: [0, -1], 59: [0, 1] };
/** Lo que está cerrado pero se cruza con un movimiento: remolino, cascada y pared de escalada. */
const CROSSED: ReadonlySet<number> = new Set([17, 19, 75, 76]);
/** Los cuatro lados de una casilla. */
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Un rectángulo de la matriz, en casillas. */
export interface Frame {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly height: number;
}

/** ¿Es de los de fuera, los que comparten la matriz grande? */
export const isOutside = (world: HeartGoldWorld, place: Place): boolean => world.matrix(place.matrix).headers !== null;

/**
 * Las casillas de `place` a las que se llega andando desde `from` (sus salidas y su gente), como `x,z`. En DS lo de fuera de las paredes también está
 * abierto, aunque no haya suelo. Al otro lado de un borde también se llega (se salta), y al de una cascada o una pared de escalada.
 */
export const reachable = (world: HeartGoldWorld, place: Place, from: readonly { readonly x: number; readonly z: number }[]): ReadonlySet<string> => {
  const matrix = world.matrix(place.matrix);
  const seen = new Set<string>();
  const queue = from.flatMap(({ x, z }) => [[x, z], [x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]] as const).filter(([x, z]) => placeHas(place, x, z));
  const starts = new Set(from.map(({ x, z }) => `${x},${z}`));
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [x, z] = next;
    const key = `${x},${z}`;
    if (seen.has(key) || !placeHas(place, x, z)) continue;
    // Lo cerrado corta el paso, menos la salida de la que se parte y lo que se cruza con un movimiento.
    const tile = world.tile(matrix, x, z);
    if (tile?.blocked !== false && !starts.has(key) && !CROSSED.has(tile?.behavior ?? 0)) continue;
    seen.add(key);
    for (const [dx, dz] of AROUND) {
      queue.push([x + dx, z + dz]);
      // Si al lado hay un borde que se salta hacia allí, se cae en la casilla de detrás.
      const jump = JUMPS[world.tile(matrix, x + dx, z + dz)?.behavior ?? 0];
      if (jump && jump[0] === dx && jump[1] === dz) queue.push([x + dx * 2, z + dz * 2]);
    }
  }
  return seen;
};

/** El trozo de `place` que ocupa su mapa: los de fuera, entero; los demás, hasta donde se ve desde lo que se pisa (`open`). */
export const frameOf = (world: HeartGoldWorld, place: Place, open: ReadonlySet<string>): Frame => {
  const all = { x: place.column * LAND_SIZE, z: place.row * LAND_SIZE, width: place.columns * LAND_SIZE, height: place.rows * LAND_SIZE };
  if (isOutside(world, place) || open.size === 0) return all;
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const key of open) {
    const [x, z] = key.split(',').map(Number) as [number, number];
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, z), Math.max(right, x), Math.max(bottom, z)];
  }
  const [x, z] = [Math.max(all.x, left - MARGIN.x), Math.max(all.z, top - MARGIN.y)];
  return { x, z, width: Math.min(all.x + all.width, right + MARGIN.x + 1) - x, height: Math.min(all.z + all.height, bottom + MARGIN.y + 1) - z };
};
