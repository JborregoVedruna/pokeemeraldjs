import { type FeatureConfig } from '../config/Features';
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
  /** Para elegir la generación de cada regla (`gen`). */
  readonly rules?: { readonly features?: FeatureConfig };
  /** Lo que mira el crítico de la 1.ª generación: su Velocidad base. */
  readonly attackerBaseSpeed?: number;
  readonly isDoubleBattle: boolean;
  readonly targetsCount: number;
  readonly screens: { readonly reflect: boolean; readonly lightScreen: boolean };
  /** Fuerza el resultado (tests / movimientos que siempre son críticos). */
  readonly forceCritical?: boolean;
  /** Fuerza la tirada aleatoria (85-100) en lugar de sortearla. */
  readonly fixedRoll?: number;
  /** Etapas extra de crítico (Foco Energía +2, objetos...). */
  readonly extraCritStages?: number;
  /** Objetos equipados del atacante y del defensor (HOLD_EFFECT_*), con sus parámetros. */
  readonly items?: {
    readonly attacker: { readonly effect: string; readonly param: number; readonly type: string | null } | null;
    readonly defender: { readonly effect: string; readonly param: number; readonly type: string | null } | null;
  };
  /** El defensor puede evolucionar todavía (Mineral Evolutivo). */
  readonly defenderCanEvolve?: boolean;
  /** Teracristalización: multiplicador por tipo en vez del normal y potencia mínima (60) de los movimientos de su teratipo. */
  readonly stabMultiplier?: number;
  readonly minimumPower?: number;
  /** Habilidades del entorno: aliados (Batería, Fuerza Aura, Compañerismo, Acero Templado…) y las "de ruina". */
  readonly abilityContext?: {
    readonly attackerAlly?: string;
    readonly defenderAlly?: string;
    /** Habilidades de ruina activas de otros combatientes (respecto al atacante y al defensor). */
    readonly ruinAgainstAttacker?: readonly string[];
    readonly ruinAgainstDefender?: readonly string[];
    /** Aura Feérica / Aura Oscura / Rompeaura en el campo. */
    readonly auras?: readonly string[];
    /** Último en moverse este turno (Cálculo Final). */
    readonly attackerMovesLast?: boolean;
    /** El defensor acaba de entrar este turno (Vigilante). */
    readonly defenderJustEntered?: boolean;
    /** Aliados debilitados (General Supremo). */
    readonly faintedAllies?: number;
    /** Absorbe Fuego activado. */
    readonly flashFire?: boolean;
    /** Estadística potenciada por Paleosíntesis / Carga Cuark. */
    readonly attackerParadox?: string;
    readonly defenderParadox?: string;
    /** Inicio Lento activo. */
    readonly slowStart?: boolean;
    /** Campo activo (Pelaje Hierba, Motor Hadrón). */
    readonly terrain?: string | null;
    /** Potencia Bruta aplica (el movimiento tenía efectos secundarios). */
    readonly sheerForce?: boolean;
    /** El movimiento se golpea con contacto (Garra Dura, Peluche). */
    readonly contact?: boolean;
  };
}

export interface DamageResult {
  readonly damage: number;
  readonly critical: boolean;
  readonly effectiveness: number;
  readonly stab: boolean;
  /** Multiplicador aleatorio aplicado (85-100) / 100. */
  readonly randomFactor: number;
  readonly immune: boolean;
  /** La gema del atacante se ha gastado (+30 %). */
  readonly gemUsed?: boolean;
  /** La baya del defensor ha reducido el daño a la mitad (y se ha gastado). */
  readonly resistBerryUsed?: boolean;
}

/**
 * Servicio de dominio (implementación en FASE 3) que replica
 * CalculateMoveDamage / CalcCritChanceStage de battle_util.c.
 */
export interface DamageCalculator {
  calculate(context: DamageContext, random: RandomSource): DamageResult;
  criticalHitChance(stage: number, rules?: DamageContext['rules']): number;
}
