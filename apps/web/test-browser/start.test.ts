import { afterEach, expect, it } from 'vitest';
import { startStage, type Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

it('carga una partida y abre el menú START', async () => {
  s = await startStage({ save: '05-gym-roxanne' });
  await s.run(60);
  await s.press('start');
  await s.until('se abre el menú', () => s.texts().includes('EXIT'));
  expect(s.texts()).toEqual(expect.arrayContaining(['POKéDEX', 'POKéMON', 'BAG', 'SAVE', 'OPTION', 'EXIT']));
  await s.press('b');
  await s.backToMap();
  expect(s.errors).toEqual([]);
});
