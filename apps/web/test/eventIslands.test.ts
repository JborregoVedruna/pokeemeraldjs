import type { BattleAction, StepLimitPuzzleConfig } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { badTexts, data, startGame, type Answers, type Game } from './harness';

const flags = (game: Game): readonly string[] => game.app.session.requirePlayer().data.flags;
const talk = (game: Game): Promise<boolean> => game.send({ type: 'player.interact' });
const species = (game: Game): string[] => [...game.app.session.requirePlayer().data.party, ...game.app.session.requirePlayer().data.boxes.flat().filter((m) => !!m)].map((m) => String(m.speciesId));
/** Lanza una Master Ball en cuanto puede. */
const CATCH: Answers = { turn: () => [{ kind: 'item', actor: { side: 'player', slot: 0 }, itemId: 'master_ball', targetPartyIndex: null } as unknown as BattleAction] };
const RUN: Answers = { turn: () => [{ kind: 'run', actor: { side: 'player', slot: 0 } } as unknown as BattleAction] };

describe('el barco de Calagua a las islas de evento', () => {
  it('con varios billetes por enseñar, deja elegir entre todas las islas', async () => {
    const menus: (readonly string[])[] = [];
    const game = await startGame('27-harbor-tickets', { choose: async (_p, options) => { menus.push(options); return 0; } });
    await talk(game);
    // El Mapa Viejo va primero, con el señor Briney.
    expect(game.at()).toBe('FarawayIsland_Entrance 13,38');
    expect(flags(game)).toContain('FLAG_SHOWN_OLD_SEA_MAP');
    await game.moveTo('27-harbor-tickets', { mapId: 'LilycoveCity_Harbor', position: { x: 8, y: 11 }, facing: 'up' }, { flags: [...flags(game)] });
    await talk(game);
    expect(menus).toHaveLength(1);
    expect(menus[0]).toHaveLength(4);
    expect(game.at()).toMatch(/^SouthernIsland_Exterior/);
    expect(badTexts(game.said)).toEqual([]);
  });

  it.each([
    ['FLAG_SHOWN_EON_TICKET', 'SouthernIsland_Exterior'],
    ['FLAG_SHOWN_AURORA_TICKET', 'BirthIsland_Harbor'],
    ['FLAG_SHOWN_MYSTIC_TICKET', 'NavelRock_Harbor'],
  ])('un solo billete nuevo (%s) lleva derecho a su isla, y el marinero trae de vuelta', async (flag, map) => {
    const game = await startGame('27-harbor-tickets');
    const all = ['FLAG_SHOWN_EON_TICKET', 'FLAG_SHOWN_MYSTIC_TICKET', 'FLAG_SHOWN_AURORA_TICKET', 'FLAG_SHOWN_OLD_SEA_MAP'];
    await game.moveTo('27-harbor-tickets', { mapId: 'LilycoveCity_Harbor', position: { x: 8, y: 11 }, facing: 'up' }, { flags: [...flags(game), ...all.filter((f) => f !== flag)] });
    await talk(game);
    expect(game.at()).toMatch(new RegExp(`^${map}`));
    const sailor = game.app.session.requireMap().data.events.find((e) => 'graphicsId' in e && e.graphicsId === 'sailor');
    const { x, y } = game.app.session.requirePlayer().position;
    await game.walk(sailor!.at.x < x ? 'left' : sailor!.at.x > x ? 'right' : sailor!.at.y > y ? 'down' : 'up');
    await talk(game);
    expect(game.at()).toBe('LilycoveCity_Harbor 8,11');
    expect(badTexts(game.said)).toEqual([]);
  });

  it('enseñados todos, el menú de destinos ofrece las islas', async () => {
    const menus: (readonly string[])[] = [];
    const game = await startGame('27b-southern-island', { choose: async (_p, options) => { menus.push(options); return options.length - 1; } });
    await game.moveTo('27b-southern-island', { mapId: 'LilycoveCity_Harbor', position: { x: 8, y: 11 }, facing: 'up' });
    await talk(game);
    expect(menus[0]).toHaveLength(7);
    expect(game.at()).toBe('LilycoveCity_Harbor 8,11');
  });
});

/** Cada legendario: la partida, cómo se llega a él y sus flags al capturarlo y al debilitarlo. */
const LEGENDS = [
  ['latios', '27b-southern-island', async (g: Game) => { await g.goTo(13, 12); await g.walk('up'); await talk(g); }, 'FLAG_CAUGHT_LATIAS_OR_LATIOS', 'FLAG_DEFEATED_LATIAS_OR_LATIOS'],
  ['ho_oh', '27e-navel-rock-ho-oh', async (g: Game) => { await g.goTo(12, 10); }, 'FLAG_CAUGHT_HO_OH', 'FLAG_DEFEATED_HO_OH'],
  ['lugia', '27f-navel-rock-lugia', async (g: Game) => { await g.walk('up'); await talk(g); }, 'FLAG_CAUGHT_LUGIA', 'FLAG_DEFEATED_LUGIA'],
] as const;

