/** Las piezas del terreno que tocan suelos a distinta altura (arcos, barandillas, escaleras mecánicas): se suben todas a una, para que no se deformen. */
import { UNITS, groundUnder, type Land, type Plate } from './land';
import type { Material, Model, Vertex } from './model';

/** Un triángulo del modelo. */
type Triangle = Model['triangles'][number];

/** Lo que puede medir de lado una pieza, en unidades: lo mayor (un risco entero) sigue el suelo punto por punto. */
const LARGEST = 6 * UNITS;
/** Lo que se puede separar algo del suelo sin dejar de ser suelo, y lo que tienen que variar los suelos de una pieza para que se deforme. */
const [LEVEL, UNEVEN] = [1.5, 3];
/** Lo que se separa una barandilla de su escalera, en unidades. */
const BESIDE = 4;

/** La altura de una placa en sus cuatro esquinas. */
const corners = (plate: Plate): number[] => [plate.heightAt(plate.x0, plate.z0), plate.heightAt(plate.x1, plate.z0), plate.heightAt(plate.x0, plate.z1), plate.heightAt(plate.x1, plate.z1)];
/** Lo más bajo de una placa. */
const lowest = (plate: Plate): number => Math.min(...corners(plate));
/** ¿Está en cuesta? */
const slopes = (plate: Plate): boolean => Math.max(...corners(plate)) - lowest(plate) > 1;
/** ¿Está ese punto en la placa o a menos de `margin` de su borde? */
const inside = (plate: Plate, x: number, z: number, margin: number): boolean => x >= plate.x0 - margin && x <= plate.x1 + margin && z >= plate.z0 - margin && z <= plate.z1 + margin;

/** Los suelos de un trozo que llevan a algún sitio: sin las cuestas que acaban en el aire (las escaleras que cambian de mapa), que torcerían lo que tienen al lado. */
export const solidPlates = ({ plates }: Land): readonly Plate[] => {
  /** ¿Sigue el suelo, a esa altura, justo pasado ese punto? */
  const goesOn = (from: Plate, x: number, z: number, height: number): boolean => plates.some((other) => other !== from && inside(other, x, z, 1) && Math.abs(other.heightAt(x, z) - height) < 2);
  const solid = plates.filter((plate) => {
    if (!slopes(plate)) return true;
    // Los dos lados entre los que sube, por su punto medio.
    const [x, z] = [(plate.x0 + plate.x1) / 2, (plate.z0 + plate.z1) / 2];
    const across = Math.abs(plate.heightAt(plate.x1, z) - plate.heightAt(plate.x0, z)) > 1;
    const ends = across ? [[plate.x0, z], [plate.x1, z]] as const : [[x, plate.z0], [x, plate.z1]] as const;
    return ends.every(([a, b]) => goesOn(plate, a, b, plate.heightAt(a, b)));
  });
  return solid.length > 0 ? solid : plates;
};

/** Junta los triángulos de un mismo material que comparten algún vértice. */
const connected = (triangles: readonly Triangle[]): Triangle[][] => {
  const parent = triangles.map((_, i) => i);
  const root = (i: number): number => {
    let at = i;
    while (parent[at] !== at) at = parent[at] = parent[parent[at] ?? at] ?? at;
    return at;
  };
  const seen = new Map<Material, Map<string, number>>();
  triangles.forEach(({ material, points }, i) => {
    let corners = seen.get(material);
    if (!corners) seen.set(material, (corners = new Map()));
    for (const { x, y, z } of points) {
      const key = [x, y, z].map((v) => Math.round(v * 4)).join();
      const other = corners.get(key);
      if (other === undefined) corners.set(key, i);
      else parent[root(i)] = root(other);
    }
  });
  const groups = new Map<number, Triangle[]>();
  triangles.forEach((triangle, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), triangle]));
  return [...groups.values()];
};

/** Desde qué altura se levanta cada triángulo de las piezas que, siguiendo el suelo punto por punto, saldrían deformadas. Los demás no están. */
export const pieceGrounds = (model: Model, land: Land, plates = solidPlates(land)): ReadonlyMap<Triangle, (x: number, z: number) => number> => {
  const out = new Map<Triangle, (x: number, z: number) => number>();
  const groundOf = ({ x, y, z }: Vertex): number => groundUnder(plates, x, y, z) ?? y;
  // El suelo no: tiene que quedar plano, casilla a casilla.
  const raised = model.triangles.filter(({ points }) => points.some((p) => Math.abs(p.y - groundOf(p)) >= LEVEL));
  for (const piece of connected(raised)) {
    const points = piece.flatMap((t) => [...t.points]);
    const [xs, zs, grounds] = [points.map((p) => p.x), points.map((p) => p.z), points.map(groundOf)];
    // Solo lo que no es muy grande y toca suelos distintos.
    if (Math.max(...grounds) - Math.min(...grounds) < UNEVEN) continue;
    if (Math.max(...xs) - Math.min(...xs) > LARGEST || Math.max(...zs) - Math.min(...zs) > LARGEST) continue;
    // Los suelos que toca; si es algo alto, también el que tiene justo encima (un arco sostiene un paso elevado).
    const top = Math.max(...points.map((p) => p.y));
    const reach = top + (top - Math.min(...points.map((p) => p.y)) >= 2 * UNITS ? UNITS : 1);
    const under = plates.filter((plate) => points.some((p) => inside(plate, p.x, p.z, slopes(plate) ? BESIDE : 0.5) && plate.heightAt(p.x, p.z) <= reach));
    // Por una rampa de varios tramos cada punto sigue el suyo, que es como queda llana.
    const ramps = under.filter(slopes);
    const [slope] = ramps;
    if (slope && ramps.some((other) => Math.abs(lowest(other) - lowest(slope)) > 1)) continue;
    // Una pared que solo roza la cuesta por una punta tampoco es suya.
    const middle = [xs, zs].map((v) => (Math.max(...v) + Math.min(...v)) / 2) as [number, number];
    if (slope && Math.max(...zs) - Math.min(...zs) < BESIDE && !inside(slope, ...middle, UNITS)) continue;
    // Junto a una cuesta por la que se anda, la sigue: la barandilla queda igual de alta en todos los escalones.
    const along = (x: number, z: number): number => slope?.heightAt(Math.min(slope.x1, Math.max(slope.x0, x)), Math.min(slope.z1, Math.max(slope.z0, z))) ?? 0;
    // Si no, cuelga entera del suelo más alto que toca.
    const highest = Math.max(...under.map((plate) => plate.heightAt(plate.x0, plate.z0)));
    if (under.length > 0) for (const triangle of piece) out.set(triangle, slope ? along : () => highest);
  }
  return out;
};
