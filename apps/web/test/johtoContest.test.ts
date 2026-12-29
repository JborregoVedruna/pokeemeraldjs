import { afterEach, describe, expect, it } from 'vitest';
import type { BattleState } from '@pokejs/core';
import { badTexts, hasJohto, JOHTO, startGame, startTime, type Answers } from './harness';

const SAVE = 'johto/06-goldenrod';
const { at: usual } = startTime;
const GATE = 'Route35NationalParkPokeathalonGatehouse';
const PARK = 'NationalParkBugCatchingContest';

describe.skipIf(!hasJohto)('el Concurso de Captura de Bichos', () => {
  afterEach(() => void (startTime.at = usual));
  type Game = Awaited<ReturnType<typeof startGame>>;
  const player = (game: Game) => game.app.session.requirePlayer();
  const contest = (game: Game) => player(game).data.catchContest;
  /** Lanza la bola del concurso. */
  const ball = { kind: 'item', actor: { side: 'player', slot: 0 }, itemId: 'sport_ball', targetPartyIndex: null } as never;
  /** En la caseta un martes a las diez, ya apuntado si se dice. */
  const start = async (answers: Answers = {}, signUp = true, day = 29) => {
    startTime.at = new Date(2026, 11, day, 10).getTime();
    const game = await startGame(SAVE, { choose: async () => 0, showMessage: async () => true, ...answers }, 7, {}, JOHTO);
    await game.moveTo(SAVE, { mapId: GATE, position: { x: 25, y: 5 }, facing: 'up' });
    game.said.length = 0;
    if (signUp) await game.app.scripts.run('Script_R35R0201_001', null);
    return game;
  };
  /** Deja al salvaje dormido, casi sin PS y convertido en uno de los que siempre entran en la bola. */
  const weaken = (game: Game): void => {
    const battle = game.app.session.battle!;
    const party = battle.sides.opponent.party.map((m) => ({ ...m, speciesId: 'caterpie' as never, currentHp: 1, status: { kind: 'sleep', turnsLeft: 3 } as never }));
    game.app.session.battle = { ...battle, sides: { ...battle.sides, opponent: { ...battle.sides.opponent, party } } };
  };
  /** Anda por la hierba hasta que sale uno, y juega el combate. */
  const meet = async (game: Game): Promise<void> => {
    const { data } = game.app.session.effectiveMap();
    const grass = (x: number, y: number): boolean => data.tiles[y * data.width + x]?.behavior === 'tall_grass';
    const taken = new Set(data.events.map((e) => `${e.at.x},${e.at.y}`));
    const i = data.tiles.findIndex((_, n) => [0, 1].every((d) => grass((n % data.width) + d, Math.floor(n / data.width)) && !taken.has(`${(n % data.width) + d},${Math.floor(n / data.width)}`)));
    game.app.session.player = player(game).with({ location: { mapId: PARK as never, position: { x: i % data.width, y: Math.floor(i / data.width) }, facing: 'right' } });
    const before = player(game).stat('wild_battles');
    for (let n = 0; n < 400 && player(game).stat('wild_battles') === before; n++) await game.walk(n % 4 < 2 ? 'right' : 'left');
    expect(player(game).stat('wild_battles')).toBe(before + 1);
  };

  it('se deja el equipo, se dan 20 bolas y se entra en el parque', async () => {
    const game = await start();
    expect(game.app.session.requirePlayer().data.party).toHaveLength(1);
    expect([contest(game)?.balls, contest(game)?.rivals.length, contest(game)?.lead]).toEqual([20, 5, 0]);
    expect(game.at()).toContain(PARK);
    // En el parque están los cinco que se han presentado.
    const flags = player(game).data.flags.filter((f) => f.startsWith('FLAG_HIDE_BUG_CONTESTANT'));
    expect(flags).toHaveLength(5);
    expect(game.said.join(' ')).toContain('20 Sport Balls');
    expect(badTexts(game.said)).toEqual([]);
  });

  it('se captura con las bolas del concurso, y con otro ya guardado se elige con cuál quedarse', async () => {
    let swaps = false;
    const game: Game = await start({ turn: () => (weaken(game), [ball]), battleAsk: async () => swaps });
    const uids: unknown[] = [];
    for (let i = 0; i < 12 && uids.length < 3; i++) {
      // El tercero sí se cambia por el que hay.
      swaps = uids.length === 2;
      const before = contest(game)!.mon?.uid;
      const caught = player(game).stat('pokemon_captures');
      await meet(game);
      if (game.app.session.lastBattleOutcome !== 'caught') break;
      expect(player(game).stat('pokemon_captures')).toBe(caught + 1);
      uids.push(contest(game)!.mon?.uid);
      if (uids.length === 2) expect(uids[1]).toBe(before);
    }
    expect(uids).toHaveLength(3);
    expect(uids[2]).not.toBe(uids[1]);
    expect(player(game).data.party).toHaveLength(1);
    expect(contest(game)!.balls).toBeLessThan(18);
    expect(game.said.some((t) => t.startsWith('Swap the'))).toBe(true);
  });

  it('al acabarse el tiempo se dan los resultados, vuelve el equipo y se entra el capturado', async () => {
    const game: Game = await start({ turn: () => (weaken(game), [ball]), askText: async () => 'BUGSY' });
    const team = contest(game)!.party.length;
    await meet(game);
    const mon = contest(game)!.mon!;
    expect(mon).toBeTruthy();
    game.said.length = 0;
    game.wait(20);
    for (let i = 0; i < 6 && contest(game); i++) await game.walk('right', 'left');
    expect(game.at()).toMatch(/^NationalPark /);
    expect(game.said.join(' ')).toContain('Time’s up');
    expect(game.said.filter((t) => t.includes('points!'))).toHaveLength(3);
    expect(badTexts(game.said)).toEqual([]);
    expect(contest(game)).toBeUndefined();
    const { party, flags } = player(game).data;
    expect(party).toHaveLength(Math.min(6, team + 1));
    if (team < 6) expect([party.at(-1)!.uid, party.at(-1)!.nickname]).toEqual([mon.uid, 'BUGSY']);
    expect([flags.includes('FLAG_BUG_CONTEST_ACTIVE'), flags.includes('FLAG_DAILY_DID_BUG_CONTEST')]).toEqual([false, true]);
    // Ese día ya no se puede repetir.
    await game.app.scripts.run('Script_0151_005', null);
    expect([contest(game), game.said.at(-1)]).toEqual([undefined, 'We hope you will participate again in\nthe future.']);
  });

  it('perder o quedarse sin bolas también lo acaba', async () => {
    for (const how of ['lose', 'missed', 'last'] as const) {
      /** Lanza la bola que queda y, si no hay o si se trata de perder, ataca. */
      const turn = (battle: BattleState) => ((how === 'missed' && Number(battle.field?.['contestBalls']) <= 0) || how === 'lose' ? null : (how === 'last' && weaken(game), [ball]));
      const game: Game = await start({ turn });
      const patch = { ...contest(game)!, balls: how === 'lose' ? 20 : 1 };
      // Para perder, el que compite está casi sin PS y solo sabe un movimiento que no hace nada.
      const party = player(game).data.party.map((m) => (how === 'lose' ? { ...m, currentHp: 1, level: 1, stats: { ...m.stats, speed: 1, defense: 1 }, moves: [{ moveId: 'splash' as never, pp: 40, ppUps: 0 }] } : m));
      game.app.session.player = player(game).with({ catchContest: patch, party });
      await meet(game);
      // Con la última bien lanzada, lo dice la megafonía.
      if (how === 'last') expect(game.said.join(' ')).toContain('run out of');
      expect([how, game.at().split(' ')[0], contest(game)]).toEqual([how, 'NationalPark', undefined]);
    }
  });

  it('en el combate no se puede usar nada de la mochila', async () => {
    const refused: boolean[] = [];
    const game: Game = await start({ turn: () => (weaken(game), [ball]) });
    const submit = game.app.commands.dispatch.bind(game.app.commands);
    const other = { ...(ball as object), itemId: 'poke_ball' } as never;
    const bag = player(game).inventory.add('poke_balls', 'poke_ball' as never, 1);
    if (bag.ok) game.app.session.player = player(game).withInventory(bag.value);
    // En cuanto empieza el combate, antes de la bola buena se intenta con una Poké Ball.
    const scripts = game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }> };
    (await scripts.load()).labels['Prueba'] = { kind: 'script', commands: [{ op: 'setwildbattle', args: ['SPECIES_CATERPIE', 9] }, { op: 'dowildbattle', args: [] }] };
    await game.app.scripts.run('Prueba', null);
    refused.push((await submit({ type: 'battle.submit_actions', actions: [other] })).ok);
    expect([refused, contest(game)!.balls]).toEqual([[false], 20]);
  });

  it('se puede dejar desde el menú, diciendo lo que queda', async () => {
    const game = await start();
    game.wait(5);
    game.said.length = 0;
    await game.send({ type: 'safari.retire' });
    expect(game.said.join(' ')).toContain('still have 15 minute');
    expect(game.at()).toMatch(/^NationalPark /);
    expect(contest(game)).toBeUndefined();
  });

  it('los demás días no hay concurso, ni se usa lo registrado mientras se juega', async () => {
    const closed = await start({}, true, 28);
    expect([contest(closed), closed.said.join(' ').includes('Tuesday, Thursday, and Saturday')]).toEqual([undefined, true]);
    const game = await start();
    game.app.session.player = player(game).with({ registeredItem: 'bicycle' as never });
    expect(await game.send({ type: 'item.use_registered' })).toBe(true);
    expect(player(game).data.movementMode).toBe('walk');
  });
});
