import { DIRECTION_DELTA, type Direction } from './Direction';

/** Casilla del mapa. */
interface Cell {
  readonly x: number;
  readonly y: number;
}

/**
 * Un Pokémon que juega al escondite entre la hierba (faraway_island.c): se mueve cada vez que se mueve el jugador,
 * huyendo de él, y casi nunca se le ve. Todo lo concreto (mapa, objeto, variables, rocas) lo pone el juego.
 */
export interface HideAndSeekConfig {
  readonly mapId: string;
  /** El objeto que se esconde. */
  readonly localId: number;
  /** Cuenta los pasos del jugador en el mapa. */
  readonly stepVar: string;
  /** Casillas con una roca: intenta no quedar atrapado entre una y el jugador. */
  readonly rocks: readonly (readonly [number, number])[];
  /** Con cualquiera de estas flags ya no juega (capturado, ido…). */
  readonly doneFlags: readonly string[];
  /** Script que se lanza si se siega la hierba mientras juega. */
  readonly grassCutScript?: string;
}

/** Cada cuántos pasos se deja ver, descansa y agita la hierba. */
const VISIBLE_EVERY = 8;
const REST_EVERY = 9;
const RUSTLE_EVERY = 4;
/** Valor del contador que lo deja quieto (ya encontrado): SetMewAboveGrass. */
export const HIDE_AND_SEEK_FOUND = 0xffff;
const MAX_STEPS = 9999;

/** Lo que hace en un paso: si se ve, si agita la hierba y hacia dónde va (null = quieto). */
export interface HideAndSeekMove {
  readonly visible: boolean;
  readonly rustles: boolean;
  readonly direction: Direction | null;
}

/**
 * GetMewMoveDirection: adónde va mientras el jugador da un paso de `from` a `to`. `canStep` dice si una casilla es
 * hierba por la que puede ir (la del jugador nunca lo es).
 */
export const hideAndSeekMove = (input: {
  readonly steps: number;
  readonly mon: Cell;
  readonly from: Cell;
  readonly to: Cell;
  readonly rocks: readonly (readonly [number, number])[];
  readonly canStep: (x: number, y: number) => boolean;
}): HideAndSeekMove => {
  const { steps, mon, from, to, rocks } = input;
  const look = { visible: steps % VISIBLE_EVERY === 0, rustles: steps % RUSTLE_EVERY === 0 };
  if (steps % REST_EVERY === 0) return { ...look, direction: null };
  const can = (d: Direction): boolean => {
    const x = mon.x + DIRECTION_DELTA[d].dx;
    const y = mon.y + DIRECTION_DELTA[d].dy;
    return !(to.x === x && to.y === y) && input.canStep(x, y);
  };
  const go = (direction: Direction | null): HideAndSeekMove => ({ ...look, direction });
  const dx = from.x - mon.x;
  const dy = from.y - mon.y;

  for (const [rx, ry] of rocks) {
    if (from.x === rx) {
      const safe = from.y < ry ? mon.y <= ry : mon.y >= ry;
      if (!safe) {
        if (dx === 1 && can('right')) return go('right');
        if (dx === -1 && can('left')) return go('left');
        if (dx === 0) {
          if (dy > 0 ? can('up') : can('down')) return go(dy > 0 ? 'up' : 'down');
        }
      }
    }
    if (from.y === ry) {
      const safe = from.x < rx ? mon.x <= rx : mon.x >= rx;
      if (!safe) {
        if (dy === 1 && can('down')) return go('down');
        if (dy === -1 && can('up')) return go('up');
        if (dy === 0) {
          if (dx > 0 ? can('left') : can('right')) return go(dx > 0 ? 'left' : 'right');
        }
      }
    }
  }

  // Lo que lo aleja del jugador; si puede en los dos ejes, uno u otro según el contador.
  const away: Readonly<Record<Direction, boolean>> = {
    up: dy > 0 && can('up'), down: dy < 0 && can('down'), right: dx < 0 && can('right'), left: dx > 0 && can('left'),
  };
  for (const [first, others] of [['up', ['right', 'left']], ['down', ['right', 'left']], ['right', ['up', 'down']], ['left', ['up', 'down']]] as const) {
    if (!away[first]) continue;
    const second = others.find((d) => away[d]);
    return go(second && steps % 2 === 1 ? second : first);
  }

  // Sin salida que lo aleje: se aparta de la línea del jugador.
  if (dy === 0) {
    if (to.y > mon.y && can('up')) return go('up');
    if (to.y < mon.y && can('down')) return go('down');
    if (can('up')) return go('up');
    if (can('down')) return go('down');
  }
  if (dx === 0) {
    if (to.x > mon.x && can('left')) return go('left');
    if (to.x < mon.x && can('right')) return go('right');
    if (can('right')) return go('right');
    if (can('left')) return go('left');
  }
  const any = (['up', 'right', 'down', 'left'] as const).filter(can);
  return go(any.length > 1 ? any[steps % any.length] ?? null : any[0] ?? null);
};

/** UpdateFarawayIslandStepCounter: un paso más (a los 9999 vuelve a empezar). */
export const nextHideAndSeekStep = (steps: number): number => (steps + 1 >= MAX_STEPS ? 0 : steps + 1);
