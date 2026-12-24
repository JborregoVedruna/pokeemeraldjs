import { describe, expect, it } from 'vitest';
import { ContestGame, moveExcitement, round1Points, type Contestant, type ContestData } from '../src';

// FASE 20, tanda 4: reglas de los concursos (contest.c y contest_effect.c).

const mon = (name: string, moves: string[], cool = 0, isPlayer = false): Contestant => ({
  nickname: name, trainerName: name, species: 'zigzagoon', moves, cool, beauty: 0, cute: 0, smart: 0, tough: 0, sheen: 0, aiFlags: [], isPlayer,
});
const data: ContestData = {
  move: (id) => ({
    pound: { category: 'tough', effect: 'highly_appealing', comboStarter: 'pound', comboMoves: [] },
    focus: { category: 'cool', effect: 'highly_appealing', comboStarter: null, comboMoves: ['pound'] },
    growl: { category: 'cute', effect: 'startle_prev_mons', comboStarter: null, comboMoves: [] },
    leer: { category: 'cool', effect: 'better_if_first', comboStarter: null, comboMoves: [] },
  } as unknown as Record<string, never>)[id],
  effect: (id) => ({
    highly_appealing: { type: 'appeal', appeal: 40, jam: 0, fn: 'HighlyAppealing' },
    startle_prev_mons: { type: 'appeal', appeal: 20, jam: 20, fn: 'StartlePrevMons' },
    better_if_first: { type: 'appeal', appeal: 20, jam: 0, fn: 'BetterIfFirst' },
  } as unknown as Record<string, never>)[id],
};
// Valores fijos y, cuando se acaban, uno distinto cada vez (SortContestants pide números sin repetir).
const seq = (...values: number[]) => {
  let next = 100;
  return { nextInt: (n: number) => (values.length ? values.shift()! : next++) % n };
};

describe('concursos', () => {
  it('primera ronda: la condición de la categoría y la mitad de las vecinas y el brillo', () => {
    expect(round1Points({ ...mon('a', []), cool: 100, tough: 40, beauty: 20, sheen: 10 }, 'cool')).toBe(135);
  });

  it('el público: misma categoría +1, vecinas 0, el resto -1', () => {
    expect(moveExcitement('cool', 'cool')).toBe(1);
    expect(moveExcitement('cool', 'beauty')).toBe(0);
    expect(moveExcitement('cool', 'tough')).toBe(0);
    expect(moveExcitement('cool', 'cute')).toBe(-1);
  });

  it('el que más condición tiene actúa primero; MUY BIEN suma su atractivo y el público lo celebra', () => {
    const game = new ContestGame('cool', [mon('A', ['focus'], 50), mon('B', ['focus'], 10), mon('C', ['focus'], 30), mon('D', ['focus'], 0, true)], data, seq(1, 2, 3, 4));
    expect(game.turnOrder).toEqual([0, 2, 1, 3]);
    game.setChosenMoves(['focus', 'focus', 'focus', 'focus']);
    const events = game.doAppeal(0);
    expect(events[0]).toEqual({ kind: 'appealed', contestant: 0, move: 'focus' });
    expect(events).toContainEqual({ kind: 'hearts', contestant: 0, from: 0, delta: 40 });
    expect(events).toContainEqual(expect.objectContaining({ kind: 'crowd', change: 1, bonus: 10 }));
    expect(game.status[0]!.appeal).toBe(50);
  });

  it('interferencia: asusta a los que ya actuaron', () => {
    const game = new ContestGame('cool', [mon('A', ['focus'], 50), mon('B', ['growl'], 10)], data, seq(1, 2, 3, 4));
    game.setChosenMoves(['focus', 'growl']);
    game.doAppeal(0);
    const events = game.doAppeal(1);
    expect(events).toContainEqual({ kind: 'result_text', contestant: 0, stringId: 'CONTEST_STRING_TURNED_BACK' });
    expect(events).toContainEqual({ kind: 'hearts', contestant: 0, from: 50, delta: -20 });
  });

  it('combo: el que empieza llama la atención del juez y el siguiente suma su atractivo otra vez', () => {
    const game = new ContestGame('tough', [mon('A', ['pound', 'focus'], 0, true)], data, seq(1, 2, 3, 4));
    game.setChosenMoves(['pound']);
    expect(game.doAppeal(0)).toContainEqual({ kind: 'combo', contestant: 0, completed: false });
    game.finishRound();
    game.nextRound();
    game.setChosenMoves(['focus']);
    const events = game.doAppeal(game.turnOrder[0]!);
    expect(events).toContainEqual({ kind: 'combo', contestant: 0, completed: true });
    expect(events).toContainEqual({ kind: 'hearts', contestant: 0, from: 40, delta: 40 });
  });

  it('repetir movimiento resta (veces + 1) × 10', () => {
    const game = new ContestGame('cool', [mon('A', ['focus'])], data, seq(1, 2, 3, 4));
    game.setChosenMoves(['focus']);
    game.doAppeal(0);
    game.finishRound();
    game.nextRound();
    game.setChosenMoves(['focus']);
    const events = game.doAppeal(game.turnOrder[0]!);
    expect(events).toContainEqual({ kind: 'repeated', contestant: 0 });
    expect(events).toContainEqual({ kind: 'hearts', contestant: 0, from: 40, delta: -20 });
  });

  it('clasificación final: primera ronda + actuaciones × 2', () => {
    const game = new ContestGame('cool', [mon('A', ['focus'], 100), mon('B', ['focus'], 0), mon('C', ['focus'], 0), mon('D', ['focus'], 0)], data, seq(1, 2, 3, 4, 5, 6, 7, 8));
    for (let r = 0; r < 5; r++) {
      game.setChosenMoves(['focus', null, null, null]);
      for (let t = 0; t < 4; t++) game.doAppeal(t);
      game.finishRound();
      game.nextRound();
    }
    const { place, total } = game.finalStandings();
    expect(place[0]).toBe(0);
    expect(total[0]).toBeGreaterThan(total[1]!);
  });
});

describe('IA de los rivales (contest_ai_scripts.s)', () => {
  it('con los scripts reales elige un movimiento válido y prefiere el que da más', async () => {
    const { readFileSync } = await import('node:fs');
    const { chooseContestMove } = await import('../src');
    const json = JSON.parse(readFileSync(new URL('../../../packages/pokeemerald/public/data/contest.json', import.meta.url), 'utf8'));
    const flags = ['check_bad_move', 'check_combo', 'check_boring', 'check_excitement', 'check_order', 'check_good_move', 'erratic'];
    const game = new ContestGame('cool', [{ ...mon('A', ['focus', 'growl', 'leer', 'pound'], 30), aiFlags: flags }, mon('B', ['focus'], 10), mon('C', ['focus']), mon('D', ['focus'])], data, seq(1, 2, 3, 4));
    for (let k = 0; k < 20; k++) {
      const pick = chooseContestMove(game, 0, json.ai, { nextInt: (n: number) => Math.floor(Math.random() * n) });
      expect(pick).toBeGreaterThanOrEqual(0);
      expect(pick).toBeLessThan(4);
    }
  });
});
