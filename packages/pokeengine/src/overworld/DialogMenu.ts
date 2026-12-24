import Phaser from 'phaser';
import { text as tr } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow, type WindowRect } from '../gba/GbaWindow';
import { ScrollArrow } from '../gba/ScrollArrow';
import type { PadButton } from '../input/VirtualPad';

/**
 * Menú de opciones del original sobre el mapa (multichoice / CreateYesNoMenu): ventana con marco, una opción
 * por fila de 16 px y el cursor ▶. Recibe los botones por `handle`; `result` da el índice o -1 con B.
 * Con `visible` menor que las opciones, la lista se desplaza con sus flechas (ShowScrollableMultichoice).
 */
export class DialogMenu {
  private readonly objects: { destroy(): void }[] = [];
  private readonly cursor: GbaText;
  private readonly rows: GbaText[] = [];
  private readonly arrows: { up: ScrollArrow; down: ScrollArrow } | null = null;
  private readonly visible: number;
  private index: number;
  private top = 0;
  private resolve: ((index: number) => void) | null = null;
  readonly done: Promise<number>;

  constructor(
    scene: Phaser.Scene,
    private readonly items: readonly string[],
    rect: WindowRect,
    depth: number,
    private readonly cancellable: boolean,
    initial = 0,
    private readonly onSound?: () => void,
    private readonly onChange?: (index: number) => void,
    visible?: number,
  ) {
    this.objects.push(new GbaWindow(scene, rect, { depth }));
    const x = rect.left * 8;
    const y = rect.top * 8;
    this.visible = Math.max(1, Math.min(items.length, visible ?? items.length));
    for (let i = 0; i < this.visible; i++) {
      const row = new GbaText(scene, x + 8, y + 1 + i * 16, items[i] ?? '', { colors: TEXT_COLORS.dark }).setDepth(depth + 1).setScrollFactor(0);
      this.rows.push(row);
      this.objects.push(row);
    }
    if (this.visible < items.length) {
      // Las flechas de AddScrollIndicatorArrowPair: centradas encima y debajo de la ventana.
      const cx = x + rect.width * 4;
      this.arrows = { up: new ScrollArrow(scene, cx, y - 4, 'up', depth + 3), down: new ScrollArrow(scene, cx, y + rect.height * 8 + 4, 'down', depth + 3) };
      this.objects.push(this.arrows.up, this.arrows.down);
    }
    this.cursor = new GbaText(scene, x, y + 1, tr('gText_SelectorArrow3'), { colors: TEXT_COLORS.dark }).setDepth(depth + 2).setScrollFactor(0);
    this.objects.push(this.cursor);
    this.index = Math.max(0, Math.min(initial, items.length - 1));
    this.top = Math.max(0, Math.min(this.index, items.length - this.visible));
    this.baseY = y + 1;
    this.place();
    this.done = new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  private readonly baseY: number;

  /** Ancho en casillas que necesita un menú con estas opciones (cursor + texto + margen). */
  static widthFor(items: readonly string[]): number {
    return Math.ceil((8 + Math.max(0, ...items.map((i) => measureText('normal', i)))) / 8) + 1;
  }

  /** Atiende un botón: se mueve, elige o cancela. */
  handle(button: PadButton): void {
    const n = this.items.length;
    if (button === 'up' && this.index > 0) {
      this.index--;
      this.onSound?.();
      this.place();
    } else if (button === 'down' && this.index < n - 1) {
      this.index++;
      this.onSound?.();
      this.place();
    } else if (button === 'a') this.finish(this.index);
    else if (button === 'b' && this.cancellable) this.finish(-1);
  }

  /** Cierra sin elegir (como B). */
  cancel(): void {
    this.finish(-1);
  }

  /** Coloca el cursor y desplaza la lista si hace falta. */
  private place(): void {
    // La lista baja o sube cuando el cursor sale de las filas que se ven.
    if (this.index < this.top) this.top = this.index;
    if (this.index >= this.top + this.visible) this.top = this.index - this.visible + 1;
    this.rows.forEach((row, i) => row.setText(this.items[this.top + i] ?? ''));
    this.arrows?.up.setVisible(this.top > 0);
    this.arrows?.down.setVisible(this.top + this.visible < this.items.length);
    this.cursor.setY(this.baseY + (this.index - this.top) * 16);
    this.onChange?.(this.index);
  }

  /** Cierra el menú con lo elegido. */
  private finish(index: number): void {
    const resolve = this.resolve;
    if (!resolve) return;
    this.resolve = null;
    for (const o of this.objects) o.destroy();
    this.onSound?.();
    resolve(index);
  }
}
