import { describe, expect, it } from 'vitest';
import { storyFrame, trackAt, type StoryLayer } from '../src';

/** Lo que se ve en un fotograma con esa única capa. */
const seen = (frame: number, layer: Partial<StoryLayer>) => storyFrame({ music: 'a', frames: 100, skipFrom: 0, layers: [{ from: 10, to: 20, ...layer }] }, frame);

describe('el guion gráfico de una película', () => {
  it('un valor fijo no cambia, y uno que cambia va en línea recta entre sus fotogramas', () => {
    const track = [[10, 0], [20, 100], [20, 50], [30, 0]] as const;
    expect(trackAt(7, 99)).toBe(7);
    expect([0, 10, 15, 20, 25, 30, 99].map((frame) => trackAt(track, frame))).toEqual([0, 0, 50, 50, 25, 0, 0]);
    expect(trackAt([], 5)).toBe(0);
  });

  it('una capa solo se ve entre sus fotogramas, y si no es del todo transparente', () => {
    expect([9, 10, 19, 20].map((frame) => seen(frame, {}).length)).toEqual([0, 1, 1, 0]);
    expect([10, 14].map((frame) => seen(frame, { alpha: [[0, 0], [8, 2]] })[0]?.alpha)).toEqual([undefined, 1]);
  });

  it('sus valores cuentan desde que sale; el sitio y la ventana, en puntos enteros', () => {
    expect(seen(13, { x: [[0, 0], [4, 10]], y: 5, box: [0, [[0, 0], [2, 9]], 240, 160], hole: [[0, 0], [6, 3]] })[0])
      .toMatchObject({ age: 3, x: 8, y: 5, box: [0, 9, 240, 160], hole: 1.5, cell: 0, scale: 1, turn: 0 });
    expect(seen(13, {})[0]).toMatchObject({ x: 0, y: 0, box: null, hole: null });
  });

  it('con posturas, la última que haya empezado; antes de la primera no se ve', () => {
    const poses = [[2, 4, 10, -10, 0.5, 1], [5, 6, 0, 0, 1, 0]] as const;
    expect(seen(11, { poses })).toEqual([]);
    expect(seen(14, { poses, x: 100, y: 100 })[0]).toMatchObject({ cell: 4, x: 110, y: 90, scale: 0.5, turn: 1 });
    expect(seen(19, { poses })[0]).toMatchObject({ cell: 6 });
  });
});
