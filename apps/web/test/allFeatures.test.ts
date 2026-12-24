import { describe, expect, it } from 'vitest';
import { ALWAYS, BATTLE_RULES, FEATURES, type FeatureConfig } from '@pokejs/core';
import { badTexts, breathe, startGame } from './harness';

/**
 * Todas las funciones opcionales a la vez: nada tiene que romperse por encenderlas juntas. Fuera, las que cierran el paso
 * (sin encuentros, sin huir, sin capturar, que juegue la IA…) y las que piden preparar algo antes.
 */
const LEFT_OUT = /\.(disabledFlag|neverFlag|noCatchingFlag|noRunningFlag|noTrainerSightFlag|pausedFlag|suppressFlag|specialOnly|aiPlaysFlag|noWhiteoutFlag|chargingFlag)$|^(bringPick|skyBattle)\.flag$/;
const everything = (generation: number): FeatureConfig => {
  const on: Record<string, unknown> = { 'wild.doubleChance': 50 };
  for (const [id, spec] of Object.entries(FEATURES)) {
    if (LEFT_OUT.test(id)) continue;
    if (spec.kind === 'switch') on[id] = true;
    else if (spec.kind === 'flag') on[id] = ALWAYS;
    else if (spec.kind === 'choice') on[id] = spec.values[spec.values.length - 1];
  }
  for (const r of BATTLE_RULES) on[`rules.${r}`] = generation;
  return on as FeatureConfig;
};

/** Una vez que no y otra que sí: con `moves.confirmStop`, decir siempre que no pregunta sin fin. */
const answers = (): { battleAsk: () => Promise<boolean>; chooseMoveToForget: () => Promise<number> } => {
  let yes = true;
  return { battleAsk: async () => (yes = !yes), chooseMoveToForget: async () => 0 };
};

describe.each([1, 2, 3, 4, 5, 6, 7, 8, 10])('todas las funciones a la vez, con las reglas de la generación %i', (generation) => {
  it.each(['04-rustboro', '08-slateport', '15c-route117-grass', '19b-safari-zone', '21-route124', '21m-shoal-cave-ice', '23k-battle-pyramid'])('%s: andar y luchar', async (save) => {
    const game = await startGame(save, answers(), generation, everything(generation));
    for (let lap = 0; lap < 12 && !game.over; lap++) {
      await game.walk('up', 'up', 'left', 'left', 'down', 'down', 'right', 'right');
      await game.send({ type: 'player.interact' });
      await breathe();
    }
    expect(game.events.filter((e) => e.type === 'game.error')).toEqual([]);
    expect(badTexts(game.said)).toEqual([]);
  }, 60_000);

  it('un combate contra una líder', async () => {
    const game = await startGame('05-gym-roxanne', answers(), generation, everything(generation));
    await game.send({ type: 'player.interact' });
    expect(game.events.some((e) => e.type === 'battle.ended')).toBe(true);
    expect(badTexts(game.said)).toEqual([]);
  }, 60_000);
});
