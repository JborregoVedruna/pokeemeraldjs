import { afterAll, describe, expect, it } from 'vitest';
import { machinesOf } from '../../src/heartgold/machines';
import { drawProp, propAnimations, propSheet } from '../../src/heartgold/props';
import { texturesOf } from '../../src/heartgold/textures';
import type { HeartGoldWorld } from '../../src/heartgold/world';
import { fades, joints, scrolls, swaps } from './animations.kit';
import { cleanUp, displayList, modelBlock, narcOf, nitroOf, rgb, sourceOf, squareModel, texBlock, u32, vertex } from './nitro';

afterAll(cleanUp);

const NONE = 0xffffffff;
/** Un cuadrado de 32 unidades con sus texturas: `t`, roja por arriba y azul por abajo, y `u`, verde. */
const square = (): Buffer => {
  const half = Buffer.concat([Buffer.alloc(32, 1), Buffer.alloc(32, 3)]);
  return nitroOf('BMD0', squareModel('m', 32, 0, 't'), texBlock([{ name: 't', format: 4, texels: half }, { name: 'u', format: 4, texels: Buffer.alloc(64, 2) }], [['grass_pl', [0, rgb(31, 0, 0), rgb(0, 31, 0), rgb(0, 0, 31)]], ['p', [0, rgb(31, 0, 0), rgb(0, 31, 0), rgb(0, 0, 31)]]]));
};
/** Sin dibujo ninguno. */
const empty = (): Buffer => nitroOf('BMD0', modelBlock('m', { shapes: [displayList([0x40, u32(0)], vertex(9, 0, 0), vertex(9, 0, 0), vertex(9, 0, 0))], sbc: [4, 0, 5, 0, 1] }), texBlock([{ name: 't', format: 4, texels: Buffer.alloc(64) }], [['p', [0]]]));
const set = (): NonNullable<ReturnType<typeof texturesOf>> => texturesOf(square())!;
/** El color de un punto. */
const pixel = (d: { width: number; rgba: Uint8Array }, x: number, y: number): number[] => [...d.rgba.subarray((y * d.width + x) * 4, (y * d.width + x) * 4 + 4)];

/** Los ficheros de los adornos: 201, todos el mismo cuadrado, con una animación cada uno. */
const files = {
  'files/a/1/4/8': narcOf(...Array.from({ length: 201 }, square)),
  'files/a/1/0/8': narcOf(...Array.from({ length: 200 }, () => u32(0, 0, 0, NONE, 1, 7)), u32(0, 0, NONE, NONE, NONE, NONE)),
  'files/a/1/0/6': narcOf(swaps(), swaps()),
  'files/a/2/4/6': narcOf(...Array.from({ length: 12 }, square), ...Array.from({ length: 48 }, fades)),
  'files/a/2/5/5': narcOf(...Array.from({ length: 4 }, swaps), ...Array.from({ length: 4 }, square)),
  'src/field/gymmick/fuchsia.c': 'static const FuchsiaGymmickWallData sWallData[2] = {\n    {\n     .x = 4,\n     .z = 5,\n     .modelId = 3,\n     .xOffset = 1,\n     .zOffset = -1,\n     .neighbors = { 1 },\n     },\n};\n',
};
/** Un mundo con un solo trozo, con esos adornos y esas casillas. */
const world = (buildings: readonly { id: number; at: readonly [number, number, number] }[] = [], tile: (x: number, z: number) => { blocked: boolean; behavior: number } | null = () => null): HeartGoldWorld => ({
  source: sourceOf(files), matrix: () => ({ width: 1, height: 1, lands: [0], headers: null }), land: () => ({ buildings, plates: [] }), tile: (_: unknown, x: number, z: number) => tile(x, z),
}) as never;
const place = (name: string) => ({ name, header: 0, matrix: 'x', column: 0, row: 0, columns: 1, rows: 1 }) as never;
const frame = { x: 1, z: 2, width: 6, height: 5 };
const of = (name: string, w: HeartGoldWorld) => machinesOf(w, place(name), frame)!;

