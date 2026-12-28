/**
 * El trozo de cada lugar que se queda en el mapa: los de fuera, enteros (se unen unos con otros); los demás, lo que se
 * pisa y lo que se llega a ver alrededor, porque en DS una habitación pequeña ocupa igualmente 32×32 casillas.
 */
import { LAND_SIZE } from './land';
import { placeHas, type Place } from './matrix';
import type { HeartGoldWorld } from './world';

/** Casillas que se ven a cada lado y arriba y abajo del jugador en la pantalla de GBA (15×10). */
const MARGIN = { x: 7, y: 5 } as const;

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
 * abierto, aunque no haya suelo.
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
    if (world.tile(matrix, x, z)?.blocked !== false && !starts.has(key)) continue;
    seen.add(key);
    queue.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]);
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
