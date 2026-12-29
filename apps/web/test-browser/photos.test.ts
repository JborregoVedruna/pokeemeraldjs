import { afterEach, describe, expect, it } from 'vitest';
import { movePhotoCursor, photoCell } from '../../../packages/pokeengine/src/overworld/PhotoScreens';
import { go, sees } from './kanto';
import { at, orders } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

describe('las fotos', () => {
  it('el cursor va por la libreta de casilla en casilla y pasa de hoja por los lados', () => {
    // Primero va toda la página de la izquierda: la 6 es la primera de la derecha.
    expect([0, 1, 5, 6, 11, 12].map(photoCell)).toEqual([[0, 0], [1, 0], [1, 2], [2, 0], [3, 2], [0, 0]]);
    expect([movePhotoCursor(0, 'right', 36), movePhotoCursor(1, 'right', 36), movePhotoCursor(7, 'right', 36), movePhotoCursor(12, 'left', 36), movePhotoCursor(0, 'left', 36)]).toEqual([1, 6, 12, 7, 0]);
    expect([movePhotoCursor(0, 'down', 36), movePhotoCursor(0, 'up', 36), movePhotoCursor(4, 'down', 36)]).toEqual([2, 4, 0]);
    // Donde no hay foto no se va: se salta el hueco, se va a la primera de la otra hoja o se queda.
    expect([movePhotoCursor(0, 'up', 3), movePhotoCursor(11, 'right', 13), movePhotoCursor(1, 'right', 6), movePhotoCursor(0, 'down', 1)]).toEqual([2, 12, 1, 0]);
  });

  it('se hacen, se miran, se cambian de sitio y se borran', async () => {
    s = await at('johto/06-goldenrod', { heartgold: true });
    const photos = () => s.app.session.requirePlayer().data.photos ?? [];
    for (const index of [0, 2, 33]) {
      const done = orders(s, ['setvar', 'VAR_0x8004', index], ['fadescreen', 1], ['special', 'TakePhoto'], ['fadescreen', 0]);
      await s.run(60);
      await s.finish('la foto', done);
    }
    expect(photos().map((p) => p.map)).toEqual(['NewBark', 'CeladonDepartmentStore4F', 'Route41']);
    let open = true;
    const album = s.app.scripts.photos.open().then(() => { open = false; });
    await s.run(90);
    await go(s, ['right', 'a']);
    await sees(s, 'VIEW');
    await go(s, ['a']);
    await sees(s, 'CELADON');
    await s.run(40);
    await go(s, ['right']);
    await sees(s, 'ROUTE 41');
    await s.run(40);
    await go(s, ['b']);
    await s.run(60);
    // La tercera, a la primera casilla.
    await go(s, ['a', 'down', 'a']);
    await sees(s, 'Switch with');
    await go(s, ['a', 'up', 'a']);
    await sees(s, 'were');
    expect(photos().map((p) => p.map)).toEqual(['Route41', 'CeladonDepartmentStore4F', 'NewBark']);
    await go(s, ['b', 'a', 'down', 'down', 'a']);
    await sees(s, 'delete');
    await go(s, ['a']);
    expect(photos().map((p) => p.map)).toEqual(['CeladonDepartmentStore4F', 'NewBark']);
    await go(s, ['b']);
    await s.finish('el álbum', album);
    await s.run(30);
    expect([open, s.errors]).toEqual([false, []]);
  });
});
