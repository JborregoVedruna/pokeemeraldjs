import Phaser from 'phaser';
import type { QuantityRequest } from '@pokejs/core';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import type { PadButton } from '../input/VirtualPad';

const FONT = { fontFamily: 'monospace', fontSize: '10px', color: '#1d1d2b' } as const;

/** Selector de cantidad: arriba/abajo ±1, derecha/izquierda ±10; A acepta, B cancela (0). */
export class QuantityPicker {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly text: Phaser.GameObjects.Text;
  private value = 1;
  private resolve: ((value: number) => void) | null = null;

  constructor(scene: Phaser.Scene, private readonly request: QuantityRequest) {
    const width = request.unitPrice !== undefined ? 112 : 48;
    const x = SCREEN_WIDTH - width - 4;
    const y = SCREEN_HEIGHT - 46 - 24;
    const bg = scene.add.rectangle(x, y, width, 22, 0xf8f8f0).setOrigin(0).setStrokeStyle(2, 0x5a5a8a).setScrollFactor(0).setDepth(DEPTH.ui + 30);
    bg.setInteractive().on('pointerdown', () => this.finish(this.value));
    this.text = scene.add.text(x + 8, y + 6, '', FONT).setScrollFactor(0).setDepth(DEPTH.ui + 31);
    this.objects.push(bg, this.text);
    this.render();
  }

  result(): Promise<number> {
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  handle(button: PadButton): void {
    const max = Math.max(1, this.request.max);
    // Como en el original, el contador da la vuelta al pasar de los extremos con ±1.
    if (button === 'up') this.value = this.value >= max ? 1 : this.value + 1;
    else if (button === 'down') this.value = this.value <= 1 ? max : this.value - 1;
    else if (button === 'right') this.value = Math.min(max, this.value + 10);
    else if (button === 'left') this.value = Math.max(1, this.value - 10);
    else if (button === 'a') return this.finish(this.value);
    else if (button === 'b') return this.finish(0);
    this.render();
  }

  destroy(): void {
    for (const o of this.objects) o.destroy();
    this.objects.length = 0;
  }

  private finish(value: number): void {
    const resolve = this.resolve;
    this.resolve = null;
    resolve?.(value);
  }

  private render(): void {
    const digits = String(Math.max(1, this.request.max)).length;
    const count = `×${String(this.value).padStart(digits, '0')}`;
    const total = this.request.unitPrice !== undefined ? `  ${(this.request.unitPrice * this.value).toLocaleString('es-ES')}₽` : '';
    this.text.setText(`${count}${total}`);
  }
}
