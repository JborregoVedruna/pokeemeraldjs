import { maxPp, type Move } from '../pokemon/Move';
import type { PokemonData } from '../pokemon/PokemonInstance';

/** HealPokemon: todos los PS y PP, sin estado. */
export const fullyHealed = (mon: PokemonData, moves: ReadonlyMap<string, Move>): PokemonData => ({
  ...mon,
  currentHp: mon.stats.hp,
  status: { kind: 'none' },
  moves: mon.moves.map((m) => {
    const move = moves.get(m.moveId);
    return move ? { ...m, pp: maxPp(move, m.ppUps) } : m;
  }),
});
