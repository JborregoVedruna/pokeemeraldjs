import { text as tr } from '@pokejs/core';
import { measureText, type GbaFontId } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS, type TextColors } from '../gba/GbaText';
import { GbaWindow, type WindowRect } from '../gba/GbaWindow';
import { MENU_DEPTH, destroyAll, type MenuContext } from './ui';

export interface GbaMenuOptions {
  /** Ventana en casillas (como su WindowTemplate); sin `height`, una fila de 2 casillas por opción. */
  readonly left: number;
  readonly top: number;
  readonly width?: number;
  readonly height?: number;
  readonly initial?: number;
  /** B devuelve -1 (MENU_B_PRESSED). */
  readonly cancellable?: boolean;
  /** El cursor da la vuelta (Menu_ProcessInput); sin ella, Menu_ProcessInputNoWrap. */
  readonly wrap?: boolean;
  readonly depth?: number;
  readonly font?: GbaFontId;
  /** Separación entre filas en píxeles (16 en los menús normales). */
  readonly rowHeight?: number;
  /** Margen izquierdo del texto (el ancho del cursor ▶, 8 px en PrintMenuTable). */
  readonly textLeft?: number;
  /** Margen superior de la primera fila (1 en PrintMenuTable, 9 en el menú START). */
  readonly textTop?: number;
  readonly colors?: TextColors;
  /** Al mover el cursor. */
  readonly onMove?: (index: number) => void;
  /** START también cierra (el menú START). */
  readonly startCloses?: boolean;
}

/**
 * Menú estándar del original (PrintMenuTable + InitMenuInUpperLeftCornerNormal + Menu_ProcessInput): una ventana
 * con marco, una opción por fila con la fuente normal y el cursor ▶ a la izquierda. Devuelve el índice o -1.
 */
export const runGbaMenu = async (ctx: MenuContext, items: readonly string[], options: GbaMenuOptions): Promise<number> => {
  const { scene } = ctx;
  const font = options.font ?? 'normal';
  const rowHeight = options.rowHeight ?? 16;
  const textLeft = options.textLeft ?? 8;
  const textTop = options.textTop ?? 1;
  const width = options.width ?? Math.ceil((textLeft + Math.max(...items.map((i) => measureText(font, i)))) / 8) + 1;
  const height = options.height ?? Math.ceil((items.length * rowHeight) / 8);
  const rect: WindowRect = { left: options.left, top: options.top, width, height };
  const depth = options.depth ?? MENU_DEPTH + 40;
  const window = new GbaWindow(scene, rect, { depth });
  const x = rect.left * 8;
  const y = rect.top * 8;
  const objects: { destroy(): void }[] = [window];
  items.forEach((item, i) =>
    objects.push(new GbaText(scene, x + textLeft, y + textTop + i * rowHeight, item, { font, colors: options.colors ?? TEXT_COLORS.dark }).setDepth(depth + 1).setScrollFactor(0)),
  );
  const cursor = new GbaText(scene, x, y + textTop, tr('gText_SelectorArrow3'), { font, colors: options.colors ?? TEXT_COLORS.dark }).setDepth(depth + 2).setScrollFactor(0);
  objects.push(cursor);
  let index = Math.max(0, Math.min(options.initial ?? 0, items.length - 1));
  const place = (): void => {
    cursor.setY(y + textTop + index * rowHeight);
    options.onMove?.(index);
  };
  place();
  try {
    for (;;) {
      const button = await ctx.input.next();
      const n = items.length;
      if (button === 'up') {
        if (index > 0 || options.wrap) {
          index = (index - 1 + n) % n;
          ctx.sound('select');
          place();
        }
      } else if (button === 'down') {
        if (index < n - 1 || options.wrap) {
          index = (index + 1) % n;
          ctx.sound('select');
          place();
        }
      } else if (button === 'a') {
        ctx.sound('select');
        return index;
      } else if ((button === 'b' && (options.cancellable ?? true)) || (button === 'start' && options.startCloses)) {
        ctx.sound('select');
        return -1;
      }
    }
  } finally {
    destroyAll(objects);
  }
};

/** SÍ / NO (CreateYesNoMenu, ventana de 5×4 casillas en 21,9 por defecto). B es NO. */
export const runYesNo = async (ctx: MenuContext, left = 21, top = 9, depth = MENU_DEPTH + 40): Promise<boolean> =>
  (await runGbaMenu(ctx, [tr('gText_Yes'), tr('gText_No')], { left, top, width: 5, height: 4, depth, cancellable: true })) === 0;

export interface GbaGridMenuOptions {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly columns: number;
  /** Ancho de cada columna en píxeles (56 en la mochila). */
  readonly columnWidth: number;
  readonly font?: GbaFontId;
  readonly depth?: number;
}

/**
 * Menú en rejilla (PrintMenuActionGrid + InitMenuActionGrid): opciones en columnas de `columnWidth` px y filas de
 * 16 px; los huecos (null, ACTION_DUMMY) no se pueden elegir. Devuelve el índice o -1 con B.
 */
export const runGbaGridMenu = async (ctx: MenuContext, items: readonly (string | null)[], options: GbaGridMenuOptions): Promise<number> => {
  const { scene } = ctx;
  const font = options.font ?? 'narrow';
  const depth = options.depth ?? MENU_DEPTH + 40;
  const window = new GbaWindow(scene, { left: options.left, top: options.top, width: options.width, height: options.height }, { depth });
  const x = options.left * 8;
  const y = options.top * 8;
  const objects: { destroy(): void }[] = [window];
  const at = (i: number): [number, number] => [x + (i % options.columns) * options.columnWidth, y + 1 + Math.floor(i / options.columns) * 16];
  items.forEach((item, i) => {
    if (!item) return;
    const [px, py] = at(i);
    objects.push(new GbaText(scene, px + 8, py, item, { font, colors: TEXT_COLORS.dark }).setDepth(depth + 1).setScrollFactor(0));
  });
  const cursor = new GbaText(scene, x, y + 1, tr('gText_SelectorArrow3'), { colors: TEXT_COLORS.dark }).setDepth(depth + 2).setScrollFactor(0);
  objects.push(cursor);
  let index = Math.max(0, items.findIndex((i) => i !== null));
  const place = (): void => {
    const [px, py] = at(index);
    cursor.setPosition(px, py);
  };
  place();
  try {
    for (;;) {
      const button = await ctx.input.next();
      const col = index % options.columns;
      const target =
        button === 'left' ? (col > 0 ? index - 1 : -1)
        : button === 'right' ? (col < options.columns - 1 ? index + 1 : -1)
        : button === 'up' ? index - options.columns
        : button === 'down' ? index + options.columns
        : -1;
      if (target >= 0 && target < items.length && items[target]) {
        index = target;
        ctx.sound('select');
        place();
      } else if (button === 'a') {
        ctx.sound('select');
        return index;
      } else if (button === 'b') {
        ctx.sound('select');
        return -1;
      }
    }
  } finally {
    destroyAll(objects);
  }
};
