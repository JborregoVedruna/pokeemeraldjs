import { describe, expect, it } from 'vitest';
import type { RecapPress, RecapScreen } from '@pokejs/core';
import { badTexts, hasKanto, KANTO, startGame, type Answers, type Game, type Spot } from './harness';

/** La pantalla del resumen, con todo lo que ha contado. */
const screen = (press: () => Promise<RecapPress> = () => new Promise(() => undefined)): { readonly told: string[]; readonly closed: boolean[]; readonly answers: Answers } => {
  const told: string[] = [];
  const closed: boolean[] = [];
  const recap: RecapScreen = { header: () => undefined, describe: (t) => void (t !== null && told.push(t)), press, close: async (o) => void closed.push(o.mapName) };
  // `openRecap` no espera: contesta en el momento.
  return { told, closed, answers: { openRecap: () => recap } };
};
const HOUSE: Spot = { mapId: 'PalletTown_PlayersHouse_1F_Frlg', position: { x: 4, y: 7 }, facing: 'down' };
const start = async (spot: Spot, patch: Record<string, unknown>, answers: Answers, base = KANTO): Promise<Game> => {
  const game = await startGame(null, { showMessage: async () => true, ...answers }, 7, {}, base);
  await game.moveTo('05-gym-roxanne', spot, patch);
  return game;
};
/** Guarda y vuelve a cargar. */
const again = async (game: Game): Promise<void> => {
  expect(await game.send({ type: 'game.save', slot: 'y' })).toBe(true);
  expect(await game.send({ type: 'game.load', slot: 'y' })).toBe(true);
};

describe.skipIf(!hasKanto)('el resumen de la aventura', () => {
  it('salir de casa y pasear se cuenta al continuar, y se acaba donde se guardó', async () => {
    const { told, closed, answers } = screen();
    const game = await start(HOUSE, { flags: [] }, answers);
    for (let i = 0; i < 3 && !game.at().startsWith('PalletTown_Frlg'); i++) await game.walk('down');
    expect(game.at()).toMatch(/^PalletTown_Frlg /);
    await game.walk('down', 'down');
    const [at, before] = [game.at(), game.calls.length];
    await again(game);
    const name = game.app.session.requirePlayer().data.name;
    expect(told).toEqual([`${name} rested comfortably at home.`, `And ${name} saved the game at this\nlocation: PALLET TOWN.`]);
    expect(closed).toEqual([false]);
    // Se ve el paseo, y luego la partida sigue donde estaba, con las escenas para la próxima vez.
    expect(game.calls.slice(before)).toEqual(expect.arrayContaining(['showMap', 'play']));
    expect([game.at(), game.app.session.mode, game.app.session.recapping]).toEqual([at, 'overworld', false]);
    expect(game.app.session.requirePlayer().data.recap).toHaveLength(1);
    await game.walk('left');
    expect(badTexts(told)).toEqual([]);
  });

  it('la enfermera, los objetos, el equipo y el PC, con sus nombres', async () => {
    const { told, answers } = screen();
    const game = await start({ mapId: 'ViridianCity_PokemonCenter_1F_Frlg', position: { x: 7, y: 4 }, facing: 'up' }, { flags: ['FLAG_SYS_GAME_CLEAR', 'FLAG_IS_CHAMPION'], inventory: { items: [{ itemId: 'potion', quantity: 3 }], poke_balls: [], tm_hm: [], berries: [], key_items: [] } }, answers);
    expect(await game.send({ type: 'party.reorder', from: 0, to: 1 })).toBe(true);
    await game.app.scripts.run('EventScript_PkmnCenterNurse_TakeAndHealPkmn_Frlg');
    expect(await game.send({ type: 'party.give_item', partyIndex: 0, itemId: 'potion' as never })).toBe(true);
    expect(await game.send({ type: 'party.take_item', partyIndex: 0 })).toBe(true);
    await again(game);
    expect(told).toHaveLength(5);
    expect(told[0]).toMatch(/switched the POKéMON\n\S+ with \S+\./);
    expect(told[1]).toBe('POKéMON were fully restored\nat a POKéMON CENTER.');
    expect([told[2], told[3]].every((t) => t?.toUpperCase().includes('POTION'))).toBe(true);
    expect(badTexts(told)).toEqual([]);
  });

  it('un objeto de la historia y un salvaje; con B se deja y sale el cartel del mapa', async () => {
    const { told, answers } = screen();
    const game = await start({ mapId: 'Route1_Frlg', position: { x: 12, y: 20 }, facing: 'down' }, { flags: ['FLAG_SYS_GAME_CLEAR'] }, answers);
    // Es privado: así no hay que buscarlo en la hierba.
    await (game.app.scripts as unknown as { startBattle(wild: object, how: object): Promise<void> }).startBattle({ slot: { speciesId: 'pidgey', minLevel: 2, maxLevel: 2, rate: 1 }, level: 2, method: 'land' }, { canEscape: true });
    await game.send({ type: 'player.interact' });
    await again(game);
    expect(told[0]?.toUpperCase()).toMatch(/PIDGEY[\s\S]*ROUTE 1\./);
    const stop = screen(async () => 'stop');
    const other = await start(HOUSE, { recap: game.app.session.requirePlayer().data.recap }, stop.answers);
    expect([stop.closed, other.app.session.mode]).toEqual([[true], 'overworld']);
  });

  it('Esmeralda no lo tiene', async () => {
    const { told, answers } = screen();
    const game = await startGame('05-gym-roxanne', answers);
    await game.walk('down', 'left');
    await again(game);
    expect([told, game.app.session.requirePlayer().data.recap]).toEqual([[], undefined]);
  });
});
