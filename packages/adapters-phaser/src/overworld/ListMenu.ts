import Phaser from 'phaser';
import type { IAudioPort, ListRequest } from '@pokejs/core';
import { DEPTH, REGISTRY_KEYS, SCREEN_WIDTH } from '../constants';
import type { PadButton } from '../input/VirtualPad';

const FONT = { fontFamily: 'monospace', fontSize: '10px', color: '#1d1d2b' } as const;
const ROW_HEIGHT = 13;
const VISIBLE_ROWS = 7;
const WIDTH = 168;

/**
 * Lista con desplazamiento para tiendas y PC: cursor con la cruceta
 * (izquierda/derecha pasan página), A elige, B cancela; también con el
 * ratón o el dedo. Llama a `onHighlight` con la descripción de la fila
 * marcada para que el cuadro de diálogo la muestre.
 */
export class ListMenu {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly labels: Phaser.GameObjects.Text[] = [];
  private readonly values: Phaser.GameObjects.Text[] = [];
  private readonly upArrow: Phaser.GameObjects.Text;
  private readonly downArrow: Phaser.GameObjects.Text;
  private index: number;
  private top = 0;
  private resolve: ((index: number) => void) | null = null;
  /** Fila 0 = SALIR (añadida al final si se puede cancelar), como en el original. */
  private readonly rows: { label: string; value: string; description: string; disabled: boolean; exit: boolean }[];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly request: ListRequest,
    private readonly onHighlight: (description: string) => void,
  ) {
    this.rows = request.rows.map((r) => ({ label: r.label, value: r.value ?? '', description: r.description ?? '', disabled: r.disabled ?? false, exit: false }));
    if (request.cancellable ?? true) this.rows.push({ label: 'SALIR', value: '', description: '', disabled: false, exit: true });
    this.index = Math.max(0, Math.min(request.initial ?? 0, this.rows.length - 1));
    const titleHeight = request.title ? ROW_HEIGHT : 0;
    const visible = Math.min(VISIBLE_ROWS, this.rows.length);
    const x = SCREEN_WIDTH - WIDTH - 4;
    const y = 4;
    const height = titleHeight + visible * ROW_HEIGHT + 10;
    const add = <T extends Phaser.GameObjects.GameObject & { setScrollFactor(x: number): T; setDepth(d: number): T }>(o: T, depth = 0): T => {
      o.setScrollFactor(0).setDepth(DEPTH.ui + 30 + depth);
      this.objects.push(o);
      return o;
    };
    add(scene.add.rectangle(x, y, WIDTH, height, 0xf8f8f0).setOrigin(0).setStrokeStyle(2, 0x5a5a8a).setInteractive());
    if (request.title) add(scene.add.text(x + 8, y + 5, request.title, { ...FONT, fontStyle: 'bold' }), 1);
    for (let i = 0; i < visible; i++) {
      const rowY = y + 5 + titleHeight + i * ROW_HEIGHT;
      const label = add(scene.add.text(x + 6, rowY, '', FONT).setInteractive({ useHandCursor: true }), 1);
      const value = add(scene.add.text(x + WIDTH - 8, rowY, '', FONT).setOrigin(1, 0), 1);
      label.on('pointerdown', () => {
        this.select(this.top + i);
        this.confirm();
      });
      this.labels.push(label);
      this.values.push(value);
    }
    this.upArrow = add(scene.add.text(x + WIDTH / 2, y - 2, '▲', { ...FONT, fontSize: '8px', color: '#e76f51' }).setOrigin(0.5, 0), 1);
    this.downArrow = add(scene.add.text(x + WIDTH / 2, y + height - 7, '▼', { ...FONT, fontSize: '8px', color: '#e76f51' }).setOrigin(0.5, 0), 1);
    this.render();
  }

  result(): Promise<number> {
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  handle(button: PadButton): void {
    if (button === 'up') this.select(this.index - 1);
    else if (button === 'down') this.select(this.index + 1);
    else if (button === 'left') this.select(this.index - VISIBLE_ROWS);
    else if (button === 'right') this.select(this.index + VISIBLE_ROWS);
    else if (button === 'a') this.confirm();
    else if (button === 'b' && (this.request.cancellable ?? true)) this.finish(-1);
  }

  destroy(): void {
    for (const o of this.objects) o.destroy();
    this.objects.length = 0;
  }

  private select(i: number): void {
    this.index = Math.max(0, Math.min(this.rows.length - 1, i));
    if (this.index < this.top) this.top = this.index;
    if (this.index >= this.top + this.labels.length) this.top = this.index - this.labels.length + 1;
    this.render();
  }

  private confirm(): void {
    const row = this.rows[this.index];
    if (!row || row.disabled) return;
    (this.scene.registry.get(REGISTRY_KEYS.audio) as IAudioPort | undefined)?.playSfx('select');
    this.finish(row.exit ? -1 : this.index);
  }

  private finish(value: number): void {
    const resolve = this.resolve;
    this.resolve = null;
    resolve?.(value);
  }

  private render(): void {
    this.labels.forEach((label, i) => {
      const row = this.rows[this.top + i];
      label.setText(row ? `${this.top + i === this.index ? '▶' : ' '}${row.label}` : '').setColor(row?.disabled ? '#9a9a9a' : FONT.color);
      this.values[i]?.setText(row?.value ?? '');
    });
    this.upArrow.setVisible(this.top > 0);
    this.downArrow.setVisible(this.top + this.labels.length < this.rows.length);
    const row = this.rows[this.index];
    this.onHighlight(row?.exit ? 'Cerrar.' : (row?.description ?? ''));
  }
}
