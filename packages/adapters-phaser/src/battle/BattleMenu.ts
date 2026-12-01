import Phaser from 'phaser';
import type { IAudioPort } from '@pokejs/core';
import { REGISTRY_KEYS } from '../constants';

export interface MenuOption {
  readonly label: string;
  readonly disabled?: boolean;
  /** Texto auxiliar que se muestra mientras la opción está seleccionada. */
  readonly detail?: string;
  readonly color?: string;
}

export interface MenuLayout {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly columns: number;
  readonly rowHeight: number;
  /** Zona donde se escribe `detail` (opcional). */
  readonly detail?: { readonly x: number; readonly y: number; readonly width: number };
  readonly fontSize?: number;
}

const FONT = { fontFamily: 'monospace', fontSize: '10px', color: '#1d1d2b' } as const;

/**
 * Menú con cursor manejable con flechas + Z/Intro (aceptar) + X/Esc (atrás),
 * o con el ratón / el dedo. `open` resuelve con el índice elegido o null si se cancela.
 */
export class BattleMenu {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private resolver: ((value: number | null) => void) | null = null;
  private index = 0;
  private options: readonly MenuOption[] = [];
  private labels: Phaser.GameObjects.Text[] = [];
  private detail: Phaser.GameObjects.Text | null = null;
  private layout: MenuLayout | null = null;
  private cancellable = true;

  constructor(private readonly scene: Phaser.Scene, private readonly depth: number) {}

  get isOpen(): boolean {
    return this.resolver !== null;
  }

  open(options: readonly MenuOption[], layout: MenuLayout, cancellable = true, initial = 0): Promise<number | null> {
    this.close(null);
    this.options = options;
    this.layout = layout;
    this.cancellable = cancellable;
    this.index = Math.min(initial, options.length - 1);
    const bg = this.scene.add
      .rectangle(layout.x, layout.y, layout.width, layout.height, 0xf8f8f0)
      .setOrigin(0)
      .setStrokeStyle(2, 0x5a5a8a)
      .setScrollFactor(0)
      .setDepth(this.depth);
    this.objects.push(bg);
    const colWidth = (layout.detail ? layout.detail.x - layout.x : layout.width) / layout.columns;
    this.labels = options.map((option, i) => {
      const col = i % layout.columns;
      const row = Math.floor(i / layout.columns);
      const text = this.scene.add
        .text(layout.x + 8 + col * colWidth, layout.y + 6 + row * layout.rowHeight, option.label, {
          ...FONT,
          fontSize: `${layout.fontSize ?? 10}px`,
          color: option.disabled ? '#9a9a9a' : (option.color ?? FONT.color),
        })
        .setDepth(this.depth + 1)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      text.on('pointerover', () => this.select(i));
      text.on('pointerdown', () => {
        this.select(i);
        this.confirm();
      });
      this.objects.push(text);
      return text;
    });
    if (layout.detail) {
      this.detail = this.scene.add
        .text(layout.detail.x, layout.detail.y, '', { ...FONT, fontSize: '9px', wordWrap: { width: layout.detail.width } })
        .setScrollFactor(0)
        .setDepth(this.depth + 1);
      this.objects.push(this.detail);
    }
    this.render();
    return new Promise((resolve) => {
      this.resolver = resolve;
    });
  }

  move(dx: number, dy: number): void {
    if (!this.layout || this.options.length === 0) return;
    const cols = this.layout.columns;
    const next = this.index + dx + dy * cols;
    if (next >= 0 && next < this.options.length) this.select(next);
  }

  confirm(): void {
    const option = this.options[this.index];
    if (!option || option.disabled) return;
    (this.scene.registry.get(REGISTRY_KEYS.audio) as IAudioPort | undefined)?.playSfx('select');
    this.close(this.index);
  }

  cancel(): void {
    if (this.cancellable) this.close(null);
  }

  close(value: number | null): void {
    for (const o of this.objects) o.destroy();
    this.objects = [];
    this.labels = [];
    this.detail = null;
    const resolve = this.resolver;
    this.resolver = null;
    resolve?.(value);
  }

  private select(i: number): void {
    this.index = i;
    this.render();
  }

  private render(): void {
    this.labels.forEach((label, i) => {
      const option = this.options[i];
      label.setText(`${i === this.index ? '▶' : ' '}${option?.label ?? ''}`);
    });
    this.detail?.setText(this.options[this.index]?.detail ?? '');
  }
}
