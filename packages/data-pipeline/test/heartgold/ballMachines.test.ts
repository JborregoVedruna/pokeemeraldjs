import { afterAll, describe, expect, it } from 'vitest';
import { ballMachines } from '../../src/heartgold/ballMachines';
import { onWall } from '../../src/heartgold/land';
import { HEALING } from '../../src/heartgold/props';
import { Scenery } from '../../src/heartgold/scenery';
import type { HeartGoldWorld } from '../../src/heartgold/world';
import { cleanUp, displayList, modelBlock, narcOf, nitroOf, rgb, sourceOf, squareModel, texBlock, u32, vertex } from './nitro';

afterAll(cleanUp);

/** Un cuadrado de un solo color, y nada. */
const square = (color: number, size = 32): Buffer => nitroOf('BMD0', squareModel('m', size, 0, 't'), texBlock([{ name: 't', format: 4, texels: Buffer.alloc(64, 1) }], [['grass_pl', [0, color]], ['p', [0, color]]]));
const empty = (): Buffer => nitroOf('BMD0', modelBlock('m', { shapes: [displayList([0x40, u32(0)], vertex(9, 0, 0), vertex(9, 0, 0), vertex(9, 0, 0))], sbc: [4, 0, 5, 0, 1] }), texBlock([{ name: 't', format: 4, texels: Buffer.alloc(64) }], [['p', [0]]]));
const [RED, GREEN, BLUE] = [rgb(31, 0, 0), rgb(0, 31, 0), rgb(0, 0, 31)];
/** Un trozo de suelo llano a esa altura. */
const plate = (z0: number, z1: number, y: number) => ({ x0: -256, x1: 256, z0, z1, heightAt: () => y });
/** El piso de arriba, detrás, y el de abajo. */
const PLATES = [plate(-256, -32, 48), plate(-32, 256, 0)];

/** Un mundo con esos sitios: cada uno, con sus adornos. `outdoors`: con los adornos de fuera. */
const world = (maps: Readonly<Record<string, { readonly buildings: readonly { id: number; at: readonly [number, number, number] }[]; readonly plates?: readonly ReturnType<typeof plate>[]; readonly outdoors?: boolean; readonly headers?: readonly number[] }>>, screen: Buffer = square(GREEN)): HeartGoldWorld => {
  const list = Object.entries(maps);
  const props = Array.from({ length: 0x27 }, (_, id) => (id === HEALING.screen ? screen : square(BLUE)));
  const area = (outdoors: boolean): Buffer => Buffer.from([0, 0, 0, 0, 0, 0, outdoors ? 1 : 0, 0]);
  return {
    source: sourceOf({ 'files/a/1/4/8': narcOf(...props), 'files/a/0/4/0': narcOf(...props), 'files/a/0/4/2': narcOf(area(false), area(true)), 'files/a/1/0/8': narcOf(), 'files/a/0/7/0': narcOf(), 'files/a/0/4/4': narcOf(), 'files/data/fldtanime.narc': narcOf() }),
    places: new Map(list.map(([name], i) => [i, { name, header: i, matrix: String(i), column: 0, row: 0, columns: 1, rows: 1 }])),
    byNumber: new Map(list.map(([, { outdoors }], i) => [i, { fields: { areaDataBank: outdoors ? '1' : '0' } }])),
    matrix: (n: string) => ({ width: 1, height: 1, lands: [Number(n)], headers: list[Number(n)]?.[1].headers ?? null }),
    // El terreno es la pared: roja y muy alta.
    land: (n: number) => ({ buildings: (list[n]?.[1].buildings ?? []).map((b) => ({ scale: [1, 1, 1], ...b })), plates: list[n]?.[1].plates ?? [plate(-256, 256, 0)], model: nitroOf('BMD0', squareModel('w', 256, 40, 't'), texBlock([{ name: 't', format: 4, texels: Buffer.alloc(64, 1) }], [['grass_pl', [0, RED]], ['p', [0, RED]]])) }),
  } as never;
};
const frame = () => ({ x: 1, z: 2, width: 6, height: 5 });
const [TRAY, SCREEN, HALL] = [HEALING.tray, HEALING.screen, 0x26];

