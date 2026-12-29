/** Las plataformas del gimnasio de Endrino (field/gymmick/blackthorn.c): adónde puede llegar cada una empujando sus botones. */

/** Una casilla: de este a oeste y de norte a sur. */
export type Point = readonly [x: number, z: number];

/** Una plataforma: su modelo, cómo empieza y su forma (la de 3×6 ancha o la estrecha). */
export interface Platform {
  readonly model: number;
  readonly x: number;
  readonly z: number;
  /** Cuartos de vuelta. */
  readonly turn: number;
  readonly shape: 0 | 1;
}

/** Las tres, como las deja InitBlackthornGym. */
export const PLATFORMS: readonly Platform[] = [
  { model: 120, x: 13, z: 75, turn: 0, shape: 0 },
  { model: 121, x: 9, z: 58, turn: 1, shape: 1 },
  { model: 120, x: 14, z: 32, turn: 0, shape: 0 },
];

/** Lo que pasa al pisar un botón: adónde lleva y cómo. */
export interface PlatformMove {
  readonly button: Point;
  /** El número del sitio en el que se queda. */
  readonly to: number;
  /** Lo que recorre, en casillas desde donde está. */
  readonly path: readonly Point[];
  /** Los cuartos de vuelta que da (menos de uno, si choca antes). */
  readonly quarters: number;
  readonly bumps: boolean;
}

/** Un sitio en el que puede estar: el botón de girar, su postura, las casillas que se pisan y lo que hacen sus botones. */
export interface PlatformState {
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  readonly floor: readonly Point[];
  readonly moves: readonly PlatformMove[];
}

/** Lo que mide cada forma con su borde, desde el botón de girar (que es el centro): lados, arriba y abajo. */
const SHAPES = [
  { width: 5, height: 7, right: 3, left: -3, top: -3, bottom: 5, swept: 2 },
  { width: 4, height: 8, right: 2, left: -3, top: -3, bottom: 6, swept: 3 },
] as const;
/** Cuánto gira antes de tocar cada casilla de las que barre (sMainAreaRotationExtents y sLeadingEdgeRotationExtents), en 64 partes. */
const SWEPT = [
  [10, 10, 13, 18, 25, 38, 51, 64, 64, 23, 28, 35, 45, 55],
  [8, 9, 10, 14, 19, 26, 37, 51, 64, 17, 19, 23, 28, 35, 46, 55, 64, 64, 64, 30, 35, 41, 49, 57],
] as const;
const EDGE = [[64, 64, 64, 64, 42], [64, 20, 30, 46]] as const;
const FULL = 64;
/** Hacia dónde va, por su postura: este, sur, oeste y norte. */
const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const satisfies readonly Point[];

/** Una casilla girada `turn` cuartos de vuelta alrededor del botón de girar. */
export const spun = ([x, z]: Point, turn: number): Point => {
  let at: Point = [x, z];
  for (let i = 0; i < turn; i++) at = [-at[1] + 0, at[0]];
  return at;
};

/** Las casillas en fila: `count`, desde `from` y de `step` en `step`. */
const line = (count: number, from: Point, step: Point): Point[] => Array.from({ length: count }, (_, i) => [from[0] + step[0] * i, from[1] + step[1] * i]);

/** Lo que rodea a una plataforma, sin girar. */
const edges = (shape: 0 | 1): { readonly right: Point[]; readonly left: Point[]; readonly bottom: Point[]; readonly top: Point[]; readonly swept: Point[]; readonly outer: Point[] } => {
  const { width, height, right, left, top, bottom, swept } = SHAPES[shape];
  return {
    right: line(height, [right, -2], [0, 1]), left: line(height, [left, -2], [0, 1]), bottom: line(width, [-2, bottom], [1, 0]), top: line(width, [-2, top], [1, 0]),
    // Lo que barre al girar: varias columnas a la izquierda, de abajo arriba.
    swept: Array.from({ length: swept }, (_, i) => line(height, [-4 - i, bottom - 1], [0, -1])).flat(), outer: line(width, [3, -2], [0, 1]),
  };
};

