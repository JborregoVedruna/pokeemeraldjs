import { describe, expect, it } from 'vitest';
import { flipFrames } from '../src/menus/cardFlip';

describe('la vuelta de la ficha de entrenador', () => {
  it('se cierra en 11 fotogramas y se abre en 16', () => {
    const [down, up] = [flipFrames('down'), flipFrames('up')];
    expect([down.length, down[0]?.top, down.at(-1)?.top]).toEqual([11, 7, 77]);
    expect([up.length, up[0]?.top, up.at(-1)?.top]).toEqual([16, 72, 0]);
    expect(down.at(-1)?.lines).toHaveLength(6);
    // Abierta del todo, cada línea en su sitio y sin oscurecer.
    expect(up.at(-1)?.lines).toEqual(Array.from({ length: 160 }, (_, i) => i));
    expect([up.at(-1)?.dark, down.at(-1)?.dark]).toEqual([0, 11 / 16]);
  });
});
