import type { DomainEvent } from '../events/DomainEvent';
import type { BattleEnvironment } from './BattleEnvironment';
import type { BattleState } from './BattleTypes';

/**
 * Un combate grabado (RecordedBattleSave de recorded_battle.c). El original guarda el azar y lo que eligió cada uno y lo vuelve a
 * jugar; aquí se guarda lo que se vio, y así se ve igual aunque después se elijan otras reglas.
 */
export interface BattleRecord {
  /** Cómo empezó. */
  readonly state: BattleState;
  readonly playerGender: 'male' | 'female';
  readonly environment?: BattleEnvironment;
  readonly backdrop?: BattleEnvironment;
  /** Todo lo que se enseñó, en orden. */
  readonly events: readonly DomainEvent[];
}

/** Lo que hace falta para volver a verlo: los que esperan a que el jugador decida algo no se guardan. */
export const isShown = (event: DomainEvent): boolean => event.type !== 'battle.move_learn_prompt' && event.type !== 'battle.revive_choice';
