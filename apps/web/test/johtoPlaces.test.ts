import { beforeEach, describe, expect, it } from 'vitest';
import { trainerFlag } from '@pokejs/core';
import { badTexts, dataWith, hasJohto, JOHTO, startGame, startTime, type Answers, type Game } from './harness';

/** HeartGold desde una de sus partidas; se elige siempre lo que diga `answers`. */
const inJohto = async (save: string, answers: Answers = {}): Promise<Game> => startGame(`johto/${save}`, { showMessage: async () => true, ...answers }, 7, {}, JOHTO);
const player = (game: Game) => game.app.session.requirePlayer();
/** Se pone junto a quien está en (x, y), por debajo, y le habla. */
const talk = async (game: Game, save: string, mapId: string, x: number, y: number): Promise<void> => {
  await game.moveTo(`johto/${save}`, { mapId, position: { x, y: y + 1 }, facing: 'up' });
  await game.send({ type: 'player.interact' });
};
/** Entra andando por la puerta de `from` que lleva a un mapa. */
const enter = async (game: Game, save: string, from: string, to: RegExp): Promise<void> => {
  const map = await dataWith({}, JOHTO).getMap(from as never);
  const door = map.data.warps.find((w) => to.test(w.destinationMap));
  if (!door) throw new Error(`${from} no tiene esa puerta`);
  await game.moveTo(`johto/${save}`, { mapId: from, position: { x: door.at.x, y: door.at.y + 1 }, facing: 'up' });
  await game.walk('up');
  await game.send({ type: 'world.tick' });
};
/** Sale del ascensor: la primera vez que se empuja hacia abajo solo se vuelve. */
const leave = async (game: Game): Promise<void> => {
  await game.goTo(3, 6);
  for (let i = 0; i < 2 && mapOf(game).endsWith('Elevator'); i++) await game.walk('down');
};
const mapOf = (game: Game): string => String(player(game).data.location.mapId);

