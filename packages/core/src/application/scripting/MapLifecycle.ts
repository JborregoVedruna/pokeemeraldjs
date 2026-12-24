import type { PlayerState } from '../../domain/player/PlayerState';
import type { TilePositionData } from '../../domain/world/TilePosition';
import type { FollowedStep } from '../follower/FollowerService';
import type { WorldMap } from '../../domain/world/WorldMap';

/**
 * Ciclo de vida de un mapa visto desde los casos de uso: antes de dibujarlo
 * (scripts ON_TRANSITION, objetos) y después (ON_WARP_INTO / ON_FRAME).
 * Lo implementa el ScriptRunner; sin scripts, NO_MAP_SCRIPTS no hace nada.
 */
export interface MapLifecycle {
  prepareMap(map: WorldMap): Promise<WorldMap>;
  afterEnter(): Promise<void>;
  /** Vuelve a poner la música del mapa (p. ej. al dejar de hacer Surf). */
  playMapMusic(fadeMs?: number): void;
  /** Lo que se mueve a la vez que el jugador da un paso (el Pokémon que se esconde en la hierba). */
  duringStep?(from: TilePositionData, to: TilePositionData, step?: FollowedStep): Promise<void>;
  /** El jugador acaba de salir por la puerta de esa casilla. */
  cameThroughDoor?(at: TilePositionData): void;
  /** Apaga la música del mapa que se deja si la del siguiente es otra. */
  leaveMusic?(next: WorldMap, player: PlayerState): void;
}

export const NO_MAP_SCRIPTS: MapLifecycle = {
  prepareMap: async (map) => map,
  afterEnter: async () => {},
  playMapMusic: () => {},
};