describe('los adornos pintados aparte', () => {
  it('se recortan alrededor de su sitio, y a su tamaño', () => {
    const drawn = drawProp(square(), set(), 0.75)!;
    expect([drawn.x, drawn.y, drawn.width, drawn.height]).toEqual([-16, -16, 32, 32]);
    expect(drawProp(square(), set(), 0.75, { scale: 0.5 })).toMatchObject({ x: -8, y: -8, width: 16, height: 16 });
    expect(drawProp(empty(), texturesOf(empty())!, 0.75)).toBeNull();
  });

  it('en cada fotograma, con su dibujo, corrido, transparente o girado', () => {
    expect(pixel(drawProp(square(), set(), 0.75)!, 1, 1)).toEqual([255, 0, 0, 255]);
    // Desde el fotograma 2 lleva el otro dibujo.
    expect(pixel(drawProp(square(), set(), 0.75, { animations: [swaps()], frame: 3 })!, 1, 1)).toEqual([0, 255, 0, 255]);
    // Corrido medio dibujo hacia abajo, arriba se ve lo de abajo.
    expect(pixel(drawProp(square(), set(), 0.75, { animations: [scrolls()], frame: 1 })!, 1, 1)).toEqual([0, 0, 255, 255]);
    // Transparente del todo, nada.
    expect(drawProp(square(), set(), 0.75, { animations: [fades()], frame: 1 })).toBeNull();
    // Media vuelta: lo de abajo queda arriba.
    expect(pixel(drawProp(square(), set(), 0.75, { turn: 2 })!, 1, 1)).toEqual([0, 0, 255, 255]);
    // Un hueso que se mueve mueve el dibujo.
    const still = drawProp(square(), set(), 0.75, { animations: [joints(1, [u32(1)])] });
    expect(still).toMatchObject({ width: 32, height: 32 });
  });

  it('sus animaciones salen de su lista, sin las que no están', () => {
    const { source } = world();
    expect(propAnimations(source, 111)).toHaveLength(2);
    expect(propAnimations(source, 999)).toEqual([]);
  });

  it('en la lámina van todos con la misma esquina, ocho por fila', () => {
    const drawn = drawProp(square(), set(), 0.75)!;
    const { sheet, ...box } = propSheet([{ ...drawn, x: -10 }, null, ...Array.from({ length: 8 }, () => drawn)]);
    expect(box).toEqual({ x: -16, y: -16, width: 38, height: 32 });
    expect([sheet.width, sheet.height]).toEqual([38 * 8, 64]);
    expect([pixel(sheet, 0, 0)[3], pixel(sheet, 6, 0)[3], pixel(sheet, 38, 0)[3], pixel(sheet, 0, 32)[3]]).toEqual([0, 255, 0, 255]);
  });
});