describe.skipIf(!hasJohto)('lo de cada sitio de Johto', () => {
  let game: Game;
  const fights = (): unknown[] => game.events.filter((e) => e.type === 'battle.started');

  describe('las parejas de entrenadores', () => {
    beforeEach(async () => {
      game = await inJohto('05-gym-bugsy');
    });

    it.each([['Amy', 2], ['Mimi', 3]])('%s reta: combaten los dos a la vez', async (who, x) => {
      await talk(game, '05-gym-bugsy', 'AzaleaGym', x, 7);
      expect(fights()).toHaveLength(1);
      expect(game.said[0]).toContain(`${who}:`);
      expect(player(game).data.flags).toContain(trainerFlag('TRAINER_TWINS_AMY_AND_MIMI' as never));
      expect(badTexts(game.said)).toEqual([]);
    });

    it('con un solo Pokémon no quieren combatir', async () => {
      const { party } = player(game).data;
      await game.moveTo('johto/05-gym-bugsy', { mapId: 'AzaleaGym', position: { x: 3, y: 8 }, facing: 'up' }, { party: party.slice(0, 1) });
      await game.send({ type: 'player.interact' });
      expect(fights()).toEqual([]);
      expect(game.said.join(' ')).toContain('only one');
    });
  });

  describe('los ascensores', () => {
    it.each([['GoldenrodDepartmentStore1F', '3F', 'GoldenrodDepartmentStore3F'], ['GoldenrodDepartmentStore4F', '1F', 'GoldenrodDepartmentStore1F']])('el del Centro Comercial de Trigal, desde %s a %s', async (from, floor, to) => {
      const menus: string[][] = [];
      game = await inJohto('06-goldenrod', { choose: async (_, options) => { menus.push([...options]); return options.indexOf(floor); } });
      await enter(game, '06-goldenrod', from, /elevator/i);
      expect(mapOf(game)).toBe('GoldenrodDepartmentStoreElevator');
      await game.goTo(2, 6);
      await game.walk('left');
      await game.send({ type: 'player.interact' });
      expect(menus[0]).toContain(floor);
      await leave(game);
      expect(mapOf(game)).toBe(to);
    });

    it('el de la Torre Radio sube y baja', async () => {
      game = await inJohto('29-red');
      for (const [from, to] of [['GoldenrodRadioTower5F', 'GoldenrodRadioTowerObservationDeck'], ['GoldenrodRadioTowerObservationDeck', 'GoldenrodRadioTower5F']] as const) {
        await enter(game, '29-red', from, /elevator/i);
        expect(mapOf(game)).toBe('GoldenrodRadioTowerElevator');
        await leave(game);
        expect(mapOf(game)).toBe(to);
      }
    });
  });

  it.each([['el lunes por la noche', 21, 'MountMoonSquareClefairyEvent'], ['otro día', 24, 'MountMoonSquare']])('los Clefairy de la Plaza Monte Luna bailan %s', async (_, day, map) => {
    const noon = startTime.at;
    // Las ocho de la tarde del reloj del aparato.
    startTime.at = new Date(2026, 11, Number(day), 20).getTime();
    try {
      game = await inJohto('29-red');
      const cave = await dataWith({}, JOHTO).getMap('MountMoon' as never);
      const door = cave.data.warps.find((w) => w.destinationMap === 'MountMoonSquareEntrance')!;
      await game.moveTo('johto/29-red', { mapId: 'MountMoon', position: door.at, facing: 'up' });
      const exit = (await dataWith({}, JOHTO).getMap('MountMoonSquareEntrance' as never)).data.warps[door.destinationWarpId]!;
      await game.moveTo('johto/29-red', { mapId: 'MountMoonSquareEntrance', position: { x: exit.at.x, y: exit.at.y + 1 }, facing: 'down' });
      // Se baja a la flecha de la salida y se empuja hacia fuera.
      for (let i = 0; i < 3 && mapOf(game) === 'MountMoonSquareEntrance'; i++) await game.walk('down');
      await game.send({ type: 'world.tick' });
      expect(mapOf(game)).toBe(map);
      if (map === 'MountMoonSquare') return;
      // Al acercarse bailan, huyen y dejan una Piedra Lunar.
      await game.moveTo('johto/29-red', { mapId: map, position: { x: 9, y: 17 }, facing: 'up' });
      await game.walk('up');
      await game.send({ type: 'world.tick' });
      expect(player(game).getVar('VAR_UNK_40F6')).toBe(1);
      await game.goTo(10, 12);
      await game.walk('right');
      await game.send({ type: 'player.interact' });
      expect(player(game).inventory.quantityOf('moon_stone' as never)).toBeGreaterThan(0);
      expect(badTexts(game.said)).toEqual([]);
    } finally {
      startTime.at = noon;
    }
  });

  it('el Alto Mando se reta otra vez al volver a la Meseta Añil', async () => {
    game = await inJohto('29-red');
    expect(player(game).data.flags).toContain('FLAG_DEFEATED_WILL');
    await enter(game, '29-red', 'IndigoPlateau', /PokemonLeagueEntrance/i);
    expect(mapOf(game)).toBe('PokemonLeagueEntrance');
    expect(player(game).data.flags).not.toContain('FLAG_DEFEATED_WILL');
    // Se entra andando (la puerta se cierra detrás) y se llega hasta él.
    await game.moveTo('johto/19-elite-four', { mapId: 'PokemonLeagueWillRoom', position: { x: 6, y: 21 }, facing: 'up' }, { flags: player(game).data.flags });
    await game.send({ type: 'world.tick' });
    await game.goTo(6, 11);
    await game.walk('up');
    await game.send({ type: 'player.interact' });
    expect(fights()).toHaveLength(1);
  });

  it('el marinero del muelle se vuelve hacia quien viene del barco, y no hacia quien viene de la ciudad', async () => {
    game = await inJohto('20-ss-aqua');
    const seaman = () => game.app.session.objects.get(1)?.facing;
    await enter(game, '20-ss-aqua', 'SSAquaOlivinePortExterior', /PortInterior/);
    // Esta puerta es de las que se cruzan al seguir andando, ya encima.
    await game.walk('up');
    await game.send({ type: 'world.tick' });
    expect([mapOf(game), seaman()]).toEqual(['SSAquaOlivinePortInterior', 'down']);
    // Desde la ciudad se baja al muelle por el borde de abajo.
    await game.moveTo('johto/20-ss-aqua', { mapId: 'Olivine', position: { x: 23, y: 52 }, facing: 'down' });
    await game.walk('down');
    await game.send({ type: 'world.tick' });
    expect([mapOf(game), seaman()]).toEqual(['SSAquaOlivinePortInterior', 'up']);
  });
});
