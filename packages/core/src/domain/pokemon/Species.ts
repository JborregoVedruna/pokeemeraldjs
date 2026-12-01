import type { Brand } from '../../shared/Brand';
import type { AbilityId } from './Ability';
import type { GrowthRate } from './GrowthRate';
import type { MoveId } from './Move';
import type { PokemonType } from './PokemonType';
import type { BaseStats, EffortValues } from './Stats';

/** Identificador estable (p. ej. "bulbasaur"), derivado de SPECIES_* en el pipeline. */
export type SpeciesId = Brand<string, 'SpeciesId'>;
export const SpeciesId = (value: string): SpeciesId => value as SpeciesId;

/** Proporción de hembras en 1/254 (MON_MALE = 0, MON_FEMALE = 254, MON_GENDERLESS = 255). */
export type GenderRatio = number;
export const GENDERLESS: GenderRatio = 255;

export interface LevelUpMove {
  readonly level: number;
  readonly moveId: MoveId;
}

/**
 * Cómo evoluciona (EVO_* de pokeemerald-expansion). `level` con nivel 0 y condiciones
 * cubre la amistad, la hora, conocer un movimiento…; `split` es la segunda especie que
 * aparece al evolucionar otra (Nincada → Shedinja).
 */
export type EvolutionMethod =
  | { readonly kind: 'level'; readonly level: number }
  | { readonly kind: 'item'; readonly itemId: string }
  | { readonly kind: 'trade' }
  | { readonly kind: 'battle_end' }
  | { readonly kind: 'split'; readonly from: SpeciesId }
  | { readonly kind: 'other'; readonly raw: string };

/** Condiciones adicionales (CONDITIONS({IF_*, …})): todas deben cumplirse. */
export type EvolutionCondition =
  | { readonly kind: 'min_friendship'; readonly value: number }
  | { readonly kind: 'hold_item'; readonly itemId: string }
  | { readonly kind: 'knows_move'; readonly moveId: string }
  | { readonly kind: 'knows_move_type'; readonly type: string }
  | { readonly kind: 'time'; readonly time: 'morning' | 'day' | 'evening' | 'night'; readonly not?: boolean }
  | { readonly kind: 'region'; readonly region: string; readonly not?: boolean }
  | { readonly kind: 'gender'; readonly gender: 'male' | 'female' }
  | { readonly kind: 'personality'; readonly part: 'upper_mod10' | 'mod100'; readonly op: 'lt' | 'eq' | 'gt'; readonly value: number }
  | { readonly kind: 'attack_vs_defense'; readonly op: 'lt' | 'eq' | 'gt' }
  | { readonly kind: 'min_beauty'; readonly value: number }
  | { readonly kind: 'in_map_section'; readonly mapSection: string }
  | { readonly kind: 'in_map'; readonly mapId: string }
  | { readonly kind: 'species_in_party'; readonly speciesId: string }
  | { readonly kind: 'bag_item_count'; readonly itemId: string; readonly count: number }
  | { readonly kind: 'other'; readonly raw: string };

export interface Evolution {
  readonly into: SpeciesId;
  readonly method: EvolutionMethod;
  readonly conditions?: readonly EvolutionCondition[];
}

/** Datos de especie extraídos de src/data/pokemon/species_info/*.h (gSpeciesInfo). */
export interface Species {
  readonly id: SpeciesId;
  readonly nationalDex: number;
  readonly name: string;
  readonly types: readonly [PokemonType] | readonly [PokemonType, PokemonType];
  readonly baseStats: BaseStats;
  readonly abilities: readonly AbilityId[];
  readonly hiddenAbility: AbilityId | null;
  readonly catchRate: number;
  readonly baseExpYield: number;
  readonly evYield: EffortValues;
  readonly genderRatio: GenderRatio;
  readonly eggCycles: number;
  readonly baseFriendship: number;
  readonly growthRate: GrowthRate;
  readonly heightDm: number;
  readonly weightHg: number;
  /** Número en la Pokédex regional (ausente si no está en ella). */
  readonly regionalDex?: number;
  /** Datos de la Pokédex: categoría ("Pokémon Geco") y descripción. */
  readonly category?: string;
  readonly description?: string;
  /** Singular (Jirachi, Deoxys…): no cuenta para completar la Pokédex regional. */
  readonly mythical?: boolean;
  /** Zonas del mapa de la región (MAPSEC_*) donde aparece en estado salvaje. */
  readonly areas?: readonly string[];
  readonly levelUpMoves: readonly LevelUpMove[];
  /** Movimientos que puede aprender con MT/MO (solo los de las máquinas exportadas). */
  readonly teachableMoves?: readonly MoveId[];
  readonly evolutions: readonly Evolution[];
  readonly sprites: SpeciesSprites;
}

/** Rutas relativas a /assets generadas por el data-pipeline. */
export interface SpeciesSprites {
  /** Hoja vertical de 64x64 por frame (anim_front). */
  readonly front: string;
  readonly frontShiny: string;
  readonly frontFrames: number;
  readonly back: string;
  readonly backShiny: string;
  /** Icono de menú: 32x32 por frame, 2 frames. */
  readonly icon: string;
}
