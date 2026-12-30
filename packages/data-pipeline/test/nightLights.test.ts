import { expect, it } from 'vitest';
import { nightLightsOf } from '../src/lib/nightLights';

it('las luces de un mapa: su clase por nombre o por número, y su bandera', () => {
  const light = (x: number, kind?: string, flag?: string) => ({ graphics_id: 'OBJ_EVENT_GFX_LIGHT_SPRITE', x, y: 2, ...(kind ? { trainer_sight_or_berry_tree_id: kind } : {}), ...(flag ? { flag } : {}) });
  expect(nightLightsOf([light(1), { graphics_id: 'OBJ_EVENT_GFX_BOY_1', x: 9, y: 9 }, light(2, 'LIGHT_TYPE_PKMN_CENTER_SIGN', '0'), light(3, '2', 'FLAG_X'), light(4, '9'), light(5, 'OTRA')])).toEqual([
    { at: { x: 1, y: 2 }, look: 'ball' }, { at: { x: 2, y: 2 }, look: 'center_sign' }, { at: { x: 3, y: 2 }, look: 'mart_sign', hideFlag: 'FLAG_X' },
    { at: { x: 4, y: 2 }, look: 'mart_sign' }, { at: { x: 5, y: 2 }, look: 'ball' },
  ]);
});
