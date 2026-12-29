import { afterEach, describe, expect, it } from 'vitest';
import { badTexts, hasJohto, JOHTO, startGame, startTime, type Answers } from './harness';

const SAVE = 'johto/05-gym-bugsy';
const { at: usual } = startTime;

describe.skipIf(!hasJohto)('los Bonguris', () => {
  afterEach(() => void (startTime.at = usual));
  /** La partida en ese sitio, con la caja o sin ella. */
  const start = async (mapId: string, position: { x: number; y: number }, answers: Answers = {}, box = true) => {
    const game = await startGame(SAVE, answers, 7, {}, JOHTO);
    await game.moveTo(SAVE, { mapId, position, facing: 'up' });
    // La partida ya lleva la caja.
    if (!box) {
      const player = game.app.session.requirePlayer();
      const bag = player.inventory.remove('key_items', 'apricorn_box' as never);
      if (bag.ok) game.app.session.player = player.withInventory(bag.value);
    }
    game.said.length = 0;
    return game;
  };
  type Game = Awaited<ReturnType<typeof startGame>>;
  /** Mete algo en la mochila. */
  const give = (game: Game, id: string, count: number): void => {
    const player = game.app.session.requirePlayer();
    const bag = player.inventory.add('items', id as never, count);
    if (!bag.ok) throw new Error(`No cabe ${id}`);
    game.app.session.player = player.withInventory(bag.value);
  };
  const has = (game: Game, id: string): number => game.app.session.requirePlayer().inventory.quantityOf(id as never);

  it('de cada árbol se coge uno, y al día siguiente vuelve a haber', async () => {
    startTime.at = new Date(2026, 11, 28, 10).getTime();
    // Azalea: el árbol está en 12,5.
    const game = await start('Azalea', { x: 12, y: 6 });
    await game.send({ type: 'player.interact' });
    expect([has(game, 'white_apricorn'), game.said.join(' ').includes('White Apricorn')]).toEqual([1, true]);
    expect(badTexts(game.said)).toEqual([]);
    // Ya no queda.
    await game.send({ type: 'player.interact' });
    expect(has(game, 'white_apricorn')).toBe(1);
    expect(game.said.at(-1)).toContain('no Apricorns');
    game.wait(24 * 60);
    await game.moveTo(SAVE, { mapId: 'Azalea', position: { x: 12, y: 6 }, facing: 'up' });
    expect(game.app.session.requirePlayer().hasFlag('FLAG_DAILY_APRICORN_30')).toBe(false);
  });

  it('sin la caja no se coge', async () => {
    const game = await start('Azalea', { x: 12, y: 6 }, {}, false);
    await game.send({ type: 'player.interact' });
    expect(has(game, 'white_apricorn')).toBe(0);
    expect(game.app.session.requirePlayer().hasFlag('FLAG_DAILY_APRICORN_30')).toBe(false);
  });

  it('la caja enseña los que hay', async () => {
    const lists: unknown[] = [];
    const game = await start('Azalea', { x: 12, y: 6 }, { chooseFromList: async (request) => (lists.push(request), -1) });
    give(game, 'red_apricorn', 3);
    expect(await game.send({ type: 'item.use', itemId: 'apricorn_box' as never, targetUid: null })).toBeTruthy();
    expect(lists).toHaveLength(1);
    const { rows, readOnly } = lists[0] as { rows: { label: string; value: string }[]; readOnly: boolean };
    expect([rows.length, rows[0]!.label, rows[0]!.value, rows[1]!.value, readOnly]).toEqual([7, 'Red Apricorn', '×3', '×0', true]);
  });

  it('Kurt hace las Balls en un día', async () => {
    startTime.at = new Date(2026, 11, 28, 10).getTime();
    // Primero se deja la cantidad y se vuelve a la lista; después, dos amarillos.
    const quantities = [0, 2];
    const game = await start('AzaleaKurtHouse', { x: 5, y: 6 }, { chooseFromList: async () => 1, chooseQuantity: async () => quantities.shift() ?? 0 });
    /** Habla con Kurt. */
    const talk = () => game.app.scripts.run('Script_T23R0501_At011A', null);
    await talk();
    expect(game.said.at(-1)).toContain('make Poké Balls out of them');
    give(game, 'red_apricorn', 1);
    give(game, 'yellow_apricorn', 5);
    await talk();
    const player = () => game.app.session.requirePlayer();
    expect([has(game, 'yellow_apricorn'), player().getVar('VAR_KURT_BALLS'), player().hasFlag('FLAG_DAILY_KURT_MAKING_BALLS')]).toEqual([3, 2, true]);
    // El mismo día está trabajando.
    await talk();
    expect([game.said.some((s) => s.includes('I’m working')), has(game, 'moon_ball')]).toEqual([true, 0]);
    game.app.session.player = player().clearFlag('FLAG_DAILY_KURT_MAKING_BALLS');
    await talk();
    expect([has(game, 'moon_ball'), player().getVar('VAR_KURT_BALLS')]).toEqual([2, 0]);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('se puede no darle ninguno', async () => {
    const game = await start('AzaleaKurtHouse', { x: 5, y: 6 }, { chooseFromList: async () => -1 });
    give(game, 'red_apricorn', 1);
    await game.app.scripts.run('Script_T23R0501_At011A', null);
    expect([has(game, 'red_apricorn'), game.app.session.requirePlayer().getVar('VAR_KURT_BALLS')]).toEqual([1, 0]);
    expect(game.said.at(-1)).toContain('letdown');
  });
});
