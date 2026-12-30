import { describe, expect, it } from 'vitest';
import { startingStatusesOf } from '../src/lib/startingStatuses';

describe('lo que un entrenador trae puesto (Starting Status)', () => {
  it('uno o varios separados por barras; sin la línea, nada', () => {
    expect(startingStatusesOf('Electric Terrain Temporary / Spikes Player L2')).toEqual({ startingStatuses: ['electric_terrain_temporary', 'spikes_player_l2'] });
    expect([startingStatusesOf('Trick Room'), startingStatusesOf(undefined), startingStatusesOf(' ')]).toEqual([{ startingStatuses: ['trick_room'] }, {}, {}]);
  });
});
