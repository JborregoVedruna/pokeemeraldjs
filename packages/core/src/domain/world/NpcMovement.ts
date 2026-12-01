import type { RandomSource } from '../services/RandomSource';
import { DIRECTION_DELTA, type Direction } from './Direction';

/**
 * Movimiento autónomo de los NPC (movement_type de map.json), agrupado en los
 * comportamientos que de verdad cambian algo en pantalla.
 */
export type NpcMovement =
  /** Deambula dentro de su rango (WANDER_*, WALK_*_AND_*, WALK_SEQUENCE_*). */
  | { readonly kind: 'wander'; readonly axes: 'both' | 'vertical' | 'horizontal' }
  /** Mira a su alrededor entre las direcciones indicadas (LOOK_AROUND, FACE_X_AND_Y…). */
  | { readonly kind: 'look'; readonly directions: readonly Direction[] }
  /** Gira sobre sí mismo (ROTATE_CLOCKWISE / COUNTERCLOCKWISE). */
  | { readonly kind: 'rotate'; readonly clockwise: boolean };

export type IdleAction = { readonly kind: 'turn'; readonly facing: Direction } | { readonly kind: 'walk'; readonly direction: Direction };

/** Pausas entre acciones (sMovementDelaysMedium: 32, 64, 96 o 128 fotogramas). */
export const IDLE_DELAYS_MS = [533, 1067, 1600, 2133] as const;

const CLOCKWISE: readonly Direction[] = ['up', 'right', 'down', 'left'];

export interface IdleState {
  readonly x: number;
  readonly y: number;
  readonly facing: Direction;
  /** Posición original (el rango se cuenta desde aquí). */
  readonly home: { readonly x: number; readonly y: number };
}

/**
 * Siguiente acción de un NPC parado: girarse o dar un paso. `isFree` dice si
 * una casilla se puede pisar (colisión, otros objetos, el jugador…).
 */
export const decideIdleAction = (
  movement: NpcMovement,
  state: IdleState,
  range: { readonly x: number; readonly y: number },
  random: RandomSource,
  isFree: (x: number, y: number) => boolean,
): IdleAction | null => {
  switch (movement.kind) {
    case 'look': {
      const options = movement.directions.filter((d) => d !== state.facing);
      const facing = options[random.nextInt(Math.max(1, options.length))];
      return facing ? { kind: 'turn', facing } : null;
    }
    case 'rotate': {
      const i = CLOCKWISE.indexOf(state.facing);
      const facing = CLOCKWISE[(i + (movement.clockwise ? 1 : 3)) % 4] ?? 'down';
      return { kind: 'turn', facing };
    }
    case 'wander': {
      const axes: readonly Direction[] =
        movement.axes === 'vertical' ? ['up', 'down'] : movement.axes === 'horizontal' ? ['left', 'right'] : ['up', 'down', 'left', 'right'];
      const direction = axes[random.nextInt(axes.length)] ?? 'down';
      const { dx, dy } = DIRECTION_DELTA[direction];
      const x = state.x + dx;
      const y = state.y + dy;
      const inRange = Math.abs(x - state.home.x) <= range.x && Math.abs(y - state.home.y) <= range.y;
      if (inRange && isFree(x, y)) return { kind: 'walk', direction };
      return direction === state.facing ? null : { kind: 'turn', facing: direction };
    }
  }
};