describe('los mecanismos de cada gimnasio', () => {
  it('un mapa cualquiera no tiene', () => {
    expect(machinesOf(world(), place('NewBark'), frame)).toBeNull();
  });

  it('Pegaso: dos sitios en el mismo punto, que se cierran por lados distintos', () => {
    const { machines: [lift], sheets } = of('VioletGym', world());
    expect(lift?.places.map((p) => p.rides?.[0]?.to)).toEqual([1, 0]);
    expect(lift?.places[0]?.x).toBe(lift?.places[1]?.x);
    expect(lift?.places[0]?.rides?.[0]?.at).toEqual([14, 18]);
    expect(sheets.map((s) => s.path)).toEqual(['machines/violet_lift.png']);
  });

  it('Azalea: cuatro arañas con doce paradas, y cada interruptor con lo suyo', () => {
    const { machines } = of('AzaleaGym', world([{ id: 116, at: [0, 0, 0] }, { id: 115, at: [16, 0, 0] }]));
    expect(machines).toHaveLength(6);
    // La cuerda del interruptor 1 cambia de dibujos con el bit 0, y la del 2, con el 1.
    expect(machines.slice(0, 2).map((m) => m.places.map((p) => p.clip?.drawings[0]))).toEqual([[0, 4, 0, 4], [0, 0, 4, 4]]);
    const spider = machines[2]!;
    expect(spider.places).toHaveLength(12);
    // De la primera parada solo se sale hacia arriba, con cualquier interruptor; y de la novena no se va a ninguna sin él.
    expect(spider.places[0]?.rides?.map((r) => [r.to, r.board, r.leave, r.when?.value])).toEqual([0, 1, 2, 3].map((value) => [4, 'up', 'up', value]));
    expect(spider.places[4]?.rides?.[0]).toMatchObject({ to: 0, board: 'down', leave: 'down' });
    expect(spider.places[8]?.rides).toEqual([]);
    expect(spider.places[9]?.rides?.map((r) => [r.to, r.when?.value])).toEqual([[6, 1], [7, 0]]);
  });

  it('Endrino: las plataformas, con los botones y el suelo de cada sitio', () => {
    const { machines, sheets } = of('BlackthornGym', world([], () => ({ blocked: false, behavior: 0 })));
    // Sin lava alrededor no se mueven: un solo sitio cada una.
    expect(machines.map((m) => m.places.length)).toEqual([1, 1, 1]);
    expect(machines[0]?.places[0]?.opens).toHaveLength(18);
    expect(machines[0]?.places[0]?.rides?.[0]).toMatchObject({ to: 0, thud: 'seq_se_gs_gondora_kabehit' });
    expect(sheets).toHaveLength(2);
    // Con lava por todas partes del corral, se va de lado y gira.
    const free = of('BlackthornGym', world([], (x, z) => ({ blocked: false, behavior: x > 6 && x < 20 && z > 68 && z < 82 ? 44 : 0 })));
    const rides = free.machines[0]?.places.flatMap((p) => p.rides ?? []) ?? [];
    expect(rides.some((r) => r.clip && !r.thud && r.clip.drawings.length === 5)).toBe(true);
    expect(rides.some((r) => r.path && r.speed === 8)).toBe(true);
  });

  it('Cianosa y Carmín: la cascada se queda recogida y las verjas, abiertas, no se ven', () => {
    const { machines: [winch, falls] } = of('CianwoodGym', world([{ id: 173, at: [0, 0, 0] }, { id: 175, at: [0, 0, 0] }]));
    expect(winch?.places[1]?.arrive?.clip?.drawings).toHaveLength(12);
    expect(falls?.places[1]?.clip?.drawings).toEqual([23]);
    const { machines: gates } = of('VermilionGym', world([{ id: 199, at: [0, 0, 0] }, { id: 200, at: [0, 0, 0] }]));
    expect(gates.map((g) => [g.variable, g.places[1]?.clip])).toEqual([['VAR_MACHINE_GATE_1', undefined], ['VAR_MACHINE_GATE_2', undefined]]);
    // Sin el adorno en el mapa, no se puede.
    expect(() => of('VermilionGym', world())).toThrow('falta 199');
  });

  it('Fucsia: los muros de la tabla, cada uno con su modelo', () => {
    const { flashes, machines } = of('FuchsiaGym', world());
    expect(machines).toEqual([]);
    expect(flashes?.clips).toHaveLength(12);
    expect(flashes?.cells).toEqual([{ x: 3, y: 3, on: 'bump', clip: 3, left: 4 * 16 + 8 - 16, top: 2 * 16 + 8 - 16 }]);
  });

  it('Verde: brillan las casillas que deslizan y no están cerradas', () => {
    const { flashes } = of('ViridianGym', world([], (x, z) => (z === 2 && x < 5 ? { blocked: x === 4, behavior: 62 + x } : null)));
    // En la fila 2 de la matriz: 63 (nada), 64 (este), 65 (oeste) y 66 (cerrada).
    expect(flashes?.cells.map((c) => [c.x, c.y, c.clip])).toEqual([[1, 0, 2], [2, 0, 0]]);
  });

  it('un adorno sin texturas es un fallo', () => {
    const bare = { ...world(), source: sourceOf({ ...files, 'files/a/1/4/8': narcOf(...Array.from({ length: 201 }, () => nitroOf('BMD0', squareModel('m', 32, 0)))) }) } as never;
    expect(() => of('CianwoodGym', bare)).toThrow('no lleva texturas');
  });
});
