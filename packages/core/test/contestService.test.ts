import { describe, expect, it } from 'vitest';
import { ContestService, GameSession, type IDataRepositoryPort } from '../src';
import { makePlayer, makePokemon } from './helpers';

// FASE 20, tanda 5: inscribirse (TryEnterContestMon), la cinta del ganador (GiveMonContestRibbon) y la Pokédex al
// ver los resultados (Task_SetSeenWinnerMon).

const opponent = (id: string, species: string, cool: number) => ({
  id, filter: 'none', species, nickname: id.toUpperCase(), trainerName: 'RIVAL', trainerGfx: 1, aiFlags: [], rank: 'normal',
  categories: ['cool'], moves: ['tackle'], condition: { cool, beauty: 0, cute: 0, smart: 0, tough: 0, sheen: 0 },
});
const JSON_DATA = {
  effects: { highly_appealing: { type: 'appeal', appeal: 40, jam: 0, fn: 'HighlyAppealing' } },
  opponents: [opponent('a', 'zigzagoon', 0), opponent('b', 'poochyena', 0), opponent('c', 'wurmple', 0)],
  defaultWinners: [],
  ai: { table: {}, labels: {}, commands: [] },
};
const repo = {
  getContest: async () => JSON_DATA,
  getAllMoves: async () => new Map([['tackle', { contest: { category: 'cool', effect: 'highly_appealing', comboStarter: null, comboMoves: [] } }]]),
  getSpecies: async (id: string) => ({ id, name: id, baseSpecies: id }),
} as unknown as IDataRepositoryPort;
let n = 0;
const random = { nextInt: (m: number) => n++ % m } as never;
const CFG = { gameClearFlag: 'FLAG_SYS_GAME_CLEAR', playerGfx: { male: 100, female: 101 } };

const setup = () => {
  const session = new GameSession();
  session.player = makePlayer({ x: 1, y: 1 }, 'down', [makePokemon('squirtle', 50, ['tackle'])]);
  return { session, contest: new ContestService(session, repo, random) };
};

describe('ContestService', () => {
  it('inscribe al jugador el último con tres rivales del rango y la categoría', async () => {
    const { contest } = setup();
    expect(await contest.tryEnter('cool', 0, 0, CFG)).toBe(1);
    expect(contest.entry?.contestants).toHaveLength(4);
    expect(contest.entry?.contestants[3]?.isPlayer).toBe(true);
    expect(contest.entry?.gfx[3]).toBe(100);
  });

  it('un rango mayor que su cinta no deja entrar; un huevo, tampoco', async () => {
    const { contest, session } = setup();
    expect(await contest.tryEnter('cool', 1, 0, CFG)).toBe(0);
    session.player = makePlayer({ x: 1, y: 1 }, 'down', [{ ...makePokemon('squirtle', 50), isEgg: true }]);
    expect(await contest.tryEnter('cool', 0, 0, CFG)).toBe(3);
  });

  it('el ganador recibe la cinta (una vez) y los cuatro quedan vistos', async () => {
    const { contest, session } = setup();
    await contest.tryEnter('cool', 0, 0, CFG);
    contest.entry!.standings = { total: [0, 0, 0, 100], round2: [0, 0, 0, 100], place: [1, 2, 3, 0] };
    expect(contest.winnerId()).toBe(3);
    expect(contest.hasWonBefore()).toBe(false);
    contest.giveRibbon();
    expect(session.requirePlayer().data.party[0]!.ribbons).toEqual(['cool_normal']);
    expect(contest.hasWonBefore()).toBe(true);
    contest.giveRibbon();
    expect(session.requirePlayer().data.party[0]!.ribbons).toEqual(['cool_normal']);
    await contest.markSeen();
    const seen = session.requirePlayer().data.pokedex.seen as readonly string[];
    for (const s of ['zigzagoon', 'poochyena', 'wurmple', 'squirtle']) expect(seen).toContain(s);
  });

  it('si gana otro, no hay cinta', async () => {
    const { contest, session } = setup();
    await contest.tryEnter('cool', 0, 0, CFG);
    contest.entry!.standings = { total: [100, 0, 0, 0], round2: [100, 0, 0, 0], place: [0, 1, 2, 3] };
    contest.giveRibbon();
    expect(session.requirePlayer().data.party[0]!.ribbons ?? []).toEqual([]);
  });
});
