import { describe, expect, it, vi } from 'vitest';
import { petrify, stoneTexture } from '../src/overworld/stone';

describe('las estatuas de piedra', () => {
  it('los colores pasan a grises según su claridad; lo transparente no se toca', () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255, 9, 8, 7, 0]);
    petrify(rgba);
    const [red, black, white] = [0, 4, 8].map((i) => [...rgba.slice(i, i + 3)]);
    expect([black, white]).toEqual([[56, 58, 66], [216, 218, 226]]);
    expect(red![0]).toBe(104);
    expect([...rgba.slice(12)]).toEqual([9, 8, 7, 0]);
  });

  /** Unas texturas de mentira: `known`, las que hay. */
  const sceneWith = (known: string[], canvas: unknown = null) => ({
    textures: {
      exists: (key: string) => known.includes(key), createCanvas: vi.fn(() => canvas),
      get: () => ({ getSourceImage: () => ({ width: 2, height: 1 }), getFrameNames: () => ['0', '1'], get: (name: string) => ({ cutX: Number(name), cutY: 0, cutWidth: 1, cutHeight: 1 }) }),
    },
  });

  it('la hoja se copia una vez, con sus mismos cuadros', () => {
    const canvas = { context: { drawImage: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 0]) }), putImageData: vi.fn() }, add: vi.fn(), refresh: vi.fn() };
    const scene = sceneWith(['hoja'], canvas);
    expect(stoneTexture(scene as never, 'hoja')).toBe('hoja:stone');
    expect(canvas.add.mock.calls).toEqual([['0', 0, 0, 0, 1, 1], ['1', 0, 1, 0, 1, 1]]);
    expect(canvas.context.putImageData).toHaveBeenCalledWith({ data: new Uint8ClampedArray([56, 58, 66, 255, 0, 0, 0, 0]) }, 0, 0);
    const again = sceneWith(['hoja', 'hoja:stone']);
    expect([stoneTexture(again as never, 'hoja'), again.textures.createCanvas.mock.calls.length]).toEqual(['hoja:stone', 0]);
  });

  it('sin la hoja o sin lienzo, la clave de siempre', () => {
    expect([stoneTexture(sceneWith([]) as never, 'hoja'), stoneTexture(sceneWith(['hoja']) as never, 'hoja')]).toEqual(['hoja', 'hoja']);
  });
});
