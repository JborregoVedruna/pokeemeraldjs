import type { Brand } from '../../shared/Brand';
import type { PokemonType } from './PokemonType';

export type MoveId = Brand<string, 'MoveId'>;
export const MoveId = (value: string): MoveId => value as MoveId;

export type MoveCategory = 'physical' | 'special' | 'status';

/** MOVE_TARGET_* simplificado. */
export type MoveTarget =
  | 'selected'
  | 'user'
  | 'random_opponent'
  | 'all_opponents'
  | 'all_others'
  | 'ally'
  | 'user_or_ally'
  | 'user_and_ally'
  | 'field'
  | 'opponents_field'
  | 'users_field'
  | 'depends';

export interface MoveFlags {
  readonly makesContact: boolean;
  readonly sound: boolean;
  readonly punch: boolean;
  readonly bite: boolean;
  readonly protectable: boolean;
  readonly mirrorMove: boolean;
  readonly highCritRatio: boolean;
}

/** Efecto secundario (EFFECT_* + additionalEffects de moves_info.h). */
export interface MoveEffect {
  readonly kind: string;
  readonly chance: number | null;
  readonly params?: Readonly<Record<string, number | string | boolean>>;
}

/** Concursos (contestCategory, contestEffect y los combos de moves_info.h). */
export interface MoveContestData {
  /** CONTEST_CATEGORY_* en minúsculas: cool, beauty, cute, smart, tough. */
  readonly category: string;
  /** CONTEST_EFFECT_* en minúsculas (data/contest.json tiene el atractivo, la interferencia y el texto). */
  readonly effect: string;
  /** COMBO_STARTER_* que inicia (sin prefijo, en minúsculas) o null. */
  readonly comboStarter: string | null;
  /** Combos a los que responde (COMBO_STARTER_* que lo preceden). */
  readonly comboMoves: readonly string[];
}

export interface Move {
  /** Datos de concurso (FASE 20). */
  readonly contest?: MoveContestData;
  readonly id: MoveId;
  readonly name: string;
  readonly type: PokemonType;
  readonly category: MoveCategory;
  /** 0 para movimientos de estado o daño fijo. */
  readonly power: number;
  /** 0 = nunca falla (como en el motor original). */
  readonly accuracy: number;
  readonly pp: number;
  readonly priority: number;
  readonly target: MoveTarget;
  readonly criticalHitStage: number;
  readonly effect: MoveEffect;
  readonly secondaryEffects: readonly MoveEffect[];
  readonly flags: MoveFlags;
  readonly description: string;
  /** Golpes fijos por uso (Doble Patada 2, Triple Patada 3…). */
  readonly strikeCount?: number;
  /** De 2 a 5 golpes (Ataque Furia, Doble Bofetón…). */
  readonly multiHit?: boolean;
  /**
   * Marcas de gMovesInfo que valen TRUE, con su nombre del original: ignoresSubstitute, minimizeDoubleDamage,
   * damagesAirborne, damagesUnderground, damagesUnderwater, thawsUser, alwaysCriticalHit, healingMove, powderMove,
   * ballisticMove, windMove, slicingMove, ignoresKingsRock, skyBattleBanned…
   */
  readonly traits?: readonly string[];
  /** Al usarlo con un cristal Z: efecto extra (Z_EFFECT_* en minúsculas) o potencia propia. */
  readonly z?: { readonly effect?: string; readonly power?: number };
  /**
   * Movimiento Z o Dinamax (nadie lo aprende): el de su tipo (`byType`), los exclusivos de una especie con su cristal y su
   * movimiento, o los de Gigamax de una especie.
   */
  readonly special?: {
    readonly kind: 'z' | 'max';
    readonly byType?: boolean;
    readonly signature?: readonly { readonly species: string; readonly item: string; readonly move: string }[];
    readonly gmax?: readonly { readonly species: string; readonly type: string }[];
  };
}

/** Ranura de movimiento dentro de un Pokémon concreto. */
export interface MoveSlot {
  readonly moveId: MoveId;
  readonly pp: number;
  readonly ppUps: number;
}

export const maxPp = (move: Pick<Move, 'pp'>, ppUps: number): number =>
  move.pp + Math.floor((move.pp * Math.min(3, ppUps)) / 5);
