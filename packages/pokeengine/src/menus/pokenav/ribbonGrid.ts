import type { PokenavData } from './shell';

export type RibbonIcon = PokenavData['ribbons']['icons'][number];

const PER_ROW = 9;
/** Las de regalo van en su propia fila, tras las tres de las demás. */
const GIFT_START = 27;

/** Las cintas de un Pokémon en su sitio: las normales en filas de nueve y las de regalo, debajo. */
export interface RibbonGrid {
  readonly normal: readonly RibbonIcon[];
  readonly gifts: readonly RibbonIcon[];
}

/** GetMonRibbons: en el orden del juego, no en el que se consiguieron. */
export const ribbonGrid = (icons: readonly RibbonIcon[], owned: readonly string[]): RibbonGrid => {
  const mine = icons.filter((r) => owned.includes(r.id));
  return { normal: mine.filter((r) => !r.gift), gifts: mine.filter((r) => r.gift) };
};

/** El primer sitio con cinta. */
export const firstRibbon = (grid: RibbonGrid): number => (grid.normal.length > 0 ? 0 : GIFT_START);
/** La cinta de ese sitio, si la hay. */
export const ribbonAt = (grid: RibbonGrid, position: number): RibbonIcon | undefined => (position < GIFT_START ? grid.normal[position] : grid.gifts[position - GIFT_START]);
/** La columna y la fila de ese sitio. */
export const ribbonCell = (position: number): { readonly column: number; readonly row: number } => ({ column: position % PER_ROW, row: Math.floor(position / PER_ROW) });
/** Los sitios que tienen cinta. */
export const ribbonPositions = (grid: RibbonGrid): number[] => [...grid.normal.keys(), ...[...grid.gifts.keys()].map((i) => i + GIFT_START)];

/** TrySelectRibbonUp, …Down, …Left y …Right: la posición a la que se va; la misma si no se puede. */
export const moveRibbon = ({ normal, gifts }: RibbonGrid, position: number, direction: 'up' | 'down' | 'left' | 'right'): number => {
  const lastRow = Math.floor(Math.max(0, normal.length - 1) / PER_ROW) * PER_ROW;
  const column = position % PER_ROW;
  const inGifts = position >= GIFT_START;
  const lastNormal = normal.length - 1;
  switch (direction) {
    case 'up':
      if (inGifts) return normal.length > 0 ? Math.min(lastNormal, lastRow + column) : position;
      return position < PER_ROW ? position : position - PER_ROW;
    case 'down':
      if (inGifts) return position;
      if (position < lastRow) return Math.min(lastNormal, position + PER_ROW);
      return gifts.length > 0 ? GIFT_START + Math.min(gifts.length - 1, position - lastRow) : position;
    case 'left':
      return column > 0 ? position - 1 : position;
    case 'right':
      if (column >= PER_ROW - 1) return position;
      return (inGifts ? column < gifts.length - 1 : position < lastNormal) ? position + 1 : position;
  }
};