describe('las máquinas de las Poké Balls', () => {
  it('cada una, en su punto del mapa, con lo que se aparta cada bola y su pantalla aparte', () => {
    const { machines, sheets } = ballMachines(world({
      Centro: { buildings: [{ id: TRAY, at: [0, 0, 0] }, { id: SCREEN, at: [16, 32, 0] }] }, Salon: { buildings: [{ id: HALL, at: [0, 16, 0] }] },
      // Fuera, esos números son de otros adornos.
      Calle: { buildings: [{ id: TRAY, at: [0, 0, 0] }], outdoors: true }, Campo: { buildings: [{ id: TRAY, at: [0, 0, 0] }], headers: [2] }, Casa: { buildings: [] },
    }), frame);
    const heal = machines['FLDEFF_POKECENTER_HEAL']!;
    expect(heal).toMatchObject({ firstBall: [0, 0], pace: 13, fanfare: true, places: { Centro: [240, 224] } });
    expect(heal.offsets).toEqual([[-4, -13], [5, -13], [-4, -9], [5, -9], [-4, -4], [5, -4]]);
    expect(heal.monitors).toEqual([expect.objectContaining({ frameWidth: 32, frameHeight: 32, x: 0, y: 0, mode: 'sequence', hold: 4, places: { Centro: [256, 200] } })]);
    expect(sheets.map((s) => s.path)).toEqual([heal.monitors[0]!.image]);
    // La del Salón no tiene pantalla ni sintonía, y levanta del suelo.
    expect(machines['FLDEFF_HALL_OF_FAME_RECORD_FRLG']).toMatchObject({ pace: 16, fanfare: false, monitors: [], places: { Salon: [240, 212] } });
  });

  it('sin máquinas no sale ninguna, y una pantalla sin dibujo o sin texturas no se enseña', () => {
    expect(ballMachines(world({ Casa: { buildings: [] } }), frame)).toEqual({ machines: {}, sheets: [] });
    const maps = { Centro: { buildings: [{ id: TRAY, at: [0, 0, 0] as const }] } };
    for (const screen of [empty(), nitroOf('BMD0', squareModel('m', 32, 0, 't'))]) expect(ballMachines(world(maps, screen), frame)).toMatchObject({ machines: { FLDEFF_POKECENTER_HEAL: { monitors: [] } }, sheets: [] });
  });
});

describe('lo que está delante de la pared del piso de arriba', () => {
  it('se mide desde el borde de ese piso, si lo tiene justo detrás', () => {
    expect(onWall(PLATES as never, 0, 32, -16)).toEqual({ z: -32, ground: 48 });
    // Ni desde lejos, ni sin piso, ni si no es más alto.
    expect(onWall(PLATES as never, 0, 32, 40)).toBeNull();
    expect(onWall([], 0, 32, 0)).toBeNull();
    expect(onWall([plate(-256, -32, 0), plate(-32, 256, 0)] as never, 0, 32, -16)).toBeNull();
  });

  it('la bandeja y la pantalla de curar se ven por encima de la pared; sin piso detrás, las tapa como siempre', () => {
    /** El color del mapa en un punto, medido desde su centro. */
    const color = (plates: readonly ReturnType<typeof plate>[], id: number, x: number, z: number, y = 8): number[] => {
      const w = world({ Centro: { buildings: [{ id, at: [0, y, -16] }], plates } });
      const { width, rgba } = new Scenery(w).draw([...w.places.values()][0]!);
      return [...rgba.subarray(((256 + z) * width + 256 + x) * 4, ((256 + z) * width + 256 + x) * 4 + 3)];
    };
    expect(color(PLATES, TRAY, 0, -22)).toEqual([0, 0, 255]);
    expect(color([plate(-256, 256, 0)], TRAY, 0, -22)).toEqual([255, 0, 0]);
    // La pantalla baja a donde está su pared: (48 − 32) × 0,75 por debajo del borde del piso.
    expect(color(PLATES, SCREEN, 0, -20, 32)).toEqual([0, 255, 0]);
    // Otro adorno en el mismo sitio, no.
    expect(color(PLATES, 5, 0, -22)).toEqual([255, 0, 0]);
  });
});
