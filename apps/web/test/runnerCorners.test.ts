import { describe, expect, it } from 'vitest';
import { data, hasJohto, JOHTO, johtoSaveNames, startGame, type Game, type Spot } from './harness';
import { orders, type Order } from './orders';

/** Lo que hacen los guiones cuando quien dibuja no tiene una pantalla, y lo que solo pasa en un reto o en un puzle. */
const player = (g: Game) => g.app.session.requirePlayer();
const patch = (g: Game, change: Record<string, unknown>): void => { g.app.session.player = player(g).with(change as never); };
const spot = (mapId: string, x: number, y: number, facing: Spot['facing'] = 'up'): Spot => ({ mapId, position: { x, y }, facing });
const read = async (g: Game, list: readonly Order[], from = 'VAR_RESULT'): Promise<number> => {
  await orders(g, ...list, ['copyvar', 'VAR_PRUEBA', from]);
  return player(g).getVar('VAR_PRUEBA');
};

describe('sin la pantalla', () => {
  it('el Salón de la Fama guarda el equipo y deja en casa', async () => {
    const game = await startGame('22c-hall-of-fame', { without: ['showHallOfFame'] });
    const before = player(game).data.hallOfFame?.length ?? 0;
    await orders(game, ['special', 'GameClear']);
    const { data: now } = player(game);
    expect(now.hallOfFame).toHaveLength(before + 1);
    expect(now.hallOfFame!.at(-1)!.mons.map((m) => m.speciesId)).toEqual(now.party.map((m) => m.speciesId));
    expect([game.at().split(' ')[0], now.flags.includes('FLAG_SYS_GAME_CLEAR')]).toEqual(['LittlerootTown_BrendansHouse_2F', true]);
  });

  it('el concurso se juega solo hasta el final', async () => {
    const { contest } = await data.getGameConfig();
    const game = await startGame('20b-contest-reception', { without: ['runContest'] });
    await orders(game, ['setvar', contest!.categoryVar, 0], ['setvar', contest!.rankVar, 0], ['setvar', 'VAR_0x8004', 0], ['special', 'TryEnterContestMon'], ['startcontest']);
    // Hay un ganador, y es uno de los cuatro.
    const winner = await read(game, [['special', 'GetContestWinnerId']], 'VAR_0x8005');
    expect([0, 1, 2, 3]).toContain(winner);
    // Después de la primera ronda, cada uno tiene ya la nota de su condición.
    expect(await read(game, [['setvar', 'VAR_0x8006', winner], ['special', 'GetContestMonCondition']], 'VAR_0x8004')).toBeGreaterThanOrEqual(0);
  });

  it('el primer Pokémon se elige en un menú corriente', async () => {
    const menus: (readonly string[])[] = [];
    const { starters, starterLevel, vars } = await data.getGameConfig();
    const game = await startGame('01-littleroot', { without: ['chooseStarter'], choose: async (_prompt, options) => { menus.push(options); return 1; } });
    patch(game, { party: [] });
    await orders(game, ['special', 'ChooseStarter']);
    expect(menus[0]).toHaveLength(starters.length);
    expect(player(game).data.party[0]!.speciesId).toBe(starters[1]!.replace('SPECIES_', '').toLowerCase());
    expect(player(game).data.party[0]!.level).toBeGreaterThanOrEqual(starterLevel);
    expect(player(game).getVar(vars.starterMon!)).toBe(1);
  });
});

describe('la Fábrica de Batalla', () => {
  it('se eligen tres, se cambia uno por el del rival y, al final, se devuelven los objetos', async () => {
    const { frontier } = await data.getGameConfig();
    const fn = frontier!.factory!.functions;
    let swap: { player: number; enemy: number } | null = null;
    const game = await startGame('23h-battle-factory', { factorySelect: async () => [4, 0, 2], factorySwap: async () => swap as never });
    const call = (name: string, from = 'VAR_RESULT'): Promise<number> => read(game, [['setvar', 'VAR_0x8004', (fn as Record<string, number>)[name]!], ['special', 'CallBattleFactoryFunction']], from);
    const team = (): string[] => player(game).data.party.map((m) => m.speciesId);
    await orders(game, ['setvar', frontier!.facilityVar!, frontier!.facilities!.indexOf('factory')], ['setvar', frontier!.battleModeVar!, 0]);
    for (const name of ['init', 'generateRentalMons', 'generateOpponentMons', 'selectRentMons', 'setOpponentMons', 'setParties']) await call(name);
    const mine = team();
    expect(mine).toHaveLength(3);
    // Sin cambiar: se queda con los suyos (TRUE).
    expect([await call('swapRentMons'), team()]).toEqual([1, mine]);
    swap = { player: 1, enemy: 2 };
    expect(await call('swapRentMons')).toBe(0);
    const swapped = team();
    expect([swapped[0], swapped[2], swapped[1] === mine[1]]).toEqual([mine[0], mine[2], false]);
    // El que ha cambiado de dueño empieza de cero en amistad.
    expect(player(game).data.party[1]!.friendship).toBe(0);
    const items = player(game).data.party.map((m) => m.heldItemId ?? null);
    patch(game, { party: player(game).data.party.map((m) => ({ ...m, heldItemId: null })) });
    await call('resetHeldItems');
    expect(player(game).data.party.map((m) => m.heldItemId ?? null)).toEqual(items);
  });
});

