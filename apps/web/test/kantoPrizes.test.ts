import { describe, expect, it } from 'vitest';
import { hasKanto, KANTO, readSave, startGame } from './harness';

const ROOM = 'CeladonCity_GameCorner_PrizeRoom_Frlg';
/** Lo que se elige, lo que se paga, lo que se lleva y a qué nivel: lo de Rojo Fuego y, el tercero, el de Verde Hoja. */
const PRIZES = [
  ['ABRA 180 COINS', 180, 'abra', 9], ['CLEFAIRY 500 COINS', 500, 'clefairy', 8], ['PINSIR 2,500 COINS', 2500, 'pinsir', 18],
  ['DRATINI 2,800 COINS', 2800, 'dratini', 18], ['SCYTHER 5,500 COINS', 5500, 'scyther', 25], ['PORYGON 9,999 COINS', 9999, 'porygon', 26],
] as const;

/** Habla con quien da los Pokémon y elige esa línea (−1, salir con B); de las fichas, las que se digan. */
const ask = async (choice: number, coins: number) => {
  const menus: { options: readonly string[]; visible?: number }[] = [];
  const game = await startGame(null, {
    choose: async (_prompt, options, settings) => {
      menus.push({ options, ...(settings?.visible === undefined ? {} : { visible: settings.visible }) });
      return choice;
    },
  }, 7, {}, KANTO);
  const { player } = readSave('kanto/09-celadon') as { player: { flags: string[]; party: unknown[] } };
  await game.moveTo('kanto/09-celadon', { mapId: ROOM, position: { x: 4, y: 4 }, facing: 'up' }, { coins, flags: [...player.flags, 'FLAG_GOT_COIN_CASE'] });
  await game.send({ type: 'player.interact' });
  const after = game.app.session.requirePlayer().data;
  return { menus, coins: after.coins, gained: after.party.slice(player.party.length).map((p) => [p.speciesId, p.level]) };
};

describe.skipIf(!hasKanto)('los premios del Casino de Azulona', () => {
  it.each(PRIZES.map((p, i) => [p[2], i, p] as const))('%s: su precio y su nivel', async (_name, index, [, price, species, level]) => {
    expect(await ask(index, 9999)).toMatchObject({ coins: 9999 - price, gained: [[species, level]] });
  });

  it('seis Pokémon y salir, en una lista que enseña seis filas; ni al salir ni sin fichas dan nada', async () => {
    const options = [...PRIZES.map(([text]) => text), 'NO THANKS'];
    for (const [choice, coins] of [[6, 9999], [-1, 9999], [2, 2499]] as const) {
      expect(await ask(choice, coins)).toEqual({ menus: [{ options, visible: 6 }], coins, gained: [] });
    }
  });
});
