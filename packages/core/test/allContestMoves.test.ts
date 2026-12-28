import { describe, expect, it } from 'vitest';
import movesAll from '../../../packages/pokeengine/public/data/moves.json';
import contestJson from '../../../packages/pokeemerald/public/data/contest.json';
import { CONTEST_CATEGORIES, CONTEST_NUM_APPEALS, ContestGame, SeededRandom, chooseContestMove, type ContestData, type ContestJson, type ContestMoveInfo, type Contestant } from '../src';

/** Concursos enteros con los rivales, los movimientos y la IA de verdad: cada efecto actúa, y las cuentas siempre cuadran. */
const contest = contestJson as unknown as ContestJson;
const MOVES = new Map((movesAll as unknown as { id: string; contest?: ContestMoveInfo }[]).flatMap((m) => (m.contest ? [[m.id, m.contest] as const] : [])));
const EFFECTS = Object.keys(contest.effects);
/** Los que ningún movimiento usa en expansion con la generación que lleva: se prueban con uno inventado. */
const UNUSED = EFFECTS.filter((effect) => ![...MOVES.values()].some((m) => m.effect === effect));
for (const [i, effect] of UNUSED.entries()) MOVES.set(`prueba_${effect}`, { category: CONTEST_CATEGORIES[i % 5]!, effect, comboStarter: null, comboMoves: [] });
const DATA = { move: (id: string) => MOVES.get(id), effect: (id: string) => contest.effects[id] } as unknown as ContestData;
/** Un movimiento de cada efecto. */
const moveOf = (effect: string): string | undefined => [...MOVES].find(([, m]) => m.effect === effect)?.[0];
const contestant = (name: string, moves: readonly string[], cool = 50, aiFlags: readonly string[] = []): Contestant => ({
  nickname: name, trainerName: name, species: 'zigzagoon', moves, cool, beauty: 40, cute: 30, smart: 20, tough: 10, sheen: 50, aiFlags, isPlayer: name === 'YO',
});
const play = (game: ContestGame, choose: (i: number) => string | null) => {
  const events = [];
  for (let round = 0; round < CONTEST_NUM_APPEALS; round++) {
    game.setChosenMoves([0, 1, 2, 3].map(choose));
    for (let turn = 0; turn < 4; turn++) events.push(...game.doAppeal(turn));
    game.finishRound();
    expect([...game.turnOrder].sort()).toEqual([0, 1, 2, 3]);
    if (!game.nextRound()) break;
  }
  return events;
};

describe('todos los efectos de concurso', () => {
  it('son los 48 del original, y 33 los usa algún movimiento', () => {
    expect([EFFECTS.length, UNUSED.length]).toEqual([48, 15]);
  });

  it.each(EFFECTS)('%s: con cada otro efecto, el concurso acaba con cuatro puestos y unas cuentas que cuadran', (effect) => {
    const own = moveOf(effect)!;
    for (const [i, category] of CONTEST_CATEGORIES.entries()) {
      const pick = (n: number): string => moveOf(EFFECTS[(n * 7 + i * 11 + EFFECTS.indexOf(effect)) % EFFECTS.length]!)!;
      const teams = [[own, pick(1)], [pick(2), own], [pick(3), pick(4)], [pick(5), own]];
      const game = new ContestGame(category, teams.map((m, n) => contestant(['YO', 'B', 'C', 'D'][n]!, m, 20 * n)), DATA, new SeededRandom(i + EFFECTS.indexOf(effect) * 5));
      let n = 0;
      const events = play(game, (who) => teams[who]![Math.floor(n++ / 4) % 2]!);
      expect(events.some((e) => e.kind === 'appealed' && e.move === own)).toBe(true);
      for (const e of events) if (e.kind === 'result_text') expect(e.stringId).toMatch(/^CONTEST_STRING_[A-Z_0-9]+$/);
      expect(game.applauseLevel).toBeGreaterThanOrEqual(0);
      expect(game.applauseLevel).toBeLessThanOrEqual(5);
      const { total, round2, place } = game.finalStandings();
      expect([...place].sort()).toEqual([0, 1, 2, 3]);
      expect(total).toEqual(round2.map((points, who) => points + game.round1[who]!));
      expect(total[place.indexOf(0)]).toBe(Math.max(...total));
    }
  });
});

describe('la IA de los rivales de verdad', () => {
  it('los 96, de cuatro en cuatro: siempre eligen uno de sus movimientos y el concurso se acaba', () => {
    const { opponents, ai } = contest as unknown as { opponents: { trainerName: string; moves: string[]; categories: string[]; aiFlags: string[]; condition: Record<string, number> }[]; ai: Parameters<typeof chooseContestMove>[2] };
    const used = new Set<number>();
    for (let g = 0; g < opponents.length; g += 4) {
      const four = opponents.slice(g, g + 4).map((o): Contestant => ({ ...contestant(o.trainerName, o.moves, 0, o.aiFlags), ...(o.condition as unknown as Partial<Contestant>) }));
      for (const category of CONTEST_CATEGORIES) {
        const random = new SeededRandom(g + CONTEST_CATEGORIES.indexOf(category));
        const game = new ContestGame(category, four, DATA, random);
        play(game, (i) => {
          const slot = chooseContestMove(game, i, ai, random);
          used.add(slot);
          expect(four[i]!.moves[slot]).toBeDefined();
          return four[i]!.moves[slot]!;
        });
        expect([...game.finalStandings().place].sort()).toEqual([0, 1, 2, 3]);
      }
    }
    expect([...used].sort()).toEqual([0, 1, 2, 3]);
  });
});
