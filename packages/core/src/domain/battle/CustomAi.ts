import type { Move } from '../pokemon/Move';
import type { PokemonData } from '../pokemon/PokemonInstance';
import type { BattlerRef } from './BattleTypes';

/** Lo que ve quien decide: de los suyos, todo; de los rivales, solo lo que sabe la IA con sus banderas. */
export interface AiSituation {
  /** El que decide. */
  readonly me: BattlerRef;
  /** Los rivales que hay en el campo. */
  readonly foes: readonly BattlerRef[];
  /** El Pokémon que hay en ese puesto. */
  mon(ref: BattlerRef): PokemonData;
  /** Los movimientos que puede usar ese combatiente, o los que se le conocen. */
  moves(ref: BattlerRef): readonly Move[];
  /** El daño que espera que haga ese movimiento. */
  damage(from: BattlerRef, to: BattlerRef, move: Move): number;
  /** Los golpes que hacen falta para debilitarlo; 0 o un número enorme si no puede. */
  hits(from: BattlerRef, to: BattlerRef, move: Move): number;
  /** ¿Se mueve `a` antes que `b` con ese movimiento? */
  faster(a: BattlerRef, b: BattlerRef, move?: Move | null): boolean;
  /** Una tirada: verdadero ese tanto por ciento de las veces. */
  chance(percent: number): boolean;
}

/**
 * Cómo decide la IA en un combate concreto, escrito por el juego (AiScoreFunc, AiSwitchFunc y AiMonChoiceFunc). El juego las registra
 * con un nombre en `GameDefinition.battleAi` y un guion pide la que quiera para el próximo combate.
 */
export interface CustomAi {
  /** Los puntos de un movimiento contra un objetivo, a partir de los que ya le ha dado la IA (100 es lo normal). */
  readonly score?: (situation: AiSituation, move: Move, target: BattlerRef, score: number) => number;
  /** Por quién se retira en lugar de atacar (su sitio en el equipo, de los que pueden salir); `null`, que decida la IA. */
  readonly switchTo?: (situation: AiSituation, bench: readonly number[]) => number | null;
  /** A quién saca cuando toca sacar a alguien; `null`, que decida la IA. `free`: el anterior ha caído y sale sin gastar turno. */
  readonly choose?: (situation: AiSituation, bench: readonly number[], free: boolean) => number | null;
}

/** Qué IA propia lleva cada decisión del próximo combate, por su nombre; vacío, ninguna. */
export type CustomAiNames = { readonly [K in keyof CustomAi]?: string };
/** La orden de guion de cada decisión. */
export const CUSTOM_AI_ORDERS: Readonly<Record<string, keyof CustomAi>> = { setdynamicaifunc: 'score', setdynamicswitchaifunc: 'switchTo', setdynamicmonchoiceaifunc: 'choose' };
