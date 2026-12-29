import { afterEach, describe, expect, it } from 'vitest';
import type { ArcadeBoard, HallBoard, PadButton } from '@pokejs/pokeengine';
import { moveHallCursor, nextPanel } from '../../../packages/pokeengine/src/menus/ChallengeBoards';
import { go, sees } from './kanto';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

/** Las pantallas de los retos, tal como se le piden al que las enseña. */
interface Boards { chooseHallCell(board: HallBoard): Promise<number>; spinArcadeBoard(board: ArcadeBoard): Promise<number> }
const boards = (): Boards => (s.app.scripts as unknown as { presenter: Boards }).presenter;
const enter = async (map: string, x: number, y: number): Promise<void> => { s = await at('johto/29-red', { heartgold: true, at: [map, x, y, 'up'] }); };
/** Dieciocho casillas: la primera al máximo, y la última, la del jefe. */
const table = (boss: boolean): HallBoard => ({ cells: Array.from({ length: 18 }, (_, i) => ({ type: i === 17 ? null : 'normal', name: i === 17 ? '???' : `TYPE${i}`, rank: i === 0 ? 10 : i % 9 })) as never, initial: 1, boss, party: s.app.session.requirePlayer().data.party.slice(0, 1) });

describe('la tabla de la Mansión', () => {
  it('el cursor da la vuelta por los cuatro lados y pasa la casilla ancha de una vez', () => {
    const path = (from: number, ...buttons: PadButton[]): number => buttons.reduce((spot, b) => moveHallCursor(spot, b, from), from);
    expect([path(0, 'left'), path(3, 'right'), path(1, 'up'), path(16, 'down'), path(5, 'down'), path(5, 'right'), path(6, 'left'), path(9, 'up')]).toEqual([3, 0, 17, 0, 9, 6, 5, 5]);
    // La ancha ocupa dos: a los lados se sale de ella, y al subir se vuelve a la columna de la que se vino.
    expect([path(16, 'right', 'right'), path(19, 'left', 'left'), path(14, 'down', 'up'), path(13, 'down', 'up'), path(19, 'left', 'up')]).toEqual([19, 16, 14, 13, 14]);
  });

  it('se elige un tipo, se mira la ficha y, si toca, se mete en medio la jefa', async () => {
    await enter('BattleFrontierBattleHall', 8, 9);
    const done = boards().chooseHallCell(table(true));
    await sees(s, 'TYPE5');
    // La primera ya está al máximo: no se deja.
    await go(s, ['left', 'a']);
    await s.run(40);
    expect(s.texts().some((t) => t === 'YES')).toBe(false);
    // La ancha: la ficha del Pokémon; y se vuelve a la tabla.
    await go(s, ['right', 'up', 'a']);
    await s.until('la ficha', () => !s.texts().includes('TYPE5'), 600);
    await s.run(60);
    await go(s, ['b'], 'TYPE5');
    // Se dice que no, y luego que sí a la de la fila de encima.
    await go(s, ['up', 'a'], 'YES');
    await go(s, ['b']);
    await s.run(40);
    await go(s, ['a'], 'YES');
    await go(s, ['a']);
    // La jefa lo interrumpe: solo se la puede elegir a ella, pero cuenta la de antes.
    for (let i = 0; i < 40 && !s.texts().includes('YES'); i++) await go(s, ['a']);
    await go(s, ['a']);
    expect(await s.finish('la tabla', done, 600)).toBe(13);
    expect(s.errors).toEqual([]);
  });

  it('sin jefa, con decir que sí basta', async () => {
    await enter('BattleFrontierBattleHall', 8, 9);
    const done = boards().chooseHallCell(table(false));
    await sees(s, 'TYPE5');
    await go(s, ['a'], 'YES');
    await go(s, ['a']);
    expect(await s.finish('la tabla', done, 600)).toBe(1);
  });
});

describe('la ruleta del salón recreativo', () => {
  const panels = [0, 5, 6, 8, 9, 14, 17, 18, 21, 22, 23, 24, 27, 28, 30, 31];

  it('el cursor va a la de al lado o, a su aire, a cualquiera', () => {
    expect([nextPanel(3, false, 16), nextPanel(15, false, 16), nextPanel(3, true, 16, () => 0.5)]).toEqual([4, 0, 8]);
  });

  it.each([[false, true], [true, false]])('salta de una casilla a otra hasta que se pulsa A, o se para sola (al azar: %s)', async (random, press) => {
    await enter('BattleFrontierBattleArcade', 8, 9);
    const done = boards().spinArcadeBoard({ panels, delay: 8, random });
    if (press) {
      await s.run(180);
      await go(s, ['a']);
    }
    const spot = await s.finish('la ruleta', done, 1500);
    expect(spot).toBeGreaterThanOrEqual(0);
    expect(spot).toBeLessThan(16);
    expect(s.errors).toEqual([]);
  });
});

describe('el Frente Batalla de Johto', () => {
  it.each([
    ['BattleTower', 15, 9, 'Script_D31R0201_000'],
    ['BattleFrontierBattleFactory', 6, 9, 'Script_D32R0301_000'],
    ['BattleFrontierBattleHall', 8, 9, 'Script_D32R0401_000'],
    ['BattleFrontierBattleCastle', 8, 9, 'Script_D32R0501_000'],
    ['BattleFrontierBattleArcade', 8, 9, 'Script_D32R0601_000'],
  ] as const)('en %s se va del mostrador al combate', async (map, x, y, label) => {
    await enter(map, x, y);
    void s.app.scripts.run(label, null);
    for (let i = 0; i < 200 && !s.phaser.scene.isActive('BattleScene'); i++) {
      await s.run(25);
      const now = s.texts().join('/');
      // Los de alquiler se cogen uno a uno; en la pantalla del equipo, el cursor salta solo a CONFIRM tras el tercero.
      if (now.includes('RENTAL')) await go(s, now.includes('OTHERS') ? ['down', 'a', 'right'] : ['a']);
      else if (now.includes('CONFIRM')) await go(s, map.includes('Hall') ? ['a', 'a', 'a'] : ['a', 'a', 'down', 'a', 'a', 'down', 'a', 'a', 'a']);
      // El mostrador del Castillo: SELF, OPPONENT y, abajo, BATTLE.
      else if (now.includes('OPPONENT')) await go(s, ['down', 'down', 'a']);
      else await s.press('a');
    }
    expect(s.phaser.scene.isActive('BattleScene')).toBe(true);
    // En una sala de las instalaciones, y con el equipo de siempre guardado aparte.
    expect(s.app.session.requirePlayer().data.location.mapId).toMatch(/^ChallengeRoom/);
    expect(s.app.session.requirePlayer().data.frontier?.savedParty?.length).toBeGreaterThan(0);
    expect(s.errors).toEqual([]);
  });
});
