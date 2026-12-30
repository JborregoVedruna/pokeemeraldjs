import { afterAll, describe, expect, it } from 'vitest';
import { framed, readModelPeople } from '../../src/heartgold/modelPeople';
import { drawProp } from '../../src/heartgold/props';
import { texturesOf } from '../../src/heartgold/textures';
import { cleanUp, displayList, modelBlock, narcOf, nitroOf, rgb, sourceOf, squareModel, texBlock, u16, u32, vertex } from './nitro';

afterAll(cleanUp);

/** Un cuadrado rojo de 32 unidades. */
const square = (): Buffer => nitroOf('BMD0', squareModel('m', 32, 0, 't'), texBlock([{ name: 't', format: 4, texels: Buffer.alloc(64, 1) }], [['p', [0, rgb(31, 0, 0)]]]));
const LIST = 'static const MapObjectModelFile sMapObjectModelFiles[3] = {\n    { 0x2, 0x1 },\n    { 0x3, 0x0 },\n    { 0x9, 0x1 },\n};\n';
const files = {
  'src/field/map_object_model_list.c': LIST,
  'include/constants/sprites.h': '#define SPRITE_NONE 0\n#define SPRITE_GATE_LEFT 2\n#define SPRITE_BOX 3\n#define OTHER 9\n',
  'files/a/1/0/3': narcOf(nitroOf('BTX0', Buffer.from('NADA')), square()),
};

describe('los personajes que son un modelo', () => {
  it('salen por su nombre, con su sitio en el centro; sin dibujo o sin nombre, no', () => {
    const people = readModelPeople(sourceOf(files));
    expect([...people.keys()]).toEqual(['gate_left']);
    const { frame, sink } = people.get('gate_left')!;
    // El cuadrado va de -16 a 16: ocho puntos por debajo de los pies.
    expect([frame.width, frame.height, sink]).toEqual([32, 32, 8]);
    expect([...frame.rgba.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
    expect(readModelPeople(sourceOf({})).size).toBe(0);
    expect(readModelPeople(sourceOf({ ...files, 'src/field/map_object_model_list.c': '' })).size).toBe(0);
  });

  it('el que no está centrado se rellena por el otro lado, y el que flota, por debajo', () => {
    const { frame, sink } = framed({ x: -1, y: -4, width: 3, height: 2, rgba: new Uint8Array(24).fill(9) });
    expect([frame.width, frame.height, sink]).toEqual([4, 12, 0]);
    // La primera fila: un hueco a la izquierda y los tres puntos.
    expect([0, 1, 2, 3].map((x) => frame.rgba[x * 4])).toEqual([0, 9, 9, 9]);
    expect(frame.rgba[2 * 4 * 4 + 4]).toBe(0);
  });

  it('una sombra se queda translúcida donde no tiene nada encima', () => {
    // Un cuadrado de medio lado `half` a la altura `y`, todo del mismo color.
    const quad = (half: number, y: number): Buffer => displayList(
      [0x40, u32(1)], [0x22, u16(0, 0)], vertex(-half / 64, y / 64, -half / 64), vertex(-half / 64, y / 64, half / 64), vertex(half / 64, y / 64, half / 64), vertex(half / 64, y / 64, -half / 64), [0x41],
    );
    const file = nitroOf('BMD0', modelBlock('m', {
      materials: [{ name: 'box', texture: 't', palette: 'p' }, { name: 'shade', texture: 't', palette: 'p', alpha: 10 }], shapes: [quad(8, 1), quad(16, 0)], sbc: [0x0b, 4, 0, 5, 0, 4, 1, 5, 1, 1], scale: 64,
    }), texBlock([{ name: 't', format: 4, texels: Buffer.alloc(64, 1) }], [['p', [0, rgb(31, 0, 0)]]]));
    const alphas = (soft: boolean): number[] => {
      const { width, height, rgba } = drawProp(file, texturesOf(file)!, 0, { soft })!;
      return [rgba[3] ?? 0, rgba[(Math.floor(height / 2) * width + Math.floor(width / 2)) * 4 + 3] ?? 0];
    };
    expect(alphas(true)).toEqual([82, 255]);
    expect(alphas(false)).toEqual([255, 255]);
  });
});
