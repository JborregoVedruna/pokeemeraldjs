import { text as tr } from '@pokejs/core';
import type Phaser from 'phaser';
import { DEPTH } from '../constants';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';

/** El cuadro, en casillas: arriba a la derecha, al lado del menú. */
const RECT = { left: 16, top: 1, width: 13, height: 4 };

/** El cuadro de los ahorros (SavingsBox_Update): lo guardado y lo que se lleva encima, cada uno en su renglón. */
export class SavingsBox {
  private objects: { destroy(): void }[] = [];

  constructor(private readonly scene: Phaser.Scene, private readonly depth: number = DEPTH.ui + 25) {}

  /** Lo enseña con esas cantidades; `null`, lo quita. */
  show(view: { readonly saved: number; readonly held: number } | null): void {
    // Siempre se dibuja de nuevo.
    for (const o of this.objects) o.destroy();
    this.objects = [];
    if (!view) return;
    this.objects.push(new GbaWindow(this.scene, RECT, { depth: this.depth }));
    const right = (RECT.left + RECT.width) * 8;
    [['savings.saved', view.saved] as const, ['savings.held', view.held] as const].forEach(([key, amount], row) => {
      // El nombre a la izquierda y la cantidad pegada a la derecha.
      const value = `¥${amount}`;
      const y = RECT.top * 8 + 1 + row * 16;
      for (const [x, label] of [[RECT.left * 8, tr(key)], [right - measureText('normal', value), value]] as const) {
        this.objects.push(new GbaText(this.scene, x, y, label, { colors: TEXT_COLORS.dark }).setDepth(this.depth + 1).setScrollFactor(0));
      }
    });
  }
}
