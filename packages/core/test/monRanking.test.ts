import { describe, expect, it } from 'vitest';
import { conditionRanking, ribbonRanking, Storage, type PokemonData } from '../src';
import { makePlayer, makePokemon } from './helpers';

const mon = (nickname: string, cool: number, extra: Partial<PokemonData> = {}): PokemonData => ({ ...makePokemon('zigzagoon', 5).data, nickname, condition: { cool, beauty: 0, cute: 0, smart: 0, tough: 0, sheen: 0 }, ...extra });
const player = makePlayer({ x: 0, y: 0 }, 'down').with({
  party: [mon('A', 10), mon('B', 50, { ribbons: ['effort'] }), mon('HUEVO', 255, { isEgg: true })],
  boxes: [[], [null, mon('C', 50, { ribbons: ['effort', 'champion'] }), mon('D', 0)]],
});

describe('listas de Pokémon del POKéNAV', () => {
  it('BUSCAR ordena de mayor a menor, con los empatados en el mismo puesto', () => {
    expect(conditionRanking(player, 'cool').map((e) => [e.mon.nickname, e.rank])).toEqual([['B', 1], ['C', 1], ['A', 3], ['D', 4]]);
    expect(conditionRanking(player, 'cool')[1]?.loc).toEqual({ area: 'box', box: 1, index: 1 });
  });

  it('CINTAS: solo los que tienen, de más a menos', () => {
    expect(ribbonRanking(player).map((e) => e.mon.nickname)).toEqual(['C', 'B']);
  });

  it('se marca a un Pokémon del equipo o de una caja', () => {
    const marked = Storage.setMarkingsAt(Storage.setMarkingsAt(player, { area: 'party', index: 0 }, 5), { area: 'box', box: 1, index: 1 }, 8);
    expect([marked.data.party[0]?.markings, marked.data.boxes[1]?.[1]?.markings, marked.data.party[1]?.markings]).toEqual([5, 8, undefined]);
  });
});
