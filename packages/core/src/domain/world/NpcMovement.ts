import type { RandomSource } from '../services/RandomSource';
import { DIRECTION_DELTA, oppositeDirection, type Direction } from './Direction';

/** Lo que cansa un paso en el sitio (MOVEMENT_ACTION_WALK_IN_PLACE_*): sus fotogramas. */
export type InPlacePace = 'slow' | 'normal' | 'fast' | 'faster';

/** Movimiento autónomo de los NPC (movement_type de map.json). */
export type NpcMovement =
  /** Deambula dentro de su rango (WANDER_*). */
  | { readonly kind: 'wander'; readonly axes: 'both' | 'vertical' | 'horizontal'; readonly slow?: true }
  /**
   * No para de andar: de un lado a otro (WALK_X_AND_Y, dos direcciones) o por un recorrido (WALK_SEQUENCE_*, cuatro),
   * cambiando de dirección al llegar al borde de su rango.
   */
  | { readonly kind: 'patrol'; readonly route: readonly Direction[] }
  /** Mira a su alrededor: una al azar de la lista cada vez (LOOK_AROUND, FACE_X_AND_Y…); `short`, con pausas más cortas. */
  | { readonly kind: 'look'; readonly directions: readonly Direction[]; readonly short?: true }
  /** Gira sobre sí mismo (ROTATE_CLOCKWISE / COUNTERCLOCKWISE). */
  | { readonly kind: 'rotate'; readonly clockwise: boolean }
  /** Anda, trota o corre sin moverse del sitio (WALK_IN_PLACE_*, JOG_IN_PLACE_*, RUN_IN_PLACE_*). */
  | { readonly kind: 'in_place'; readonly pace: InPlacePace }
  /** Imita al jugador (COPY_PLAYER_*), girado lo que diga su orientación inicial; `grass`, solo por la hierba. */
  | { readonly kind: 'copy'; readonly facing: Direction; readonly grass?: true };

export type IdleAction = { readonly kind: 'turn'; readonly facing: Direction } | { readonly kind: 'walk'; readonly direction: Direction };

const FRAME_MS = 1000 / 60;
/** Pasa una lista de fotogramas a milisegundos. */
const frames = (list: readonly number[]): readonly number[] => list.map((f) => Math.round(f * FRAME_MS));
/** Pausas entre acciones (sMovementDelaysMedium: 32, 64, 96 o 128 fotogramas). */
export const IDLE_DELAYS_MS = frames([32, 64, 96, 128]);
/** sMovementDelaysShort: los que miran solo a unos lados. */
const SHORT_DELAYS_MS = frames([32, 48, 64, 80]);
/** SetMovementDelay(sprite, 48): los que dan vueltas. */
const ROTATE_DELAYS_MS = frames([48]);

/** Las pausas posibles de cada movimiento. */
export const idleDelays = (movement: NpcMovement): readonly number[] =>
  movement.kind === 'rotate' ? ROTATE_DELAYS_MS : movement.kind === 'look' && movement.short ? SHORT_DELAYS_MS : IDLE_DELAYS_MS;

const CLOCKWISE: readonly Direction[] = ['up', 'right', 'down', 'left'];

/** gDownUpAndLeftDirections y compañía: con tres lados, uno sale el doble de veces. */
const TWICE: Readonly<Record<string, Direction>> = { DOWN_UP_AND_LEFT: 'down', DOWN_UP_AND_RIGHT: 'down', UP_LEFT_AND_RIGHT: 'up', DOWN_LEFT_AND_RIGHT: 'down' };

/** Las direcciones que nombra un tipo de movimiento (`UP_AND_LEFT` → arriba e izquierda). */
const wordsToDirections = (words: string): Direction[] => words.split('_').filter((w) => w !== 'AND').map((w) => w.toLowerCase() as Direction);

