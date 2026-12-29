import { describe, expect, it } from 'vitest';
import type { SealCaseController } from '@pokejs/core';
import { JOHTO, badTexts, hasJohto, startGame } from './harness';

type Step = (box: SealCaseController, at: number) => { readonly capsule: number } | null;
/** Una partida en Pueblo Azalea en la que la pantalla de las cápsulas hace lo que se le diga, y se elige el Pokémon de esos huecos. */
const sealed = async (steps: Step[] = [], picks: number[] = [], answers: object = {}) => {
  const game = await startGame('johto/04-azalea', { openSealCase: async (box: SealCaseController, at: number) => steps.shift()?.(box, at) ?? null, choosePartyMon: async () => picks.shift() ?? -1, ...answers } as never, 1, {}, JOHTO);
  return { game, service: game.app.scripts.seals, player: () => game.app.session.requirePlayer() };
};

describe.runIf(hasJohto)('los sellos de las Poké Balls', () => {
  it('se dan, se diseñan las cápsulas y se le ponen a un Pokémon', async () => {
    const { service, player } = await sealed([
      (box, at) => {
        expect([at, box.capsules().length, box.seals(0)]).toEqual([0, 12, [{ id: 1, name: 'Heart Seal A', count: 3 }]]);
        // Sin nadie que la lleve, se prueba con el primero del equipo.
        expect(box.preview(3)?.front).toMatch(/front\.png$/);
        box.save(3, [{ id: 1, x: 5, y: 5 }]);
        expect(box.seals(0)[0]?.count).toBe(2);
        return { capsule: 3 };
      },
      (box, at) => {
        expect([at, box.capsules()[3]?.wearer?.icon]).toEqual([3, expect.stringMatching(/icon\.png$/)]);
        // Al cambiarla, cambia también la de su bola.
        box.save(3, [{ id: 1, x: 0, y: 0 }, { id: 1, x: 9, y: 9 }]);
        expect(player().data.party[0]?.capsule).toEqual({ id: 3, seals: [{ id: 1, x: 0, y: 0 }, { id: 1, x: 9, y: 9 }] });
        // De la 3 a la 0, y su Pokémon con ella.
        box.shift(3, 0);
        expect([player().data.party[0]?.capsule?.id, player().data.sealCase?.capsules.map((c) => c.length)]).toEqual([0, [2, 0, 0, 0]]);
        box.shift(3, 0);
        expect(player().data.party[0]?.capsule?.id).toBe(3);
        box.remove(3);
        expect([player().data.party[0]?.capsule, box.capsules()[3]?.wearer]).toEqual([undefined, null]);
        // Con B en el equipo no se la pone a nadie.
        return { capsule: 1 };
      },
      () => null,
    ], [0, -1]);
    expect(service.empty).toBe(true);
    await service.give(1, 3);
    expect([service.count(1), service.count(2), service.empty]).toEqual([3, 0, false]);
    await service.open();
    expect(player().data.party.every((mon) => !mon.capsule)).toBe(true);
  });

  it('los guiones los dan, los cuentan y dicen sus nombres', async () => {
    const { game, service } = await sealed();
    const ids = await service.giveRandom();
    expect(ids.every((id) => id >= 1 && id <= 77 && service.count(id) > 0)).toBe(true);
    // Quien regala tres al azar dice cómo se llaman.
    const before = game.said.length;
    await game.app.scripts.run('Script_T26R0501_At0071', null);
    expect(game.said.slice(before).join(' ')).toMatch(/Seal/);
    // Los tres de antes y los tres del guion.
    const owned = (): number => Object.values(service.box.owned).reduce((all, n) => all + n, 0);
    expect(owned()).toBe(6);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('en el PC salen siempre; sin ningún sello, se dice', async () => {
    let opened = 0;
    let menus = 0;
    // Se entra en las cápsulas una vez, y a la segunda se sale.
    const choose = async (_text: string, options: readonly string[]) => (options.includes('BALL CAPSULES') && menus++ === 0 ? options.indexOf('BALL CAPSULES') : -1);
    const { game, service } = await sealed([() => (opened++, null), () => (opened++, null)], [], { choose });
    const pc = (): Promise<void> => game.app.scripts.run('EventScript_AccessPlayersPC', null);
    await pc();
    expect([opened, menus > 0]).toEqual([0, true]);
    menus = 0;
    await service.give(1, 1);
    await pc();
    expect(opened).toBe(1);
    expect(badTexts(game.said)).toEqual([]);
  });
});

it('sin sellos en el juego, no se da ni se abre nada', async () => {
  const game = await startGame('01-littleroot');
  const { seals } = game.app.scripts;
  await seals.give(1, 1);
  await seals.open();
  expect([await seals.giveRandom(), seals.empty]).toEqual([[0, 0, 0], true]);
});
