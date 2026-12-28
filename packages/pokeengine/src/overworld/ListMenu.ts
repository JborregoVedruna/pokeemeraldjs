import { text as tr } from '@pokejs/core';
import Phaser from 'phaser';
import type { IAudioPort, ListRequest } from '@pokejs/core';
import { DEPTH, REGISTRY_KEYS } from '../constants';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { ScrollArrow } from '../gba/ScrollArrow';
import type { PadButton } from '../input/VirtualPad';

/** Filas visibles (16 px cada una) y ancho de la ventana en casillas. */
const VISIBLE_ROWS = 6;
const WIDTH = 14;

/**
 * Lista con desplazamiento del original (ListMenu de list_menu.c) sobre el mapa, para el PC, las bayas, los
 * destinos de VUELO…: ventana con marco a la derecha, cursor ▶, una fila de 16 px por opción con su valor
 * alineado a la derecha y flechas de desplazamiento. Izquierda/derecha pasan página; la última fila es
 * CANCELAR si se puede cancelar. `onHighlight` recibe la descripción de la fila marcada para el cuadro.
 */
export class ListMenu {
  private readonly objects: { destroy(): void }[] = [];
  private rowTexts: { destroy(): void }[] = [];
  private readonly arrows: { up: ScrollArrow; down: ScrollArrow };
  private index: number;
  private top = 0;
  private resolve: ((index: number) => void) | null = null;
  private readonly rows: { label: string; value: string; description: string; disabled: boolean; exit: boolean }[];
  private readonly x: number;
  private readonly y: number;
  private readonly visible: number;
  private readonly depth = DEPTH.ui + 30;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly request: ListRequest,
    private readonly onHighlight: (description: string) => void,
  ) {
    this.rows = request.rows.map((r) => ({ label: r.label, value: r.value ?? '', description: r.description ?? '', disabled: r.disabled ?? false, exit: false }));
    if (!request.readOnly && (request.cancellable ?? true)) this.rows.push({ label: tr('gText_Cancel2'), value: '', description: '', disabled: false, exit: true });
    this.index = Math.max(0, Math.min(request.initial ?? 0, this.rows.length - 1));
    this.visible = Math.min(request.window?.rows ?? VISIBLE_ROWS, this.rows.length);
    // Si se abre por una fila que no cabe, la lista ya sale bajada hasta ella.
    this.top = Math.max(0, this.index - this.visible + 1);
    const titleRows = request.title ? 1 : 0;
    // Ancho según el texto más largo (sin pasar de la pantalla).
    const widest = Math.max(0, ...this.rows.map((r) => measureText('normal', r.label) + (r.value ? measureText('normal', r.value) + 8 : 0)), request.title ? measureText('normal', request.title) : 0);
    const width = Math.min(28, Math.max(WIDTH, Math.ceil((widest + 12) / 8)));
    const at = request.window;
    const rect = at ? { left: at.left, top: at.top, width: at.width, height: at.rows * 2 } : { left: 29 - width, top: 1, width, height: (this.visible + titleRows) * 2 };
    this.objects.push(new GbaWindow(scene, rect, { depth: this.depth }));
    this.x = rect.left * 8;
    this.y = rect.top * 8 + titleRows * 16;
    if (request.title) this.objects.push(new GbaText(scene, this.x, rect.top * 8 + 1, request.title, { colors: TEXT_COLORS.dark }).setDepth(this.depth + 1).setScrollFactor(0));
    this.width = rect.width * 8;
    const cx = this.x + this.width / 2;
    this.arrows = { up: new ScrollArrow(scene, cx, this.y - 4, 'up', this.depth + 3), down: new ScrollArrow(scene, cx, this.y + this.visible * 16 + 4, 'down', this.depth + 3) };
    this.objects.push(this.arrows.up, this.arrows.down);
    this.render();
  }

  private readonly width: number;

  /** Espera a que se elija; −1 si se cancela. */
  result(): Promise<number> {
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  /** Atiende un botón. */
  handle(button: PadButton): void {
    if (button === 'up') this.select(this.index - 1);
    else if (button === 'down') this.select(this.index + 1);
    else if (button === 'left') this.select(this.index - this.visible);
    else if (button === 'right') this.select(this.index + this.visible);
    else if (button === 'a') this.confirm();
    else if (button === 'b' && (this.request.cancellable ?? true)) {
      this.sound();
      this.finish(-1);
    }
  }

  /** Quita la lista. */
  destroy(): void {
    for (const o of [...this.rowTexts, ...this.objects]) o.destroy();
    this.objects.length = 0;
    this.rowTexts = [];
  }

  /** El sonido del cursor. */
  private sound(): void {
    (this.scene.registry.get(REGISTRY_KEYS.audio) as IAudioPort | undefined)?.playSfx('select');
  }

  /** Pasa a esa línea y avisa. */
  private select(i: number): void {
    const next = Math.max(0, Math.min(this.rows.length - 1, i));
    if (next === this.index) return;
    this.index = next;
    this.sound();
    if (this.index < this.top) this.top = this.index;
    if (this.index >= this.top + this.visible) this.top = this.index - this.visible + 1;
    this.render();
  }

  /** Elige la línea, si se puede. */
  private confirm(): void {
    const row = this.rows[this.index];
    if (!row || row.disabled || this.request.readOnly) return;
    this.sound();
    this.finish(row.exit ? -1 : this.index);
  }

  /** Acaba con ese resultado. */
  private finish(value: number): void {
    const resolve = this.resolve;
    this.resolve = null;
    resolve?.(value);
  }

  /** Escribe las líneas que se ven. */
  private render(): void {
    for (const o of this.rowTexts) o.destroy();
    this.rowTexts = [];
    const put = (x: number, y: number, value: string, gray: boolean): GbaText => {
      const t = new GbaText(this.scene, x, y, value, { colors: gray ? TEXT_COLORS.gray : TEXT_COLORS.dark }).setDepth(this.depth + 1).setScrollFactor(0);
      this.rowTexts.push(t);
      return t;
    };
    for (let i = 0; i < this.visible; i++) {
      const row = this.rows[this.top + i];
      if (!row) continue;
      const y = this.y + 1 + i * 16;
      put(this.x + 8, y, row.label, row.disabled);
      if (row.value) {
        const v = put(0, y, row.value, row.disabled);
        v.setX(this.x + this.width - 4 - v.width);
      }
    }
    put(this.x, this.y + 1 + (this.index - this.top) * 16, tr('gText_SelectorArrow3'), false);
    this.arrows.up.setVisible(this.top > 0);
    this.arrows.down.setVisible(this.top + this.visible < this.rows.length);
    const row = this.rows[this.index];
    this.onHighlight(row?.exit ? '' : (row?.description ?? ''));
  }
}
