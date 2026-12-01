import type { Weather } from '../battle/Weather';
import type { Move } from '../pokemon/Move';
import type { PokemonData } from '../pokemon/PokemonInstance';
import type { PokemonType } from '../pokemon/PokemonType';
import type { StatStages } from '../pokemon/Stats';
import type { TypeChart } from '../pokemon/TypeChart';
import type { RandomSource } from './RandomSource';

/** Todo lo que necesita el cálculo de daño, sin acoplarse al estado completo del combate. */
export interface DamageContext {
  readonly attacker: {
    readonly pokemon: PokemonData;
    readonly types: readonly PokemonType[];
    readonly stages: StatStages;
    readonly abilityId: string;
  };
  readonly defender: {
    readonly pokemon: PokemonData;
    readonly types: readonly PokemonType[];
    readonly stages: StatStages;
    readonly abilityId: string;
  };
  readonly move: Move;
  readonly weather: Weather;
  readonly typeChart: TypeChart;
  readonly isDoubleBattle: boolean;
  readonly targetsCount: number;
  readonly screens: { readonly reflect: boolean; readonly lightScreen: boolean };
  /** Fuerza el resultado (tests / movimientos que siempre son críticos). */
  readonly forceCritical?: boolean;
  /** Fuerza la tirada aleatoria (85-100) en lugar de sortearla. */
  readonly fixedRoll?: number;
  /** Etapas extra de crítico (Foco Energía +2, objetos...). */
  readonly extraCritStages?: number;
}

export interface DamageResult {
  readonly damage: number;
  readonly critical: boolean;
  readonly effectiveness: number;
  readonly stab: boolean;
  /** Multiplicador aleatorio aplicado (85-100) / 100. */
  readonly randomFactor: number;
  readonly immune: boolean;
}

/**
 * Servicio de dominio (implementación en FASE 3) que replica
 * CalculateMoveDamage / CalcCritChanceStage de battle_util.c.
 */
export interface DamageCalculator {
  calculate(context: DamageContext, random: RandomSource): DamageResult;
  criticalHitChance(stage: number): number;
}
