/** Tipos elementales (TYPE_* de include/constants/pokemon.h en pokeemerald-expansion). */
export const POKEMON_TYPES = [
  'normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel',
  'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark', 'fairy',
  'stellar', 'mystery',
] as const;
export type PokemonType = (typeof POKEMON_TYPES)[number];

/** ¿Es uno de los tipos que existen? */
export const isPokemonType = (value: string): value is PokemonType =>
  (POKEMON_TYPES as readonly string[]).includes(value);
