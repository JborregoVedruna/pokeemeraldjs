import { MapId, PlayerState } from '../src';

export { MapId };
/** Un jugador recién empezado en ese mapa, con los cambios que hagan falta. */
export const playerAt = (mapId: MapId, changes: Record<string, unknown> = {}): PlayerState =>
  PlayerState.fromJSON({
    name: 'ANA', gender: 'female', trainerId: 1, party: [], inventory: { items: [], key_items: [], poke_balls: [], tm_hm: [], berries: [] }, money: 0, badges: [], flags: [], vars: {},
    pokedex: { seen: [], caught: [] }, location: { mapId, position: { x: 0, y: 0 }, facing: 'down' }, movementMode: 'walk', playTimeSeconds: 0, ...changes,
  } as never);
