/**
 * Cálculos puros del menú de OPCIONES (sin Phaser): la paginación con L/R (extra propio de pokejs)
 * y dónde va cada valor de una fila. Se prueban en `test/optionsExtras.test.ts`.
 */

/** Filas que caben en la ventana de 14 casillas (112 px / 16 px = 7), la última para SALIR. */
export const MAX_ROWS_PER_PAGE = 7;
export const MAX_OPTIONS_PER_PAGE = MAX_ROWS_PER_PAGE - 1;

/** Divide las opciones en páginas de `perPage` y pone `exit` (SALIR) al final de cada una. */
export const paginate = <T>(rows: readonly T[], exit: T, perPage: number = MAX_OPTIONS_PER_PAGE): readonly (readonly T[])[] => {
  if (rows.length <= perPage) return [[...rows, exit]];
  const pages: T[][] = [];
  for (let i = 0; i < rows.length; i += perPage) pages.push([...rows.slice(i, i + perPage), exit]);
  return pages;
};

/** Página a la que se va con R (siguiente) o L (anterior); da la vuelta en los extremos. */
export const turnPage = (page: number, total: number, button: 'l' | 'r'): number =>
  total <= 1 ? 0 : (page + (button === 'r' ? 1 : total - 1)) % total;

export interface ChoicePosition {
  /** X relativa a la ventana (izquierda del texto, o su borde derecho si `right`). */
  readonly x: number;
  readonly right: boolean;
}

/** Zona de los valores del original: el primero empieza en 104 y el último acaba en 198. */
const LEFT_X = 104;
const RIGHT_X = 198;
/** Separación mínima entre valores y el punto más a la izquierda al que se pueden correr (tras el nombre). */
const MIN_GAP = 2;
const MIN_X = 76;

/**
 * Posición de cada valor de una fila a partir de sus anchos: el primero en 104, el último alineado a 198 y
 * los del medio repartidos con el mismo hueco. Con 2 y 3 valores sale lo mismo que en option_menu.c; con
 * más (AVANCE RÁP. tiene 5) se reparten igual y, si no caben, se corren a la izquierda.
 */
export const choicePositions = (widths: readonly number[]): readonly ChoicePosition[] => {
  const n = widths.length;
  if (n <= 1) return [{ x: LEFT_X, right: false }];
  const total = widths.reduce((sum, w) => sum + w, 0);
  const rawGap = (RIGHT_X - LEFT_X - total) / (n - 1);
  const startX = rawGap >= MIN_GAP ? LEFT_X : Math.max(MIN_X, RIGHT_X - total - (n - 1) * MIN_GAP);
  const gap = rawGap >= MIN_GAP ? rawGap : Math.max(MIN_GAP, (RIGHT_X - startX - total) / (n - 1));
  const out: ChoicePosition[] = [];
  let x = startX;
  for (let k = 0; k < n; k++) {
    out.push(k === n - 1 ? { x: RIGHT_X, right: true } : { x: Math.round(x), right: false });
    x += (widths[k] ?? 0) + gap;
  }
  return out;
};

/** Los botones de la última línea de cada página: a la izquierda los de cambiar de página y a la derecha el de salir. */
export const NAV_BUTTONS = ['previous', 'next', 'continue'] as const;
/** Los de KEYBOARD: además, RESET justo a la izquierda de CONFIRM. */
export const KEYBOARD_BUTTONS = ['previous', 'next', 'reset', 'confirm'] as const;
export type NavButton = (typeof NAV_BUTTONS)[number] | (typeof KEYBOARD_BUTTONS)[number];

/** Dónde va cada botón: el primero en 8, el último alineado a 198 y los del medio repartidos con el mismo hueco. */
export const navLayout = (widths: readonly number[]): readonly ChoicePosition[] => {
  const left = 8;
  const total = widths.reduce((sum, w) => sum + w, 0);
  const gap = widths.length > 1 ? (RIGHT_X - left - total) / (widths.length - 1) : 0;
  let x = left;
  return widths.map((w, k) => {
    const pos = k === widths.length - 1 ? { x: RIGHT_X, right: true } : { x: Math.round(x), right: false };
    x += w + gap;
    return pos;
  });
};
