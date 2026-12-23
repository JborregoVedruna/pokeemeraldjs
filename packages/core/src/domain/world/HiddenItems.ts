import type { PlayerState } from '../player/PlayerState';
import type { Direction } from './Direction';
import type { MapHiddenItemEvent, WorldMap } from './WorldMap';

/** Un objeto escondido que aún no se ha recogido. */
export const isHiddenItemLeft = (item: MapHiddenItemEvent, player: PlayerState): boolean => !item.flag || !player.hasFlag(item.flag);

/** Lo que alcanza el Zahorí: 7 casillas a los lados y 5 arriba y abajo (ItemfinderCheckForHiddenItems). */
const RANGE = { x: 7, y: 5 } as const;

export interface HiddenItemDistance {
  readonly dx: number;
  readonly dy: number;
}

/**
 * El objeto escondido más cercano al jugador, en su mapa o en los de al lado (SetDistanceOfClosestHiddenItem: a igual
 * distancia, el más cercano en vertical y, si no, el de más al sur).
 */
export const closestHiddenItem = (
  player: PlayerState,
  map: WorldMap,
  neighbours: readonly { readonly map: WorldMap; readonly direction: Direction; readonly offset: number }[] = [],
): HiddenItemDistance | null => {
  const { x: px, y: py } = player.position;
  let best: HiddenItemDistance | null = null;
  const consider = (dx: number, dy: number): void => {
    if (Math.abs(dx) > RANGE.x || Math.abs(dy) > RANGE.y) return;
    if (best) {
      const old = Math.abs(best.dx) + Math.abs(best.dy);
      const now = Math.abs(dx) + Math.abs(dy);
      const tie = old === now && (Math.abs(best.dy) > Math.abs(dy) || (Math.abs(best.dy) === Math.abs(dy) && best.dy < dy));
      if (old <= now && !tie) return;
    }
    best = { dx, dy };
  };
  const hidden = (m: WorldMap): MapHiddenItemEvent[] => m.data.events.filter((e): e is MapHiddenItemEvent => e.kind === 'hidden_item' && isHiddenItemLeft(e, player));
  for (const e of hidden(map)) consider(e.at.x - px, e.at.y - py);
  for (const n of neighbours) {
    const origin = n.direction === 'up' ? { x: n.offset, y: -n.map.data.height }
      : n.direction === 'down' ? { x: n.offset, y: map.data.height }
        : n.direction === 'left' ? { x: -n.map.data.width, y: n.offset }
          : { x: map.data.width, y: n.offset };
    for (const e of hidden(n.map)) consider(origin.x + e.at.x - px, origin.y + e.at.y - py);
  }
  return best;
};

/** Hacia dónde mira el jugador para señalarlo (GetDirectionToHiddenItem); null si está encima. */
export const directionToHiddenItem = ({ dx, dy }: HiddenItemDistance): Direction | null => {
  if (dx === 0 && dy === 0) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'up' : 'down';
};
