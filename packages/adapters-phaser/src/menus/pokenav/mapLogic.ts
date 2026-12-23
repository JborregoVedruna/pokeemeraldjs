import type { PokenavData } from './shell';

/** Los límites del cursor (MAPCURSOR_*): la rejilla empieza en la casilla (1, 2). */
export const CURSOR = { left: 1, right: 28, top: 2, bottom: 16 } as const;

type Layout = PokenavData['layout'];

/** GetMapSecIdAt */
export const sectionAt = (layout: Layout, x: number, y: number): string | null => {
  const id = layout[y - CURSOR.top]?.[x - CURSOR.left];
  return !id || id === 'MAPSEC_NONE' ? null : id;
};

/** GetPositionOfCursorWithinMapSec: qué casilla de su zona es, contando hacia atrás. */
export const positionInSection = (layout: Layout, x: number, y: number): number => {
  const id = sectionAt(layout, x, y);
  if (!id) return 0;
  let count = 0;
  for (;;) {
    if (x > CURSOR.left) {
      x--;
      if (sectionAt(layout, x, y) === id) count++;
      continue;
    }
    // RegionMap_IsMapSecIdInNextRow: sigue por la fila de arriba si la zona también está en ella.
    if (y-- === 0) return count;
    const row = Array.from({ length: CURSOR.right - CURSOR.left + 1 }, (_, i) => sectionAt(layout, CURSOR.left + i, y));
    if (!row.includes(id)) return count;
    x = CURSOR.right + 1;
  }
};

/** GetMapsecType: una ciudad visitada enseña su plano; las demás zonas, sus monumentos; el Frente, solo si ya se conoce. */
export const sectionKind = (data: Pick<PokenavData, 'cityFlags' | 'hidden'>, id: string | null, has: (flag: string) => boolean): 'none' | 'city' | 'unvisited_city' | 'route' => {
  if (!id) return 'none';
  const city = data.cityFlags[id];
  if (city) return has(city) ? 'city' : 'unvisited_city';
  const flag = data.hidden[id];
  return flag && !has(flag) ? 'none' : 'route';
};
