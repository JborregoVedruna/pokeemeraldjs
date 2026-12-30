import { afterAll, describe, expect, it } from 'vitest';
import { cutWalls } from '../../src/heartgold/cuts';
import type { Plate } from '../../src/heartgold/land';
import type { Material, Model, Vertex } from '../../src/heartgold/model';
import { Scenery } from '../../src/heartgold/scenery';
import type { HeartGoldWorld } from '../../src/heartgold/world';
import { cleanUp, narcOf, nitroOf, rgb, sourceOf, squareModel, texBlock } from './nitro';

afterAll(cleanUp);

/** Un suelo llano entre esos bordes. */
const plate = (x0: number, x1: number, z0: number, z1: number, height: number): Plate => ({ x0, x1, z0, z1, heightAt: () => height });
/** Un punto; `s` sigue a la `x`, para ver que la textura se reparte. */
const point = (x: number, y: number, z: number): Vertex => ({ x, y, z, s: x, t: y, tint: [1, 0.5, 0] }) as unknown as Vertex;
/** Un modelo de un solo triángulo. */
const modelOf = (material: string, ...points: Vertex[]): Model => ({ name: 'cueva', facing: new Map(), triangles: [{ material: { name: material } as Material, points }] }) as unknown as Model;
/** Una pared de 64 de largo y 40 de alto que pasa por encima de dos suelos. */
const wall = (material = 'rock'): Model => modelOf(material, point(-32, 40, 0), point(32, 40, 0), point(32, 40, 8));
const [low, high] = [plate(-32, 0, -32, 32, 0), plate(0, 32, -32, 32, 16)];

describe('las paredes cortadas donde cambia el suelo', () => {
  it('cada trozo se levanta desde su suelo, también en la raya entre los dos', () => {
    const { model, grounds } = cutWalls(wall(), [low, high]);
    expect(model.triangles.length).toBeGreaterThan(1);
    for (const piece of model.triangles) {
      const xs = piece.points.map((p) => p.x);
      // Ninguno cruza la raya, y los tres puntos salen a la misma altura.
      const left = Math.max(...xs) <= 0;
      expect(left || Math.min(...xs) >= 0).toBe(true);
      expect(piece.points.map((p) => grounds.get(piece)!(p.x, p.z))).toEqual(left ? [0, 0, 0] : [16, 16, 16]);
      // La textura y el tinte se reparten por el corte.
      for (const p of piece.points) expect([p.s, ...p.tint]).toEqual([p.x, 1, 0.5, 0]);
    }
    // Entre todos siguen cubriendo lo mismo.
    const area = model.triangles.reduce((sum, { points: [a, b, c] }) => sum + Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) / 2, 0);
    expect(area).toBeCloseTo(256);
  });

  it('el suelo y las bocas de las cuevas se quedan como están', () => {
    const floor = modelOf('rock', point(-32, 0, 0), point(-1, 0, 0), point(-1, 1, 8));
    for (const model of [floor, wall('chole01'), wall('d_light')]) {
      const cut = cutWalls(model, [low, high]);
      expect(cut.model.triangles).toEqual(model.triangles);
      expect(cut.grounds.size).toBe(0);
    }
    // Sin suelos no hay desde dónde levantar nada.
    expect(cutWalls(wall(), []).model.triangles).toHaveLength(1);
  });

  it('fuera de los suelos cuelga del más alto que no lo tape, de los que entren en el alcance', () => {
    /** Desde dónde se levanta una pared que está a la izquierda de todo. */
    const from = (y: number, reach?: number): number => {
      const { model, grounds } = cutWalls(modelOf('rock', point(-60, y, 0), point(-50, y, 0), point(-50, y, 8)), [low, high], reach);
      return grounds.get(model.triangles[0]!)!(-55, 0);
    };
    expect([from(40), from(40, 8), from(10)]).toEqual([16, 0, 0]);
    // Más hondo que todos: desde el más cercano.
    expect(from(-20)).toBe(0);
  });
});

describe('las cuevas que se cortan', () => {
  it('la cascada se ve entera, por delante de lo que hay detrás', () => {
    const TEX = (color: number): Buffer => texBlock([{ name: 't', format: 4, texels: Buffer.alloc(64, 1) }], [['grass_pl', [0, color]], ['p', [0, color]]]);
    const [rock, fall] = [nitroOf('BMD0', squareModel('suelo', 512, 0, 't'), TEX(rgb(31, 0, 0))), nitroOf('BMD0', squareModel('fall_toujou', 32, 0, 't'), TEX(rgb(0, 0, 31)))];
    const source = sourceOf({ 'files/a/1/4/8': narcOf(fall), 'files/a/0/4/2': narcOf(Buffer.alloc(8)), 'files/a/0/7/0': narcOf(Buffer.alloc(4)), 'files/a/0/4/4': narcOf(Buffer.alloc(4)), 'files/data/fldtanime.narc': narcOf(Buffer.alloc(4)) });
    /** El color del centro de un mapa con ese nombre: la cascada está hundida bajo el suelo. */
    const color = (name: string): number[] => {
      const place = { name, header: 1, matrix: 'm', column: 0, row: 0, columns: 1, rows: 1 };
      const world = {
        source, byNumber: new Map([[1, { fields: { mapType: 'MAP_TYPE_CAVE' } }]]), matrix: () => ({ width: 1, height: 1, headers: null, lands: [0] }),
        land: () => ({ model: rock, plates: [plate(-256, 256, -256, 256, 0)], buildings: [{ id: 0, at: [0, -8, 0], scale: [1, 1, 1] }] }),
      } as unknown as HeartGoldWorld;
      const { width, rgba } = new Scenery(world).draw(place);
      return [...rgba.subarray((256 * width + 256) * 4, (256 * width + 256) * 4 + 3)];
    };
    expect(color('TohjoFalls')).toEqual([0, 0, 255]);
    expect(color('OtraCueva')).toEqual([255, 0, 0]);
  });
});
