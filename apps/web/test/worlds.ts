import type { Direction, WorldMapData } from '@pokejs/core';
import { hasKanto, KANTO } from './harness';

/** Cada juego, con una partida recién empezada y otra con el juego terminado. */
export const WORLDS = [
  { game: 'pokeemerald', base: '', saves: ['01-littleroot', '22d-hall-of-fame-pc'], things: 3500 },
  { game: 'pokefirered', base: KANTO, saves: ['kanto/01-pallet', 'kanto/19-champion'], things: 2500 },
].filter(({ base }) => !base || hasKanto);

const SIDES: readonly (readonly [Direction, number, number])[] = [['up', 0, 1], ['down', 0, -1], ['left', 1, 0], ['right', -1, 0]];

/** La casilla libre desde la que se llega a algo, mirándolo. */
export const beside = (map: WorldMapData, at: { x: number; y: number }): { position: { x: number; y: number }; facing: Direction } => {
  const free = ([, dx, dy]: (typeof SIDES)[number]): boolean => {
    const [x, y] = [at.x + dx, at.y + dy];
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
    return map.tiles[y * map.width + x]?.collision !== 1 && !map.events.some((e) => e.at.x === x && e.at.y === y);
  };
  const [facing, dx, dy] = SIDES.find(free) ?? SIDES[0]!;
  return { position: { x: at.x + dx, y: at.y + dy }, facing };
};
