import Phaser from 'phaser';
import { text as tr } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow, type WindowRect } from '../gba/GbaWindow';
import type { PadButton } from '../input/VirtualPad';

/**
 * Menú de opciones del original sobre el mapa (multichoice / CreateYesNoMenu): ventana con marco, una opción
 * por fila de 16 px y el cursor ▶. Recibe los botones por `handle`; `result` da el índice o -1 con B.
 */
export class DialogMenu {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly cursor: GbaText;
  private index: number;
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
  ) {
    this.objects.push(new GbaWindow(scene, rect, { depth }));
    const x = rect.left * 8;
    const y = rect.top * 8;
    items.forEach((item, i) => this.objects.push(new GbaText(scene, x + 8, y + 1 + i * 16, item, { colors: TEXT_COLORS.dark }).setDepth(depth + 1).setScrollFactor(0)));
    this.cursor = new GbaText(scene, x, y + 1, tr('gText_SelectorArrow3'), { colors: TEXT_COLORS.dark }).setDepth(depth + 2).setScrollFactor(0);
    this.objects.push(this.cursor);
    this.index = Math.max(0, Math.min(initial, items.length - 1));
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

  private place(): void {
    this.cursor.setY(this.baseY + this.index * 16);
    this.onChange?.(this.index);
  }

  private finish(index: number): void {
    const resolve = this.resolve;
    if (!resolve) return;
    this.resolve = null;
    for (const o of this.objects) o.destroy();
    this.onSound?.();
    resolve(index);
  }
}
