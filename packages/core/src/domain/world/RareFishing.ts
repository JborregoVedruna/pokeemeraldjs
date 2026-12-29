import type { GameConfig } from '../config/GameConfig';
import { isSurfable } from './TileBehavior';
import { TilePosition, type TilePositionData } from './TilePosition';
import type { WorldMap } from './WorldMap';

/**
 * CheckFeebasAtCoords: ¿es esa casilla uno de los sitios raros? Las casillas de agua del mapa se numeran de izquierda a
 * derecha y de arriba abajo, y `seed` (el número de la frase de moda) sortea cuáles son.
 */
export const rareFishingSpot = (map: WorldMap, at: TilePositionData, rare: NonNullable<GameConfig['rareFishing']>, seed: number): boolean => {
  let spot = 0;
  let found = 0;
  for (let y = 0; y < map.data.height && !found; y++) {
    for (let x = 0; x < map.data.width && !found; x++) {
      const behavior = map.tileAt(TilePosition.of(x, y)).behavior;
      if (!isSurfable(behavior) || behavior === 'waterfall' || behavior === 'whirlpool') continue;
      spot += 1;
      if (x === at.x && y === at.y) found = spot;
    }
  }
  if (!found) return false;
  // FeebasRandom (ISO_RANDOMIZE2).
  let value = seed >>> 0;
  const next = (): number => (value = (Math.imul(1103515245, value) + 12345) >>> 0) >>> 16;
  const spots: number[] = [];
  while (spots.length < rare.spots) {
    const n = next() % rare.total || rare.total;
    if (n > rare.unreachable) spots.push(n);
  }
  return spots.includes(found);
};
