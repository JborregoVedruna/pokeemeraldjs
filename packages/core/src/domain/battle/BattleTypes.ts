import type { Brand } from '../../shared/Brand';
import type { ItemId } from '../items/Item';
import type { PokemonData, PokemonUid } from '../pokemon/PokemonInstance';
import type { StatStages } from '../pokemon/Stats';
import type { VolatileStatus } from '../pokemon/StatusCondition';
import type { Trainer } from '../trainer/Trainer';
import type { WeatherState } from './Weather';

export type BattleId = Brand<string, 'BattleId'>;
export const BattleId = (value: string): BattleId => value as BattleId;

export type BattleKind = 'wild' | 'trainer';
export type BattleFormat = 'single' | 'double';
export type SideId = 'player' | 'opponent';

/** Posición en el campo: lado + índice (0 en individuales, 0-1 en dobles). */
export interface BattlerRef {
  readonly side: SideId;
  readonly slot: number;
}

/** Estado de un combatiente activo (lo que se pierde al retirarlo). */
export interface ActiveBattler {
  readonly pokemonUid: PokemonUid;
  readonly stages: StatStages;
  readonly volatiles: readonly VolatileStatus[];
  readonly turnsOnField: number;
  readonly lastMoveId: string | null;
}

export interface SideConditions {
  readonly reflectTurns: number;
  readonly lightScreenTurns: number;
  readonly safeguardTurns: number;
  readonly mistTurns: number;
  readonly tailwindTurns: number;
  readonly spikesLayers: number;
  readonly toxicSpikesLayers: number;
  readonly stealthRock: boolean;
}

export interface BattleSide {
  readonly id: SideId;
  readonly party: readonly PokemonData[];
  readonly active: readonly (ActiveBattler | null)[];
  readonly conditions: SideConditions;
  readonly trainer: Trainer | null;
}

/** Acción elegida para un combatiente en la fase de selección. */
export type BattleAction =
  | { readonly kind: 'fight'; readonly actor: BattlerRef; readonly moveSlot: number; readonly target: BattlerRef }
  | { readonly kind: 'switch'; readonly actor: BattlerRef; readonly partyIndex: number }
  | { readonly kind: 'item'; readonly actor: BattlerRef; readonly itemId: ItemId; readonly targetPartyIndex: number | null }
  | { readonly kind: 'run'; readonly actor: BattlerRef };

/** Fases de la máquina de estados del combate. */
export type BattlePhase =
  | 'intro'
  | 'awaiting_actions'
  | 'resolving_turn'
  | 'awaiting_replacement'
  | 'awaiting_move_learn'
  | 'finished';

export type BattleOutcome =
  | { readonly kind: 'win' }
  | { readonly kind: 'lose' }
  | { readonly kind: 'draw' }
  | { readonly kind: 'fled' }
  | { readonly kind: 'opponent_fled' }
  | { readonly kind: 'caught'; readonly pokemonUid: PokemonUid };

export interface BattleState {
  readonly id: BattleId;
  readonly kind: BattleKind;
  readonly format: BattleFormat;
  readonly phase: BattlePhase;
  readonly turn: number;
  readonly sides: Readonly<Record<SideId, BattleSide>>;
  readonly weather: WeatherState;
  readonly escapeAttempts: number;
  /** false en combates de guion (el primer combate del profesor): no se puede huir. */
  readonly canEscape: boolean;
  /** Combatientes que han participado contra cada rival (para repartir experiencia). */
  readonly participants: Readonly<Record<string, readonly PokemonUid[]>>;
  readonly outcome: BattleOutcome | null;
}