describe('la Torre Batalla', () => {
  it('el aprendiz al que se enseñó sale de rival, con su equipo y su presentación', async () => {
    const { frontier } = await data.getGameConfig();
    const cfg = frontier!.apprentice!;
    const game = await startGame('23b-battle-tower');
    const { tower } = game.app.scripts as unknown as { tower: { specialOpponents: { pick(streak: number, level: number): string | null; handles(id: string): boolean; data(id: string): Promise<{ name: string } | null>; intro(id: string): Promise<string>; trainer(config: unknown, id: string, level: number): Promise<{ party: { speciesId: string; level: number; heldItemId?: string }[] } | null> } } };
    const apprentice = { id: 0, lvlMode: 1, numQuestions: 3, number: 2, playerName: 'ANA', playerId: 1, speechWon: [], party: [{ species: 'beautifly', item: 'leftovers', moves: ['gust'] }, { species: 'dustox', item: null, moves: ['gust'] }, { species: 'mudkip', item: null, moves: ['tackle'] }] };
    patch(game, { frontier: { ...player(game).data.frontier, extra: { ...player(game).data.frontier?.extra, apprentices: [apprentice] } } });
    const service = (game.app.scripts as unknown as { apprentice: { saved: readonly unknown[] } }).apprentice;
    expect(service.saved[0]).toMatchObject({ playerName: 'ANA' });
    const rivals = tower.specialOpponents;
    // Solo con la racha de sus preguntas y en su nivel.
    expect([rivals.pick(cfg.challengeThreshold[3]!, 1), rivals.pick(cfg.challengeThreshold[4]!, 0)]).toEqual([null, null]);
    const id = rivals.pick(cfg.challengeThreshold[3]!, 0)!;
    expect(rivals.handles(id)).toBe(true);
    expect((await rivals.data(id))!.name.length).toBeGreaterThan(0);
    expect(await rivals.intro(id)).toContain('ANA');
    const trainer = await rivals.trainer(frontier, id, 50);
    expect(trainer!.party.map((m) => [m.speciesId, m.level, m.heldItemId ?? null])).toEqual([['beautifly', 50, 'leftovers'], ['dustox', 50, null], ['mudkip', 50, null]]);
    // Uno que no está no dice nada.
    const nobody = id.replace(/\d+$/, '3');
    expect([await rivals.data(nobody), await rivals.intro(nobody), await rivals.trainer(frontier, nobody, 50)]).toEqual([null, '', null]);
  });
});

describe('la Cueva Insular', () => {
  it('la vuelta entera pegada a la pared abre la puerta; si uno se separa, no', async () => {
    const { field } = await data.getGameConfig();
    const puzzle = field.lapPuzzles![0]!;
    const full = puzzle.path.map((_, i) => i).reduce<number[]>((bits, i) => { bits[Math.floor(i / 16)] = (bits[Math.floor(i / 16)] ?? 0) | (1 << (i % 16)); return bits; }, []);
    const [x, y] = puzzle.finish as [number, number];
    // Lo andado menos la última casilla.
    const last = puzzle.path.findIndex(([px, py]) => px === x && py === y);
    full[Math.floor(last / 16)]! &= ~(1 << (last % 16));
    const start = async (...directions: ('left' | 'down')[]): Promise<Game> => {
      const game = await startGame('22h-island-cave');
      const flags = player(game).data.flags.filter((f) => f !== puzzle.doneFlag && f !== puzzle.failedFlag);
      await game.moveTo('22h-island-cave', spot(puzzle.mapId, x + 1, y, 'left'), { flags });
      patch(game, { flags: [...player(game).data.flags.filter((f) => f !== puzzle.failedFlag), puzzle.startedFlag], vars: { ...player(game).data.vars, ...Object.fromEntries(puzzle.vars.map((v, i) => [v, full[i] ?? 0])) } });
      await game.walk(...directions);
      return game;
    };
    const done = await start('left');
    expect(done.at()).toBe(`${puzzle.mapId} ${x},${y}`);
    expect(player(done).hasFlag(puzzle.doneFlag)).toBe(true);
    // La primera pulsación solo gira al jugador.
    const away = await start('down', 'down');
    expect([player(away).hasFlag(puzzle.failedFlag), player(away).hasFlag(puzzle.startedFlag)]).toEqual([true, false]);
  });
});

describe.skipIf(!hasJohto)('lo suelto de Johto', () => {
  it('los sellos se dan y se cuentan por su número', async () => {
    const game = await startGame(johtoSaveNames[0]!, {}, 7, {}, JOHTO);
    const count = (id: number) => read(game, [['setvar', 'VAR_0x8004', id], ['specialvar', 'VAR_RESULT', 'CountSeals']]);
    const before = await count(3);
    await orders(game, ['setvar', 'VAR_0x8004', 3], ['setvar', 'VAR_0x8005', 4], ['special', 'GiveSeals']);
    expect([await count(3), await count(4)]).toEqual([before + 4, 0]);
  });
});
