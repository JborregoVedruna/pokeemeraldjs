import { expect, it } from 'vitest';
import { shiningLights, type NightLight } from '../src';

it('de noche se encienden las que no esconde su bandera; de día, ninguna', () => {
  const lights: NightLight[] = [{ at: { x: 1, y: 1 }, look: 'ball' }, { at: { x: 2, y: 1 }, look: 'center_sign', hideFlag: 'FLAG_A' }, { at: { x: 3, y: 1 }, look: 'mart_sign', hideFlag: 'FLAG_B' }];
  const hidden = (flag: string): boolean => flag === 'FLAG_A';
  expect(shiningLights(lights, true, hidden)).toEqual([lights[0], lights[2]]);
  expect(shiningLights(lights, false, hidden)).toEqual([]);
  expect(shiningLights(undefined, true, hidden)).toEqual([]);
});