/** Lo que gira antes de chocar, en 64 partes de un cuarto de vuelta (GetMaximumRotationAngle). */
const reach = (shape: 0 | 1, blocked: (at: Point) => boolean): number => {
  const { swept, outer } = edges(shape);
  /** El primero de la lista con el que choca antes de acabar. */
  const first = (points: readonly Point[], extents: readonly number[]): number => extents.find((extent, i) => extent < FULL && blocked(points[i] ?? [0, 0])) ?? FULL;
  return Math.min(first(swept, SWEPT[shape]), first(outer, EDGE[shape]));
};

/** Todos los sitios a los que llega una plataforma desde el primero, con lo que hace cada botón en cada uno. `free`: por dónde puede ir. */
export const platformStates = ({ x, z, turn, shape }: Platform, free: (x: number, z: number) => boolean): PlatformState[] => {
  const known = new Map<string, number>();
  const queue: { readonly x: number; readonly z: number; readonly turn: number }[] = [];
  /** El número de un sitio; si es nuevo, queda pendiente de mirar. */
  const number = (at: { readonly x: number; readonly z: number; readonly turn: number }): number => {
    const key = `${at.x},${at.z},${at.turn}`;
    if (!known.has(key)) {
      known.set(key, known.size);
      queue.push(at);
    }
    return known.get(key) ?? 0;
  };
  number({ x, z, turn });
  const { width } = SHAPES[shape];
  const around = edges(shape);
  const states: PlatformState[] = [];
  // La lista crece según se descubren sitios.
  for (const at of queue) {
    const here = states.length;
    /** ¿Hay algo en esa casilla de la plataforma, movida `by`? */
    const hits = (point: Point, by: Point = [0, 0]): boolean => {
      const [px, pz] = spun(point, at.turn);
      return !free(at.x + px + by[0], at.z + pz + by[1]);
    };
    /** Una casilla de la plataforma, en el mapa. */
    const placed = (point: Point): Point => {
      const [px, pz] = spun(point, at.turn);
      return [at.x + px, at.z + pz];
    };
    /** Un botón de ir de lado: avanza lo que mide de ancho o, si topa con algo, vuelve. */
    const slide = (button: Point, wall: readonly Point[], way: Point): PlatformMove => {
      let steps = 0;
      while (steps < width && !wall.some((p) => hits(p, [way[0] * steps, way[1] * steps]))) steps++;
      const end: Point = [way[0] * steps + 0, way[1] * steps + 0];
      const bumps = steps < width;
      return { button: placed(button), to: bumps ? here : number({ ...at, x: at.x + end[0], z: at.z + end[1] }), path: steps === 0 ? [] : bumps ? [end, [0, 0]] : [end], quarters: 0, bumps };
    };
    const [forward, backward] = [WAYS[at.turn as 0] ?? WAYS[0], WAYS[((at.turn + 2) % 4) as 0]];
    const moves = [slide([1, 0], around.right, forward), slide([-1, 0], around.left, backward)];
    // Girar: si algo la toca ya por algún lado, ni se mueve; si no, gira hasta donde llegue.
    const stuck = [...around.bottom, ...around.top, ...around.left, ...around.right.slice(0, width - 1)].some((p) => hits(p));
    const extent = stuck ? 0 : reach(shape, (p) => hits(p));
    const whole = extent === FULL;
    moves.push({ button: [at.x, at.z], to: whole ? number({ ...at, turn: (at.turn + 1) % 4 }) : here, path: [], quarters: extent / FULL, bumps: !whole });
    states.push({ ...at, floor: Array.from({ length: 18 }, (_, i) => placed([(i % 3) - 1, Math.floor(i / 3) - 1])), moves });
  }
  return states;
};
