import { describe, expect, it } from 'vitest';
import { CryNeedle, glowTiles, searchMove, waveY } from '../src/menus/pokedex/dexLogic';

describe('pantallas de la Pokédex', () => {
  it('el brillo de una zona la llena y rodea sus casillas con bordes y esquinas', () => {
    const glow = Object.fromEntries(Array.from({ length: 256 }, (_, i) => [i, i]));
    const tiles = glowTiles({ layout: [['A', 'A', 'B']], glow }, new Set(['A']));
    const at = (x: number, y: number): number => tiles[y * 32 + x]!;
    expect([at(1, 2), at(2, 2)]).toEqual([16, 16]);
    // A la izquierda, borde; arriba, borde superior; en las puntas, la esquina.
    expect([at(0, 2), at(3, 2), at(1, 1), at(2, 3)]).toEqual([2, 1, 8, 4]);
    expect([at(0, 1), at(3, 1), at(0, 3), at(3, 3)]).toEqual([16, 64, 32, 128]);
    expect(at(5, 2)).toBe(0);
  });

  it('la onda va de arriba abajo con el silencio en el centro, y la aguja sube con el pico y vuelve', () => {
    expect([waveY(0), waveY(-100), waveY(125)]).toEqual([28, 6, 55]);
    const needle = new CryNeedle();
    const loud = new Array<number>(16).fill(120);
    needle.update(1, loud);
    expect(needle.rotation).toBe(32);
    needle.update(2, loud);
    expect(needle.rotation).toBe(27);
    for (let i = 0; i < 120; i++) needle.update(0, loud);
    expect(needle.rotation).toBe(32);
  });

  it('en la búsqueda, CAMBIAR solo llega al orden, el modo y OK, y sin la nacional no hay modo', () => {
    expect(searchMove('color', 'down', 'search', false)).toBe('type1');
    expect(searchMove('type1', 'right', 'search', false)).toBe('type2');
    expect(searchMove('type2', 'up', 'search', false)).toBe('color');
    expect(searchMove('order', 'up', 'shift', true)).toBeNull();
    expect(searchMove('order', 'down', 'shift', true)).toBe('mode');
    expect(searchMove('order', 'down', 'search', false)).toBe('ok');
    expect(searchMove('ok', 'down', 'search', true)).toBeNull();
  });
});
