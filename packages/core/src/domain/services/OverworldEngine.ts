import { type BehaviorScripts } from '../world/TileBehavior';
import type { EncounterContext } from '../world/LeadPokemon';
import type { DomainEvent } from '../events/DomainEvent';
import type { PlayerState } from '../player/PlayerState';
import type { Direction } from '../world/Direction';
import type { TilePosition } from '../world/TilePosition';
import type { EncounterMethod, EncounterSlot, MapId, MapObjectEvent, WorldMap } from '../world/WorldMap';
import type { RandomSource } from './RandomSource';

export interface StepInput {
  readonly player: PlayerState;
  readonly map: WorldMap;
  readonly direction: Direction;
  readonly running: boolean;
  /** Posiciones ocupadas por NPCs u objetos en el mapa actual. */
  readonly occupied: readonly TilePosition[];
  /** Objetos que se pueden empujar (Fuerza activa); si no hay, se comportan como cualquier obstáculo. */
  readonly pushable?: readonly { readonly localId: number; readonly at: TilePosition }[];
  /** Bici Carrera: pasos seguidos en la misma dirección antes de este (0-2; 2 = a toda velocidad). */
  readonly bikeSpeed?: number;
  /** Bici Acrobática: se mantiene B (saltitos), para los raíles. */
  readonly hop?: boolean;
  /** Despacio (PlayerWalkSlow): el paso dura el doble. */
  readonly creep?: boolean;
  /** En los escalones de roca se va más despacio (ObjectMovingOnRockStairs). */
  readonly slowStairs?: boolean;
  /** Se navega por debajo de los puentes. */
  readonly surfUnderBridges?: boolean;
  /** Solo hay una bici, a velocidad fija (PlayerRideWaterCurrent: 6 fotogramas por paso) y sin saltitos. */
  readonly singleBike?: boolean;
  /** Movimiento forzado (rodar cuesta abajo): se avanza sin girarse. */
  readonly slide?: boolean;
  /** Movimiento forzado por la casilla (corriente, hielo…): su duración en fotogramas y si se anima el paso. */
  readonly forced?: { readonly frames: number; readonly still: boolean; readonly spin?: true };
  /** Lo que miran los encuentros salvajes (la flauta, el objeto del primero…). */
  readonly encounters?: EncounterContext;
}

export interface WildEncounter {
  readonly method: EncounterMethod;
  readonly slot: EncounterSlot;
  readonly level: number;
}

export type StepOutcome =
  | { readonly kind: 'turned' }
  | { readonly kind: 'blocked' }
  | { readonly kind: 'moved' }
  | { readonly kind: 'jumped_ledge' }
  | { readonly kind: 'pushed'; readonly localId: number; readonly to: TilePosition }
  | { readonly kind: 'warp'; readonly destinationMap: MapId; readonly destinationWarpId: number }
  | { readonly kind: 'connection'; readonly destinationMap: MapId; readonly direction: Direction; readonly offset: number };

/** Un entrenador que ve al jugador: debe acercarse `distance - 1` casillas en `direction`. */
export interface TrainerSighting {
  readonly trainer: MapObjectEvent & { readonly trainerId: string };
  readonly distance: number;
  readonly direction: Direction;
}

export interface StepResult {
  readonly player: PlayerState;
  readonly outcome: StepOutcome;
  readonly encounter: WildEncounter | null;
  readonly events: readonly DomainEvent[];
  /** Velocidad de la Bici Carrera tras el paso (0 si se ha parado o chocado). */
  readonly bikeSpeed?: number;
}

/**
 * Lógica de cuadrícula (implementación en FASE 3): giro en el sitio,
 * colisiones, saltos de bordillo, warps, conexiones entre mapas,
 * disparadores por coordenada y encuentros aleatorios.
 */
export interface OverworldEngine {
  step(input: StepInput, random: RandomSource): StepResult;
  /** Evento delante del jugador al pulsar A (NPC, cartel, objeto...). */
  /** `scripts`: el script de cada casilla con la que se interactúa, si el juego tiene los suyos. */
  interact(player: PlayerState, map: WorldMap, scripts?: BehaviorScripts): DomainEvent | null;
  /** Script de disparador por coordenada que se activa en la posición actual (o null). */
  coordScriptAt(player: PlayerState, map: WorldMap): string | null;
  /** Coloca al jugador en el warp de destino tras un cambio de mapa. */
  arriveAtWarp(player: PlayerState, map: WorldMap, warpId: number): PlayerState;
  /** Coloca al jugador en el borde del mapa conectado al cruzar una conexión. */
  arriveViaConnection(player: PlayerState, destination: WorldMap, direction: Direction, offset: number): PlayerState;
  /**
   * Entrenador (no derrotado) que tiene al jugador en su línea de visión, sin
   * obstáculos en medio (CheckForTrainersWantingBattle de trainer_see.c).
   */
  /**
   * Intenta un encuentro salvaje de un método concreto en el mapa (Golpe Roca, pesca…),
   * con la tasa del mapa y el repelente (wild_encounter.c).
   */
  rollEncounter(player: PlayerState, map: WorldMap, method: EncounterMethod, random: RandomSource, options?: { readonly guaranteed?: boolean; readonly context?: EncounterContext }): WildEncounter | null;
  findSpottingTrainer(player: PlayerState, map: WorldMap, isDefeated: (trainerId: string) => boolean): TrainerSighting | null;
  /** Todos los entrenadores que ven al jugador, por su local id (CheckForTrainersWantingBattle). */
  findSpottingTrainers(player: PlayerState, map: WorldMap, isDefeated: (trainerId: string) => boolean): TrainerSighting[];
}
