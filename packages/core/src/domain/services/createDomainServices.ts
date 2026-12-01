import type { BattleCatalog } from './impl/battle/BattleCatalog';
import { TurnBasedBattleEngine } from './impl/battle/TurnBasedBattleEngine';
import { DefaultDamageCalculator } from './impl/DefaultDamageCalculator';
import { DefaultPokemonFactory } from './impl/DefaultPokemonFactory';
import { GridOverworldEngine, type GridOverworldOptions } from './impl/GridOverworldEngine';
import type { BattleEngine } from './BattleEngine';
import type { OverworldEngine } from './OverworldEngine';
import type { PokemonFactory } from './PokemonFactory';
import type { RandomSource } from './RandomSource';

export interface DomainServiceSet {
  readonly overworld: OverworldEngine;
  readonly battle: BattleEngine;
  readonly pokemonFactory: PokemonFactory;
}

/** Crea las implementaciones por defecto de los servicios de dominio. */
export const createDomainServices = (
  catalog: BattleCatalog,
  random: RandomSource,
  overworldOptions: GridOverworldOptions = {},
): DomainServiceSet => ({
  overworld: new GridOverworldEngine(overworldOptions),
  battle: new TurnBasedBattleEngine(catalog, new DefaultDamageCalculator(), random),
  pokemonFactory: new DefaultPokemonFactory(),
});
