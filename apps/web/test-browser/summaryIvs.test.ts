import { hyperTrain, type PokemonData } from '@pokejs/core';
import { afterEach, describe, expect, it } from 'vitest';
import { pick } from './kanto';
import { at } from './play';
import type { Stage } from './stage';

/** Los IV en la ficha: lo entrenado al extremo sale con el máximo (P_SUMMARY_SCREEN_IV_HYPERTRAIN). */
let s: Stage;
afterEach(() => s.destroy());

/** Abre la ficha del primero, en la página de las características, con los IV a la vista. */
const openIvs = async (hyper: boolean): Promise<readonly string[]> => {
  s = await at('05-gym-roxanne', { features: { 'summary.ivEv': true, 'summary.ivValues': true, 'summary.hyperTrained': hyper } });
  const player = s.app.session.requirePlayer();
  const [first, ...rest] = player.data.party;
  const mon = hyperTrain({ ...first!, ivs: { hp: 1, attack: 2, defense: 3, speed: 4, spAttack: 5, spDefense: 6 } } as PokemonData, 'attack');
  s.app.session.player = player.with({ party: [mon, ...rest] });
  // START, POKéMON, el primero y su ficha; a la derecha, las características; con A, los IV.
  await s.press('start');
  await s.run(30);
  await pick(s, 'POKéMON');
  await s.run(80);
  for (const b of ['a', 'a'] as const) { await s.press(b); await s.run(120); }
  await s.press('right');
  await s.run(60);
  for (let i = 0; i < 3 && !s.texts().includes('5'); i++) { await s.press('a'); await s.run(20); }
  return s.texts();
};

describe('los IV en la ficha', () => {
  it.each([[true, '31'], [false, '2']] as const)('lo entrenado al extremo, con el máximo si se pide (%s)', async (hyper, attack) => {
    const shown = await openIvs(hyper);
    expect(shown, shown.join(' / ')).toEqual(expect.arrayContaining(['1', attack, '3', '4', '5', '6']));
    expect(s.errors).toEqual([]);
  });
});
