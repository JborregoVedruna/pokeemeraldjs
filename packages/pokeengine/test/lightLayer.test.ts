import { describe, expect, it, vi } from 'vitest';
import { lightCircles } from '../src/overworld/LightLayer';

// Solo se prueban las cuentas: no hace falta pantalla.
vi.mock('phaser', () => ({ default: { Scene: class {}, GameObjects: { Container: class {} } } }));

describe('las luces de un mapa a oscuras', () => {
  it('alumbra quien se dibuja con la hoja que lleva luz, mientras se le vea', () => {
    /** Un personaje con esa hoja. */
    const one = (key: string, x: number, visible = true) => ({ x, y: 100, visible, texture: { key } });
    // El segundo ya la ha apagado (otra hoja) y al tercero no se le ve.
    expect(lightCircles([one('vela', 10), one('sin_vela', 20), one('vela', 30, false)], { vela: 40 })).toEqual([{ x: 10, y: 88, radius: 40 }]);
    expect(lightCircles([], { vela: 40 })).toEqual([]);
  });
});
