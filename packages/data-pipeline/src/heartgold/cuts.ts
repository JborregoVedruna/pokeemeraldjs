/** Las paredes de las cuevas, cortadas donde cambia el suelo: cada trozo se sube desde el suyo y sale derecho, en vez de torcerse de una altura a otra. */
import { groundUnder, type Plate } from './land';
import type { Model, Vertex } from './model';

/** Un triángulo del modelo. */
type Triangle = Model['triangles'][number];

/** Lo que se puede separar algo del suelo sin dejar de ser suelo. */
const LEVEL = 1.5;
/** Lo que se mira hacia dentro de cada trozo. */
const INWARD = 0.02;
/** Las bocas de las cuevas y la luz que entra por ellas: van pegadas a su puerta y no se cortan. */
const DOORS = /^(chole|d_light)/;

/** Un punto entre otros dos. */
const between = (a: Vertex, b: Vertex, t: number): Vertex => {
  const mix = (from: number, to: number): number => from + (to - from) * t;
  return { ...a, x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), s: mix(a.s, b.s), t: mix(a.t, b.t), tint: [0, 1, 2].map((k) => mix(a.tint[k] ?? 1, b.tint[k] ?? 1)) as unknown as Vertex['tint'] };
};

/** Corta un polígono por donde `axis` vale `at`: lo de un lado y lo del otro. */
const cut = (polygon: readonly Vertex[], axis: 'x' | 'z', at: number): Vertex[][] => {
  const sides: [Vertex[], Vertex[]] = [[], []];
  polygon.forEach((point, i) => {
    const next = polygon[(i + 1) % polygon.length] ?? point;
    const [from, to] = [point[axis] - at, next[axis] - at];
    // El punto va a su lado; justo en la raya, a los dos.
    if (from <= 1e-6) sides[0].push(point);
    if (from >= -1e-6) sides[1].push(point);
    if ((from < -1e-6 && to > 1e-6) || (from > 1e-6 && to < -1e-6)) {
      const middle = between(point, next, from / (from - to));
      sides[0].push(middle);
      sides[1].push(middle);
    }
  });
  return sides.filter((side) => side.length > 2);
};

/**
 * Fuera de los suelos, el más alto de los que hay cerca y no lo tapan: así todo un risco cuelga del mismo, y no cada trozo del que le pille más a mano.
 * `reach`: cuánto más lejos que el más cercano puede estar uno para contar.
 */
const groundAround = (plates: readonly Plate[], { x, y, z }: { readonly x: number; readonly y: number; readonly z: number }, reach: number): number | null => {
  const around = plates.map((p) => {
    const [px, pz] = [Math.min(p.x1, Math.max(p.x0, x)), Math.min(p.z1, Math.max(p.z0, z))];
    return { away: Math.max(Math.abs(px - x), Math.abs(pz - z)), height: p.heightAt(px, pz) };
  });
  const farthest = Math.min(...around.map(({ away }) => away)) + reach;
  const under = around.filter(({ away, height }) => away <= farthest && height <= y + 1);
  return under.length > 0 ? Math.max(...under.map(({ height }) => height)) : groundUnder(plates, x, y, z);
};

/** El modelo con las paredes cortadas, y desde qué altura se levanta cada trozo. `reach`: ver `groundAround`. */
export const cutWalls = (model: Model, plates: readonly Plate[], reach = Infinity): { readonly model: Model; readonly grounds: ReadonlyMap<Triangle, (x: number, z: number) => number> } => {
  const grounds = new Map<Triangle, (x: number, z: number) => number>();
  const groundOf = ({ x, y, z }: Vertex): number => groundUnder(plates, x, y, z) ?? y;
  const triangles = model.triangles.flatMap((triangle): Triangle[] => {
    const { material, points } = triangle;
    // El suelo se queda como está, y también lo que no cambia de suelo.
    if (DOORS.test(material.name) || points.every((p) => Math.abs(p.y - groundOf(p)) < LEVEL)) return [triangle];
    const [x0, x1, z0, z1] = [Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x)), Math.min(...points.map((p) => p.z)), Math.max(...points.map((p) => p.z))];
    // Los bordes de los suelos que lo cruzan.
    const near = plates.filter((p) => p.x1 > x0 - 1 && p.x0 < x1 + 1 && p.z1 > z0 - 1 && p.z0 < z1 + 1);
    let parts: Vertex[][] = [[...points]];
    for (const [axis, low, high, edges] of [['x', x0, x1, near.flatMap((p) => [p.x0, p.x1])], ['z', z0, z1, near.flatMap((p) => [p.z0, p.z1])]] as const) {
      for (const at of new Set(edges)) if (at > low + 0.5 && at < high - 0.5) parts = parts.flatMap((part) => cut(part, axis, at));
    }
    const out: Triangle[] = [];
    for (const part of parts) {
      // El suelo de cada trozo es el que hay en su centro.
      const center = part.reduce((sum, p) => ({ x: sum.x + p.x / part.length, y: sum.y + p.y / part.length, z: sum.z + p.z / part.length }), { x: 0, y: 0, z: 0 });
      const inside = plates.some((p) => center.x >= p.x0 && center.x <= p.x1 && center.z >= p.z0 && center.z <= p.z1);
      const level = inside ? groundUnder(plates, center.x, center.y, center.z) : groundAround(plates, center, reach);
      if (level === null) continue;
      // Un punto de la raya entre dos suelos cuenta con el de su trozo: se mira un poco hacia dentro. Fuera de los suelos, todo el trozo desde el más cercano.
      const own = (x: number, z: number): number => (inside ? groundUnder(plates, x + (center.x - x) * INWARD, center.y, z + (center.z - z) * INWARD) ?? level : level);
      for (let i = 2; i < part.length; i++) {
        const piece = { ...triangle, points: [part[0], part[i - 1], part[i]] } as unknown as Triangle;
        out.push(piece);
        grounds.set(piece, own);
      }
    }
    return out;
  });
  return { model: { ...model, triangles }, grounds };
};
