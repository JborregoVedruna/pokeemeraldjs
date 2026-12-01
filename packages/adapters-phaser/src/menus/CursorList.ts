import type Phaser from 'phaser';
import { COLORS, FONT, MENU_DEPTH, cursor, destroyAll, frame, text, type MenuContext } from './ui';

export interface CursorListOptions {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  /** Filas visibles (con desplazamiento si hay más). */
  readonly visibleRows?: number;
  readonly rowHeight?: number;
  readonly initial?: number;
  /** B devuelve -1. */
  readonly cancellable?: boolean;
  /** Columna derecha (cantidades, precios…). */
  readonly values?: readonly string[];
  /** Filas que no se pueden elegir (se ven en gris). */
  readonly disabled?: readonly boolean[];
  /** Al mover el cursor (para la descripción, el sprite…). */
  readonly onMove?: (index: number) => void;
  /** Izquierda/derecha: devuelve 'left'/'right' en vez de pasar página. */
  readonly sideExits?: boolean;
  readonly depth?: number;
  /** Sin marco (la pantalla ya dibuja el suyo). */
  readonly bare?: boolean;
}

export type CursorListResult = number | 'left' | 'right';

/**
 * Lista con el cursor ▶ del original: arriba/abajo (con vuelta), izquierda/derecha pasan
 * página, A elige y B sale. Se dibuja y se destruye en cada llamada.
 */
export const pickFromList = async (ctx: MenuContext, labels: readonly string[], options: CursorListOptions): Promise<CursorListResult> => {
  const { scene } = ctx;
  const rowHeight = options.rowHeight ?? 14;
  const visible = Math.min(options.visibleRows ?? labels.length, labels.length);
  const depth = options.depth ?? MENU_DEPTH + 10;
  const height = visible * rowHeight + 10;
  const objects: { destroy(): void }[] = [];
  if (!options.bare) objects.push(frame(scene, options.x, options.y, options.width, height, depth));
  const rows: Phaser.GameObjects.Text[] = [];
  const values: Phaser.GameObjects.Text[] = [];
  for (let i = 0; i < visible; i++) {
    const y = options.y + 5 + i * rowHeight;
    rows.push(text(scene, options.x + 14, y, '', FONT, depth + 1));
    values.push(text(scene, options.x + options.width - 8, y, '', FONT, depth + 1).setOrigin(1, 0));
  }
  objects.push(...rows, ...values);
  const arrow = cursor(scene, depth + 2);
  const up = text(scene, options.x + options.width / 2, options.y - 3, '▲', { ...FONT, fontSize: '7px', color: '#e05030' }, depth + 2).setOrigin(0.5, 0);
  const down = text(scene, options.x + options.width / 2, options.y + height - 7, '▼', { ...FONT, fontSize: '7px', color: '#e05030' }, depth + 2).setOrigin(0.5, 0);
  objects.push(arrow, up, down);
  let index = Math.max(0, Math.min(options.initial ?? 0, labels.length - 1));
  let top = Math.max(0, Math.min(index - visible + 1, labels.length - visible));
  const render = (): void => {
    if (index < top) top = index;
    if (index >= top + visible) top = index - visible + 1;
    rows.forEach((row, i) => {
      const k = top + i;
      row.setText(labels[k] ?? '').setColor(options.disabled?.[k] ? COLORS.dim : COLORS.text);
      values[i]?.setText(options.values?.[k] ?? '');
    });
    arrow.setPosition(options.x + 5, options.y + 5 + (index - top) * rowHeight);
    up.setVisible(top > 0);
    down.setVisible(top + visible < labels.length);
    options.onMove?.(index);
  };
  render();
  try {
    for (;;) {
      const button = await ctx.input.next();
      const n = labels.length;
      if (button === 'up' && n > 0) {
        index = (index - 1 + n) % n;
        ctx.sound('select');
      } else if (button === 'down' && n > 0) {
        index = (index + 1) % n;
        ctx.sound('select');
      } else if (button === 'left' || button === 'right') {
        if (options.sideExits) return button;
        index = button === 'left' ? Math.max(0, index - visible) : Math.min(n - 1, index + visible);
      } else if (button === 'a') {
        if (options.disabled?.[index]) {
          ctx.sound('error');
          continue;
        }
        ctx.sound('select');
        return index;
      } else if ((button === 'b' || button === 'start') && (options.cancellable ?? true)) {
        ctx.sound('cancel');
        return -1;
      }
      render();
    }
  } finally {
    destroyAll(objects);
  }
};

/** Menú corto en una ventana (SÍ/NO, opciones de un Pokémon…): devuelve el índice o -1. */
export const pickOption = async (ctx: MenuContext, labels: readonly string[], x: number, y: number, initial = 0, cancellable = true): Promise<number> => {
  const width = Math.max(48, Math.max(...labels.map((l) => l.length)) * 6 + 26);
  const left = Math.min(x, 240 - width - 2);
  const result = await pickFromList(ctx, labels, { x: left, y, width, initial, cancellable, depth: MENU_DEPTH + 40 });
  return typeof result === 'number' ? result : -1;
};
