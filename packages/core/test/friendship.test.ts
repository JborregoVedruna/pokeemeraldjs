import { describe, expect, it } from 'vitest';
import { adjustFriendship, GameSession, itemFriendship, soothingItems, type PokemonData } from '../src';
import { friendshipContext } from '../src/application/pokemon/friendshipContext';
import { calm, ITEMS, mon } from './battlePlay';

/** Uno con esa amistad. */
const friend = (friendship: number, more: Partial<PokemonData> = {}): PokemonData => ({ ...mon('snorlax', calm), friendship, caughtBall: 'poke_ball', ...more } as PokemonData);
const bell = { heldItemId: 'soothe_bell' as PokemonData['heldItemId'] };
const soothing = soothingItems(ITEMS.values());

describe('CalculateFriendshipBonuses', () => {
  it('el Cascabel Alivio aumenta la mitad lo que sube, no lo que baja', () => {
    expect(soothing).toEqual(new Set(['soothe_bell']));
    expect(adjustFriendship(friend(50, bell), 'grow_level', { soothing }).friendship).toBe(57);
    expect(adjustFriendship(friend(50, bell), 'grow_level').friendship).toBe(55);
    expect(adjustFriendship(friend(50, bell), 'faint_large', { soothing }).friendship).toBe(45);
    expect(itemFriendship(friend(50, bell), [10, 5, 2], { soothing }).friendship).toBe(65);
  });

  it('la Lujo Ball y el sitio donde se conocieron dan uno más, salvo si no cambia nada', () => {
    const cozy = friend(50, { caughtBall: 'luxury_ball', met: { level: 5, mapSection: 'HOME' } } as Partial<PokemonData>);
    expect(adjustFriendship(cozy, 'walking', { mapSection: 'HOME' }).friendship).toBe(53);
    expect(adjustFriendship(cozy, 'walking', { mapSection: 'AWAY' }).friendship).toBe(52);
    expect(adjustFriendship({ ...cozy, friendship: 210 }, 'battle_item', { mapSection: 'HOME' }).friendship).toBe(210);
  });

  it('un huevo no cambia: ese número son sus ciclos', () => {
    expect(adjustFriendship(friend(20, { isEgg: true }), 'walking').friendship).toBe(20);
  });

  it('mira el mapa en el que se está y el catálogo de objetos', async () => {
    const session = new GameSession();
    expect(await friendshipContext(session, { getAllItems: async () => ITEMS as never })).toEqual({ mapSection: null, soothing });
    expect(await friendshipContext(session, {} as never)).toEqual({ mapSection: null, soothing: new Set() });
    expect(await friendshipContext(session, { getAllItems: () => Promise.reject(new Error('sin datos')) })).toEqual({ mapSection: null, soothing: new Set() });
  });
});