describe('los legendarios de las islas', () => {
  it.each(LEGENDS)('%s: capturado, se va del mapa y ya no vuelve', async (id, save, reach, caught) => {
    const game = await startGame(save, CATCH);
    await reach(game);
    expect(species(game)).toContain(id);
    expect(flags(game)).toContain(caught);
    expect(badTexts(game.said)).toEqual([]);
  });

  it.each(LEGENDS)('%s: debilitado, se va volando', async (_id, save, reach, caught, defeated) => {
    const game = await startGame(save);
    await reach(game);
    expect(flags(game)).toContain(defeated);
    expect(flags(game)).not.toContain(caught);
  });

  it.each(LEGENDS)('%s: si se huye, sigue ahí al volver', async (_id, save, reach, caught, defeated) => {
    const game = await startGame(save, RUN);
    await reach(game);
    expect(flags(game)).not.toContain(defeated);
    expect(flags(game)).not.toContain(caught);
  });
});

describe('la roca de Isla Origen', () => {
  const rock = (game: Game): { x: number; y: number } => ({ x: game.app.session.objects.get(1)!.x, y: game.app.session.objects.get(1)!.y });
  const SIDES = [['left', 1, 0], ['right', -1, 0], ['up', 0, 1], ['down', 0, -1]] as const;
  type Side = (typeof SIDES)[number];
  /** Va al lado `side` de la roca, la mira y la toca. */
  const touch = async (game: Game, [look, dx, dy]: Side): Promise<void> => {
    const { x, y } = rock(game);
    expect(await game.goTo(x + dx, y + dy)).toBe(true);
    if (game.app.session.requirePlayer().facing !== look) await game.walk(look);
    await talk(game);
  };
  /** Los lados por los que hay que tocarla en cada nivel para no pasarse de pasos. */
  const plan = (game: Game, puzzle: StepLimitPuzzleConfig): Side[] => {
    const map = game.app.session.requireMap().data;
    const free = (x: number, y: number): boolean => map.tiles[y * map.width + x]?.collision === 0;
    const search = (level: number, from: { x: number; y: number }): Side[] | null => {
      const at = puzzle.positions[level];
      if (!at) return [];
      for (const side of SIDES) {
        const to = { x: at[0] + side[1], y: at[1] + side[2] };
        const limit = level === 0 ? Infinity : puzzle.maxSteps[level - 1]!;
        if (!free(to.x, to.y) || Math.abs(to.x - from.x) + Math.abs(to.y - from.y) > limit) continue;
        const rest = search(level + 1, to);
        if (rest) return [side, ...rest];
      }
      return null;
    };
    return search(0, game.app.session.requirePlayer().position)!;
  };

  it('por el camino más corto, los diez niveles y sale Deoxys', async () => {
    const game = await startGame('27c-birth-island', CATCH);
    const sides = plan(game, (await data.getGameConfig()).field.stepPuzzles![0]!);
    expect(sides).toHaveLength(11);
    for (const side of sides) await touch(game, side);
    expect(species(game)).toContain('deoxys');
    expect(flags(game)).toEqual(expect.arrayContaining(['FLAG_DEOXYS_ROCK_COMPLETE', 'FLAG_BATTLED_DEOXYS']));
    expect(game.calls).toContain('shatterObject');
    // Ya no hay roca.
    expect(game.app.session.objects.get(1)?.visible).toBe(false);
  });

  it('con pasos de más, la roca vuelve al principio; chocar no cuenta', async () => {
    const game = await startGame('27c-birth-island');
    const steps = (): number => game.app.session.requirePlayer().getVar('VAR_DEOXYS_ROCK_STEP_COUNT');
    await touch(game, SIDES[2]);
    expect(rock(game)).toEqual({ x: 11, y: 14 });
    expect(await game.goTo(12, 14)).toBe(true);
    expect(steps()).toBe(4);
    await game.walk('left', 'left');
    expect(steps()).toBe(4);
    await game.goTo(14, 14);
    await touch(game, SIDES[0]);
    expect(rock(game)).toEqual({ x: 15, y: 12 });
    expect(game.app.session.requirePlayer().getVar('VAR_DEOXYS_ROCK_LEVEL')).toBe(0);
  });
});

describe('el escondite de Isla Lejana', () => {
  /** Persigue a Mew hasta tenerlo delante y le habla. */
  const chase = async (game: Game): Promise<boolean> => {
    for (let i = 0; i < 600; i++) {
      const mew = game.app.session.objects.get(1);
      if (!mew?.visible) return false;
      const { x, y } = game.app.session.requirePlayer().position;
      const [dx, dy] = [mew.x - x, mew.y - y];
      if (Math.abs(dx) + Math.abs(dy) === 1) {
        const look = dx === 1 ? 'right' : dx === -1 ? 'left' : dy === 1 ? 'down' : 'up';
        if (game.app.session.requirePlayer().facing !== look) await game.walk(look);
        await talk(game);
        if (game.said.some((t) => /Mew/i.test(t))) return true;
      }
      const before = game.at();
      await game.goTo1(mew.x, mew.y);
      if (game.at() === before) await game.walk((['up', 'left', 'down', 'right'] as const)[i % 4]!);
    }
    return false;
  };

  it('se le ve solo cada ocho pasos, huye y se le puede encontrar', async () => {
    const game = await startGame('27d-faraway-island', CATCH);
    await game.walk('up');
    expect(game.at()).toMatch(/^FarawayIsland_Interior/);
    expect(game.app.session.buriedObjects.has(1)).toBe(true);
    expect(await chase(game)).toBe(true);
    expect(species(game)).toContain('mew');
    expect(flags(game)).toContain('FLAG_CAUGHT_MEW');
  });
});
