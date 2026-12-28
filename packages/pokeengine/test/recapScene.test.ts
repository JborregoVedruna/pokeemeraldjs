import { describe, expect, it, vi } from 'vitest';

// Phaser pide un navegador; aquí solo se prueban las cuentas.
vi.mock('phaser', () => ({ default: { Scene: class {}, GameObjects: { Container: class {} }, Scenes: { Events: {} } } }));
const { bandsAt, grayMatrix } = await import('../src/overworld/RecapScene');

/** Un color por la matriz. */
const through = (m: readonly number[], rgb: readonly number[]): number[] => [0, 1, 2].map((row) => [0, 1, 2].reduce((sum, c) => sum + (m[row * 5 + c] ?? 0) * (rgb[c] ?? 0), 0));

describe('la pantalla del resumen de la aventura', () => {
  it('el gris: nada con 0, los tres iguales con 1 y a medias entre medio', () => {
    expect(grayMatrix(0)).toEqual([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]);
    const [r, g, b] = through(grayMatrix(1), [100, 200, 50]);
    expect([g, b]).toEqual([r, r]);
    expect(r).toBeCloseTo(153.665);
    expect(through(grayMatrix(0.5), [100, 200, 50])[1]).toBeCloseTo((200 + 153.665) / 2);
    expect(grayMatrix(1).slice(15)).toEqual([0, 0, 0, 1, 0]);
  });

  it('las bandas se van en dieciséis fotogramas', () => {
    expect([0, 1, 15, 16, 40].map((f) => bandsAt(f).top)).toEqual([16, 15, 1, 0, 0]);
  });
});
