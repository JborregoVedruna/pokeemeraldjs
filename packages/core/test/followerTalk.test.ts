import { describe, expect, it } from 'vitest';
import { TOKENS, calmerMood, changedMood, pickScene, tokenCount, type FollowerTalkData, type FollowerTalkRule, type FollowerTalkSituation } from '../src';

const mon = {
  uid: 'a', speciesId: 'pidgey', nature: 'adamant', gender: 'male', friendship: 200, currentHp: 50, stats: { hp: 100 }, status: { kind: 'none' }, tokens: [2],
};
const situation: FollowerTalkSituation = {
  mon: mon as never, types: ['normal', 'flying'], mood: 10, held: 'berries', best: 1, map: 'Town', zone: 'MAPSEC_TOWN', weather: 'sunny', hour: 9, behavior: 'sand', wild: false,
  facing: 'left', near: 1, hidden: 0, hasFlag: (flag) => flag === 'FLAG_YES',
};
const scene = (n: number) => ({ steps: [], mood: n });
const data = (parts: Partial<FollowerTalkData>): FollowerTalkData => ({ first: [], zones: {}, rest: [], moves: {}, traits: { pidgey: 20 }, scenes: { 1: scene(1), 2: scene(2), 3: scene(3) }, ...parts });
/** ¿Se cumple esa condición en esa situación? */
const holds = (rule: Partial<FollowerTalkRule>, changes: Partial<FollowerTalkSituation> = {}): boolean =>
  pickScene(data({ first: [{ scene: 1, chance: 100, ...rule }] }), { ...situation, ...changes }, () => 0) !== null;

describe('las escenas del que sigue al jugador', () => {
  it('mira primero las generales, luego las de la zona y después las demás', () => {
    const rule = (n: number, extra: Partial<FollowerTalkRule> = {}): FollowerTalkRule => ({ scene: n, chance: 100, ...extra });
    const all = data({ first: [rule(1, { flag: 'FLAG_NO' })], zones: { MAPSEC_TOWN: [rule(2)] }, rest: [rule(3)] });
    expect(pickScene(all, situation, () => 0)?.mood).toBe(2);
    expect(pickScene(all, { ...situation, zone: null }, () => 0)?.mood).toBe(3);
    expect(pickScene(all, { ...situation, hasFlag: () => true }, () => 0)?.mood).toBe(1);
    expect(pickScene(data({}), situation, () => 0)).toBeNull();
    // Una escena que no está.
    expect(pickScene(data({ rest: [rule(9)] }), situation, () => 0)).toBeNull();
  });

  it('cada regla solo se mira algunas veces', () => {
    const some = data({ rest: [{ scene: 1, chance: 20 }] });
    expect(pickScene(some, situation, () => 19)).not.toBeNull();
    expect(pickScene(some, situation, () => 20)).toBeNull();
  });

  // Cada condición, con una que se cumple y otra que no.
  it.each<[Partial<FollowerTalkRule>, Partial<FollowerTalkRule>]>([
    [{ hp: [50, 74] }, { hp: [75, 99] }], [{ statuses: ['none'] }, { statuses: ['burn'] }], [{ natures: ['adamant'] }, { natures: ['bold'] }],
    [{ gender: 'male' }, { gender: 'other' }], [{ type: 'flying' }, { type: 'fire' }], [{ friendship: [200, 254] }, { friendship: [255, 255] }],
    [{ mood: [-29, 29] }, { mood: [30, 49] }], [{ held: 'berries' }, { held: 'mail' }], [{ held: 'any' }, { held: 'none' }], [{ trait: [0, 130] }, { trait: [21, 21] }],
    [{ best: 1 }, { best: 2 }], [{ lacksToken: 1 }, { lacksToken: 2 }], [{ flag: 'FLAG_YES' }, { flag: 'FLAG_NO' }], [{ map: 'Town' }, { map: '' }],
    [{ weathers: ['sunny'] }, { weathers: ['rain'] }], [{ behaviors: ['sand'] }, { behaviors: ['ice'] }], [{ hours: [4, 10] }, { hours: [4, 9] }], [{ wild: false }, { wild: true }],
    [{ facing: 'left' }, { facing: 'up' }], [{ near: [1, 1] }, { near: [2, 2] }], [{ hidden: [0, 0] }, { hidden: [1, 1] }],
  ])('%j se cumple y %j no', (yes, no) => {
    expect(holds(yes)).toBe(true);
    expect(holds(no)).toBe(false);
  });

  it('sin objeto, sin casilla o con una especie que no está', () => {
    expect(holds({ held: 'none' }, { held: null })).toBe(true);
    expect(holds({ held: 'any' }, { held: null })).toBe(false);
    expect(holds({ behaviors: ['sand'] }, { behavior: null })).toBe(false);
    expect(holds({ trait: [0, 255] }, { mon: { ...mon, speciesId: 'otro' } as never })).toBe(false);
  });

  it('el ánimo tiene topes y se va pasando', () => {
    expect([changedMood(100, 100), changedMood(-100, -100), changedMood(3, -5)]).toEqual([127, -127, -2]);
    expect([calmerMood(3), calmerMood(-3), calmerMood(0)]).toEqual([2, -2, 0]);
  });

  it('cuenta las hojas, y la corona como una más', () => {
    const five = Array.from({ length: TOKENS }, (_, i) => i + 1);
    expect([tokenCount({}), tokenCount({ tokens: [1, 3] }), tokenCount({ tokens: five }), tokenCount({ tokens: five, crown: true })]).toEqual([0, 2, 5, 6]);
  });
});
