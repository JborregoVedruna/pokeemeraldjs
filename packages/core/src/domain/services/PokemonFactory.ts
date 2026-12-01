import type { PokemonInstance } from '../pokemon/PokemonInstance';
import type { Species } from '../pokemon/Species';
import type { Move } from '../pokemon/Move';
import type { TrainerPokemonTemplate } from '../trainer/Trainer';
import type { RandomSource } from './RandomSource';

export interface CreatePokemonInput {
  readonly species: Species;
  readonly level: number;
  /** Catálogo para resolver PP de los movimientos aprendidos. */
  readonly moves: ReadonlyMap<string, Move>;
  readonly originalTrainer?: { readonly name: string; readonly id: number };
  readonly template?: TrainerPokemonTemplate;
}

/**
 * Crea instancias (personality, IVs, naturaleza, sexo, shiny, stats, moveset)
 * como CreateMon de pokemon.c. Implementación en FASE 3.
 */
export interface PokemonFactory {
  create(input: CreatePokemonInput, random: RandomSource): PokemonInstance;
}
