import { afterEach, describe, expect, it } from 'vitest';
import { moveAreaCursor } from '../../../packages/pokeengine/src/overworld/SafariAreaScreens';
import { go, sees } from './kanto';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

/** Una partida dentro de la Zona Safari, con esas zonas y todos los lotes de objetos. */
const inside = (lots = 4, spot: readonly [string, number, number, string] = ['SafariZoneEntranceExterior', 16, 16, 'up']): Promise<Stage> => at('johto/19-elite-four', {
  heartgold: true, at: spot,
  player: (p) => ({
    ...p, flags: [...(p['flags'] as string[]), 'FLAG_SYS_SAFARI_MODE'], safari: { balls: 30, steps: 0, caught: 0, pokeblocksUsed: 0 },
    safariAreas: { areas: [0, 7, 1, 5, 3, 6].map((area) => ({ area, objects: [] })), days: Array.from({ length: 12 }, () => 0), waiting: 0, lots, since: 0, news: [] },
  }),
});
const areas = () => s.app.session.requirePlayer().data.safariAreas?.areas ?? [];
const drawn = (image: string): number => s.phaser.scene.getScene('OverworldScene').children.list.filter((o) => (o as { texture?: { key: string } }).texture?.key === `machine:safari/${image}.png`).length;

describe('la Zona Safari a gusto del jugador', () => {
  it('el cursor da la vuelta por los cuatro lados', () => {
    expect([moveAreaCursor(0, 'left'), moveAreaCursor(5, 'right'), moveAreaCursor(1, 'up'), moveAreaCursor(4, 'down')]).toEqual([2, 3, 4, 1]);
  });

  it('se pone un objeto delante, se choca con él y se quita', async () => {
    s = await inside();
    const placing = s.app.scripts.run('Script_0262_000', null);
    await sees(s, 'Place an object?');
    await go(s, ['a']);
    await sees(s, 'Shrubbery');
    // El último renglón es el de volver, y dice cuántos caben.
    await go(s, ['up']);
    await sees(s, 'There are 30 left');
    await go(s, ['down', 'down', 'down', 'down', 'a']);
    await sees(s, 'Place the Tree?');
    await go(s, ['b', 'a']);
    await sees(s, 'Place the Tree?');
    await go(s, ['a']);
    await sees(s, 'Placed Tree!');
    await go(s, ['a']);
    await s.finish('poner', placing);
    expect(areas()[0]?.objects).toEqual([{ id: 3, x: 16, y: 15 }]);
    expect(drawn('object_192')).toBe(1);
    await s.press('up');
    expect(s.app.session.requirePlayer().position.toJSON()).toEqual({ x: 16, y: 16 });
    // Con A delante se pregunta si quitarlo.
    await go(s, ['a']);
    await sees(s, 'Remove the Tree?');
    // Con NO se queda.
    await go(s, ['b']);
    expect(areas()[0]?.objects).toHaveLength(1);
    await go(s, ['a']);
    await sees(s, 'Remove the Tree?');
    await go(s, ['a']);
    await sees(s, 'Removed the Tree!');
    await go(s, ['a']);
    await s.run(30);
    expect([areas()[0]?.objects, drawn('object_192')]).toEqual([[], 0]);
    expect(s.errors).toEqual([]);
  });

  it('dice por qué no se puede poner uno', async () => {
    s = await inside();
    const list = s.app.scripts.safariAreas.decorate();
    await sees(s, 'Shrubbery');
    for (let i = 0; i < 10; i++) await go(s, ['down']);
    await sees(s, 'Fountain');
    await go(s, ['a']);
    await sees(s, 'Cannot place on land.');
    await go(s, ['b', 'b']);
    expect(await s.finish('la lista', list)).toBe(255);
  });

  it('en el tablero se cambia una zona por otra y dos de sitio', async () => {
    s = await inside(4, ['SafariZoneEntranceInterior', 9, 7, 'up']);
    s.app.session.player = s.app.session.requirePlayer().clearFlag('FLAG_SYS_SAFARI_MODE').setVar('VAR_UNK_4057', 7);
    const { player } = s.app.session;
    const own = player!.data.safariAreas!;
    s.app.session.player = player!.with({ safariAreas: { ...own, areas: own.areas.map((a, i) => (i === 0 ? { ...a, objects: [{ id: 0, x: 5, y: 5 }] } : a)) } });
    const work = s.app.scripts.run('Script_D47R0101_005', null);
    await sees(s, 'turned on');
    await go(s, ['a']);
    await sees(s, 'Plains');
    await go(s, ['a']);
    await sees(s, 'Do what with this Area?');
    await go(s, ['a']);
    await sees(s, 'removed');
    // Primero se deja y luego se dice que sí.
    await go(s, ['b', 'a', 'a', 'a']);
    await sees(s, '1/2');
    await go(s, ['b']);
    await sees(s, 'Plains');
    await go(s, ['a', 'a', 'a']);
    await sees(s, '1/2');
    // A la izquierda de la primera, la otra página.
    await go(s, ['left']);
    await sees(s, 'Marshland');
    await go(s, ['down', 'a']);
    await sees(s, 'Desert');
    // La primera, al sitio de la segunda; y otra que se deja a medias.
    await go(s, ['a', 'down', 'a', 'right', 'a']);
    await s.run(10);
    await go(s, ['a', 'down', 'a', 'left', 'b']);
    await go(s, ['a', 'down', 'down', 'a']);
    await sees(s, 'swapped');
    await go(s, ['a']);
    await s.finish('el tablero', work);
    expect(areas().map(({ area }) => area)).toEqual([7, 11, 1, 5, 3, 6]);
    expect(areas()[1]?.objects).toEqual([]);
    expect(s.errors).toEqual([]);
  });
});
