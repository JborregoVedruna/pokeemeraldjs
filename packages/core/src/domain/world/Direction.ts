export const DIRECTIONS = ['up', 'down', 'left', 'right'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const DIRECTION_DELTA: Readonly<Record<Direction, { readonly dx: number; readonly dy: number }>> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

/** La dirección contraria. */
export const oppositeDirection = (d: Direction): Direction =>
  d === 'up' ? 'down' : d === 'down' ? 'up' : d === 'left' ? 'right' : 'left';
