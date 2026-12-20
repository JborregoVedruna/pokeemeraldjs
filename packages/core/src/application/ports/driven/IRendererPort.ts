import type { BattleEnvironment } from '../../../domain/battle/BattleEnvironment';
import type { BattleState } from '../../../domain/battle/BattleTypes';
import type { DomainEvent } from '../../../domain/events/DomainEvent';
import type { PlayerState } from '../../../domain/player/PlayerState';
import type { WorldMap } from '../../../domain/world/WorldMap';
import type { InventoryData } from '../../../domain/items/Inventory';

/** Datos del jugador que la escena de combate necesita para sus menús. */
export interface BattleViewContext {
  readonly inventory: InventoryData;
  /** Fondo del combate (BATTLE_ENVIRONMENT_*); solo al empezar. */
  readonly environment?: BattleEnvironment;
}

export type RenderMode = 'boot' | 'overworld' | 'battle' | 'menu';

/**
 * Driven port de presentación. Las operaciones devuelven promesas que se
 * resuelven cuando termina la animación, para que los casos de uso puedan
 * esperar (p. ej. no aceptar otro paso hasta completar la interpolación).
 */
import type { IScriptPresenterPort } from './IScriptPresenterPort';

export interface IRendererPort extends IScriptPresenterPort {
  setMode(mode: RenderMode): Promise<void>;
  showMap(map: WorldMap, player: PlayerState): Promise<void>;
  showBattle(state: BattleState, context: BattleViewContext): Promise<void>;
  /** Estado autoritativo tras cada transición (menús: PP, equipo, objetos). */
  updateBattle(state: BattleState, context: BattleViewContext): Promise<void>;
  /** Reproduce un evento de dominio (movimiento, daño, mensaje...). */
  play(event: DomainEvent): Promise<void>;
  playSequence(events: readonly DomainEvent[]): Promise<void>;
  /** Texto en el cuadro del combate (aprender un movimiento a mitad de combate). */
  battleMessage(pages: readonly string[]): Promise<void>;
  /** Pregunta sí/no del combate (la última página lleva el cuadro SÍ/NO). */
  battleAsk(pages: readonly string[]): Promise<boolean>;
  /** Plegaria Vital: el equipo para elegir un debilitado (PARTY_ACTION_CHOOSE_FAINTED_MON); su índice. */
  battleChooseFainted(): Promise<number>;
  /** Fundido a negro (o a blanco, con `white`) y de vuelta. */
  fadeOut(durationMs: number, white?: boolean): Promise<void>;
  fadeIn(durationMs: number, white?: boolean): Promise<void>;
}
