import { describe, expect, it } from 'vitest';
import { towerTeam, type TrainerTowerData } from '../src/index';

describe('Torre Entrenador: qué saca cada uno', () => {
  const mon = (id: string) => ({ speciesId: id, moves: [], evs: {}, ivs: {}, abilityNum: 0, personality: 0, nickname: id });
  const trainer = (p: string) => ({ mons: [0, 1, 2, 3, 4, 5].map((i) => mon(`${p}${i}`)) }) as never;
  const data = { challenges: [], maxTime: 1, picks: { single: [[0, 2], [1, 3]], double: [[0, 1]], knockout: [[0, 2, 4]] } } as TrainerTowerData;
  const ids = (list: readonly { speciesId: string }[]) => list.map((m) => m.speciesId);
  it('individual: dos del suyo; dobles: uno de cada; seguidos: uno solo', () => {
    expect(ids(towerTeam(data, { kind: 'single', prize: '', trainers: [trainer('a')] }, 1, 0))).toEqual(['a1', 'a3']);
    expect(ids(towerTeam(data, { kind: 'double', prize: '', trainers: [trainer('a'), trainer('b')] }, 0, 0))).toEqual(['a0', 'b1']);
    expect(ids(towerTeam(data, { kind: 'knockout', prize: '', trainers: [trainer('a'), trainer('b'), trainer('c')] }, 0, 2))).toEqual(['c4']);
  });
});
