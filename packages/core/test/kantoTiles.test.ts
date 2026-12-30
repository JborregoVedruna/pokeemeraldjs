import { describe, expect, it } from 'vitest';
import { forcedMovementFor, isDirectionBlocked, regionMapFor, regionMapGrid, regionMaps, type RegionMapData } from '../src/index';

describe('casillas de otros juegos', () => {
  it('las que hacen girar empujan en su dirección', () => {
    expect(forcedMovementFor('spin_left')).toMatchObject({ direction: 'left', spin: true });
    expect(forcedMovementFor('stop_spinning')).toBeNull();
  });

  it('los lados cerrados no dejan salir por ellos ni entrar desde fuera', () => {
    expect(isDirectionBlocked('impassable_north', 'normal', 'up')).toBe(true);
    expect(isDirectionBlocked('normal', 'impassable_north', 'down')).toBe(true);
    expect(isDirectionBlocked('impassable_north', 'normal', 'down')).toBe(false);
    expect(isDirectionBlocked('normal', 'normal', 'up')).toBe(false);
  });

  it('qué zona hay en cada casilla de la pantalla: de dos que se pisan, la pequeña', () => {
    const zone = (id: string, x: number, y: number, width: number, height: number) => ({ id, name: id, x, y, width, height });
    const data = { origin: { x: 1, y: 2 }, sections: { GRANDE: zone('GRANDE', 0, 0, 3, 2), CHICA: zone('CHICA', 1, 0, 1, 1) } } as unknown as RegionMapData;
    expect(regionMapGrid(data, { x: 1, y: 2 }, 4, 3)).toEqual([['GRANDE', 'CHICA', 'GRANDE', ''], ['GRANDE', 'GRANDE', 'GRANDE', ''], ['', '', '', '']]);
    // Contando desde la esquina de la pantalla, corrida lo que empieza la rejilla.
    expect(regionMapGrid(data, { x: 0, y: 1 }, 2, 2)).toEqual([['', ''], ['', 'GRANDE']]);
  });

  it('cada parte de la región enseña solo sus zonas', () => {
    const section = (id: string) => ({ id, name: id, x: 0, y: 0, width: 1, height: 1 });
    const data = { image: 'a.png', title: 'A', aliases: { CUEVA: 'ISLA' }, sections: { PUEBLO: section('PUEBLO'), ISLA: section('ISLA') }, areas: [{ image: 'b.png', title: 'B', sections: ['ISLA'] }] } as unknown as RegionMapData;
    expect(Object.keys(regionMapFor(data, 'PUEBLO').sections)).toEqual(['PUEBLO']);
    expect(regionMapFor(data, 'CUEVA')).toMatchObject({ image: 'b.png', title: 'B' });
    const { areas: _areas, ...plain } = data;
    expect(regionMapFor(plain, 'PUEBLO')).toBe(plain);
    // Todos a la vez, y el único si no hay más.
    expect(regionMaps(data).map((m) => [m.image, ...Object.keys(m.sections)])).toEqual([['a.png', 'PUEBLO'], ['b.png', 'ISLA']]);
    expect(regionMaps(plain)).toEqual([plain]);
  });
});