/** El movimiento autónomo de un MOVEMENT_TYPE_*; null si se queda quieto. */
export const npcMovementOf = (type: string): NpcMovement | null => {
  const t = type.replace(/^MOVEMENT_TYPE_/, '');
  if (t === 'LOOK_AROUND') return { kind: 'look', directions: ['down', 'up', 'left', 'right'] };
  if (/^ROTATE_(COUNTER)?CLOCKWISE$/.test(t)) return { kind: 'rotate', clockwise: !t.includes('COUNTER') };
  if (t === 'WANDER_AROUND') return { kind: 'wander', axes: 'both' };
  if (t === 'WANDER_AROUND_SLOWER') return { kind: 'wander', axes: 'both', slow: true };
  if (/^WANDER_(UP_AND_DOWN|DOWN_AND_UP)$/.test(t)) return { kind: 'wander', axes: 'vertical' };
  if (/^WANDER_(LEFT_AND_RIGHT|RIGHT_AND_LEFT)$/.test(t)) return { kind: 'wander', axes: 'horizontal' };
  const walk = /^WALK_(?:SEQUENCE_((?:UP|DOWN|LEFT|RIGHT)(?:_(?:UP|DOWN|LEFT|RIGHT)){3})|((?:UP|DOWN|LEFT|RIGHT)_AND_(?:UP|DOWN|LEFT|RIGHT)))$/.exec(t);
  if (walk) return { kind: 'patrol', route: wordsToDirections(walk[1] ?? walk[2] ?? '') };
  const place = /^(WALK_SLOWLY|WALK|JOG|RUN)_IN_PLACE_/.exec(t)?.[1];
  if (place) return { kind: 'in_place', pace: place === 'WALK_SLOWLY' ? 'slow' : place === 'WALK' ? 'normal' : place === 'JOG' ? 'fast' : 'faster' };
  const copy = /^COPY_PLAYER(?:_(OPPOSITE|COUNTERCLOCKWISE|CLOCKWISE))?(_IN_GRASS)?$/.exec(t);
  if (copy) return { kind: 'copy', facing: copy[1] === 'OPPOSITE' ? 'down' : copy[1] === 'COUNTERCLOCKWISE' ? 'left' : copy[1] === 'CLOCKWISE' ? 'right' : 'up', ...(copy[2] ? { grass: true as const } : {}) };
  const face = /^FACE_((?:UP|DOWN|LEFT|RIGHT)(?:_(?:AND_)?(?:UP|DOWN|LEFT|RIGHT))+)$/.exec(t)?.[1];
  if (face) {
    const directions = wordsToDirections(face);
    const twice = TWICE[face];
    const straight = /^(DOWN_AND_UP|UP_AND_DOWN|LEFT_AND_RIGHT|RIGHT_AND_LEFT)$/.test(face);
    return { kind: 'look', directions: twice ? [...directions, twice] : directions, ...(straight ? {} : { short: true as const }) };
  }
  return null;
};

/** Hacia dónde mira al aparecer (gInitialMovementTypeFacingDirections): al primer lado que diga su nombre. */
export const initialFacingOf = (type: string): Direction => {
  const movement = npcMovementOf(type);
  if (movement?.kind === 'copy') return movement.facing;
  return (/(?:^|_)(UP|DOWN|LEFT|RIGHT)(?=_|$)/.exec(type)?.[1]?.toLowerCase() as Direction | undefined) ?? 'down';
};

export interface IdleState {
  readonly x: number;
  readonly y: number;
  readonly facing: Direction;
  /** Posición original (el rango se cuenta desde aquí). */
  readonly home: { readonly x: number; readonly y: number };
}

type Range = { readonly x: number; readonly y: number };

/** COLLISION_OUTSIDE_RANGE: ¿se saldría de su rango al dar ese paso? */
const leavesRange = (state: IdleState, range: Range, direction: Direction): boolean => {
  const { dx, dy } = DIRECTION_DELTA[direction];
  return Math.abs(state.x + dx - state.home.x) > range.x || Math.abs(state.y + dy - state.home.y) > range.y;
};

/**
 * Siguiente acción de un NPC parado: girarse o dar un paso. `isFree` dice si
 * una casilla se puede pisar (colisión, otros objetos, el jugador…).
 */
