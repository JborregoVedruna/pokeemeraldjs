import { describe, expect, it } from 'vitest';
import type { Land, Plate } from '../../src/heartgold/land';
import type { Material, Model, Vertex } from '../../src/heartgold/model';
import { pieceGrounds, solidPlates } from '../../src/heartgold/pieces';
import { BUILT_CAVES } from '../../src/heartgold/scenery';

/** Un suelo entre esos bordes; `heightAt`, su altura. */
const plate = (x0: number, x1: number, z0: number, z1: number, height: number | ((x: number, z: number) => number)): Plate => ({ x0, x1, z0, z1, heightAt: typeof height === 'number' ? () => height : height });
const landOf = (...plates: Plate[]): Land => ({ plates }) as unknown as Land;
const STONE = { texture: 'stone' } as Material;
const point = (x: number, y: number, z: number): Vertex => ({ x, y, z, s: 0, t: 0 }) as unknown as Vertex;
/** Un cuadrado de pie: dos triángulos que comparten dos vértices, entre esas esquinas. */
const panel = (x0: number, x1: number, y0: number, y1: number, z0: number, z1 = z0, material = STONE): Model['triangles'] => {
  const [a, b, c, d] = [point(x0, y0, z1), point(x1, y0, z1), point(x1, y1, z0), point(x0, y1, z0)];
  return [{ material, points: [a, b, c] }, { material, points: [a, c, d] }] as unknown as Model['triangles'];
};
/** Desde dónde se levanta cada triángulo en sus tres vértices; vacío si sigue el suelo punto por punto. */
const grounds = (land: Land, triangles: Model['triangles']): number[][] => {
  const pieces = pieceGrounds({ triangles } as unknown as Model, land);
  return triangles.map((t) => (t.points as readonly Vertex[]).flatMap((p) => pieces.get(t)?.(p.x, p.z) ?? []));
};
const RAMP = (x: number): number => x / 2;

describe('los suelos que llevan a algún sitio', () => {
  const floor = plate(-64, 0, -32, 32, 0);
  it('una cuesta entre dos pisos cuenta; la que acaba en el aire, no', () => {
    const ramp = plate(0, 32, 0, 32, RAMP);
    const upper = plate(32, 64, 0, 32, 16);
    expect(solidPlates(landOf(floor, ramp, upper))).toEqual([floor, ramp, upper]);
    expect(solidPlates(landOf(floor, ramp))).toEqual([floor]);
    // Si solo hay eso, se queda.
    expect(solidPlates(landOf(ramp))).toEqual([ramp]);
  });

  it('también si sube de norte a sur', () => {
    const ramp = plate(-32, 0, 32, 64, (_, z) => 32 - z);
    expect(solidPlates(landOf(floor, ramp, plate(-32, 0, 64, 96, -32)))).toHaveLength(3);
    expect(solidPlates(landOf(floor, ramp))).toEqual([floor]);
  });
});

describe('las piezas que se suben enteras', () => {
  const [low, high] = [plate(-64, 64, -64, 64, 0), plate(-32, 32, -16, 0, 40)];

  it('un arco cuelga entero del paso elevado que sostiene', () => {
    expect(grounds(landOf(low, high), panel(-16, 16, 8, 40, 0))).toEqual([[40, 40, 40], [40, 40, 40]]);
    // Algo bajo no llega a él: está en el suelo.
    expect(grounds(landOf(low, high), panel(-16, 16, 8, 12, 0))).toEqual([[], []]);
  });

  it('lo que toca un solo suelo, lo muy grande y el suelo mismo siguen punto por punto', () => {
    expect(grounds(landOf(low), panel(-16, 16, 8, 40, 0))).toEqual([[], []]);
    expect(grounds(landOf(low, high), panel(-60, 60, 8, 40, 0))).toEqual([[], []]);
    expect(grounds(landOf(low, high), panel(-16, 16, 40, 40, -16, 0))).toEqual([[], []]);
    // Sin suelos no hay nada que medir.
    expect(grounds(landOf(), panel(-16, 16, 0, 40, 0))).toEqual([[], []]);
  });

  it('la barandilla de una escalera la sigue', () => {
    const land = landOf(plate(-64, 0, 0, 32, 0), plate(0, 32, 0, 32, RAMP), plate(32, 64, 0, 32, 16));
    expect(grounds(land, panel(0, 32, 8, 30, 34))).toEqual([[0, 16, 16], [0, 16, 0]]);
    // Una pared que solo la roza por una punta, no.
    expect(grounds(land, panel(-60, 2, 8, 30, 34))).toEqual([[], []]);
    expect(grounds(land, panel(28, 90, 8, 40, 34))).toEqual([[], []]);
  });

  it('por una rampa de varios tramos cada punto sigue el suyo', () => {
    const land = landOf(plate(-64, 0, 0, 32, 0), plate(0, 32, 0, 32, RAMP), plate(32, 40, 0, 32, 16), plate(40, 72, 0, 32, (x) => 16 + (x - 40) / 2), plate(72, 99, 0, 32, 32));
    expect(grounds(land, panel(0, 70, 10, 50, 4, 28))).toEqual([[], []]);
  });

  it('cada material es una pieza', () => {
    const wood = { texture: 'wood' } as Material;
    const all = grounds(landOf(low, high), [...panel(-16, 16, 8, 40, 0), ...panel(-60, 60, 8, 40, 0, 0, wood)]);
    expect(all).toEqual([[40, 40, 40], [40, 40, 40], [], []]);
  });
});

it('la guarida Rocket y el Faro son edificios, aunque el juego los cuente como cuevas; las de roca no', () => {
  expect(['TeamRocketHeadquartersB2F', 'OlivineLighthouse1F', 'TohjoFalls', 'VictoryRoad1F'].map((name) => BUILT_CAVES.test(name))).toEqual([true, true, false, false]);
});