export const decideIdleAction = (movement: NpcMovement, state: IdleState, range: Range, random: RandomSource, isFree: (x: number, y: number) => boolean): IdleAction | null => {
  switch (movement.kind) {
    case 'look': {
      const facing = movement.directions[random.nextInt(movement.directions.length)] ?? state.facing;
      return facing === state.facing ? null : { kind: 'turn', facing };
    }
    case 'rotate': {
      const i = CLOCKWISE.indexOf(state.facing);
      const facing = CLOCKWISE[(i + (movement.clockwise ? 1 : 3)) % 4] ?? 'down';
      return { kind: 'turn', facing };
    }
    case 'wander': {
      const axes: readonly Direction[] =
        movement.axes === 'vertical' ? ['down', 'up'] : movement.axes === 'horizontal' ? ['left', 'right'] : ['down', 'up', 'left', 'right'];
      const direction = axes[random.nextInt(axes.length)] ?? 'down';
      const { dx, dy } = DIRECTION_DELTA[direction];
      if (!leavesRange(state, range, direction) && isFree(state.x + dx, state.y + dy)) return { kind: 'walk', direction };
      return direction === state.facing ? null : { kind: 'turn', facing: direction };
    }
    default:
      return null;
  }
};

export interface PatrolStep {
  readonly direction: Direction;
  /** Si no, algo le corta el paso y anda en el sitio. */
  readonly moves: boolean;
  /** Por qué tramo del recorrido va (directionSequenceIndex). */
  readonly leg: number;
}

/** ¿Son direcciones contrarias? */
const opposed = (a: Direction | undefined, b: Direction | undefined): boolean => a !== undefined && b !== undefined && oppositeDirection(a) === b;
/** ¿Es arriba o abajo? */
const isVertical = (d: Direction | undefined): boolean => d === 'up' || d === 'down';

/**
 * El paso que da quien no para (MovementType_WalkBackAndForth y MoveNextDirectionInSequence): sigue por su tramo y, al llegar
 * al borde de su rango (o de vuelta a su sitio), pasa al siguiente.
 */
export const patrolStep = (route: readonly Direction[], leg: number, state: IdleState, range: Range, isFree: (x: number, y: number) => boolean): PatrolStep => {
  const atHomeX = state.x === state.home.x;
  const atHomeY = state.y === state.home.y;
  const last = route.length - 1;
  let at = leg;
  // En los recorridos de cuatro tramos, el que vuelve hacia su sitio acaba al llegar a su altura.
  if (route.length === 4) {
    const back = opposed(route[0], route[1]) ? 1 : 2;
    if (at === back && (isVertical(route[back]) ? atHomeY : atHomeX)) at++;
  }
  if (at === last && atHomeX && atHomeY) at = 0;
  let direction = route[at] ?? state.facing;
  if (leavesRange(state, range, direction)) {
    at = (at + 1) % route.length;
    direction = route[at] ?? direction;
  }
  const { dx, dy } = DIRECTION_DELTA[direction];
  return { direction, leg: at, moves: !leavesRange(state, range, direction) && isFree(state.x + dx, state.y + dy) };
};

/**
 * GetCopyDirection: hacia dónde va quien imita al jugador. `from` es hacia dónde miraba el jugador cuando apareció: eso cuenta
 * como «de frente», y su propia orientación inicial dice cuánto está girado respecto a él.
 */
export const copyDirection = (facing: Direction, from: Direction, move: Direction): Direction =>
  CLOCKWISE[(CLOCKWISE.indexOf(move) - CLOCKWISE.indexOf(from) + CLOCKWISE.indexOf(facing) + 4) % 4] ?? move;

/**
 * TryGetTrainerEncounterDirection: un entrenador que mira a su alrededor se vuelve enseguida hacia el jugador si este corre
 * cerca de él, pero solo hacia los lados a los que mira. `dx`/`dy`, del entrenador al jugador.
 */
export const directionTowardsRunner = (movement: NpcMovement, dx: number, dy: number): Direction | null => {
  const allowed: readonly Direction[] | null = movement.kind === 'look' ? movement.directions : movement.kind === 'rotate' ? CLOCKWISE : null;
  if (!allowed) return null;
  const horizontal: Direction = dx < 0 ? 'left' : 'right';
  const vertical: Direction = dy < 0 ? 'up' : 'down';
  const [first, second] = Math.abs(dx) > Math.abs(dy) ? [horizontal, vertical] : [vertical, horizontal];
  if (allowed.includes(first)) return first;
  if (allowed.includes(second)) return second;
  return allowed.find(isVertical) ?? allowed[0] ?? null;
};
