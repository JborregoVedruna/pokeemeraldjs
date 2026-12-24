import Phaser from 'phaser';
import { text as tr, type QuantityRequest } from '@pokejs/core';
import { DEPTH } from '../constants';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { moneyString } from '../gba/MoneyText';
import type { PadButton } from '../input/VirtualPad';

/** MAX_ITEM_DIGITS de pokeemerald-expansion (MAX_BAG_ITEM_CAPACITY 999). */
const DIGITS = 3;

/**
 * Selector de cantidad del original (AdjustQuantityAccordingToDPadInput): arriba/abajo ±1 dando la vuelta,
 * derecha/izquierda ±10; A acepta, B cancela (0). Con precio, la ventana 18,11 de 10×2 ("×001" y el total,
 * WIN_QUANTITY_PRICE / ITEMWIN_QUANTITY_WIDE); sin él, la 24,17 de 5×2 (ITEMWIN_QUANTITY).
 */
export class QuantityPicker {
  private readonly objects: { destroy(): void }[] = [];
  private readonly count: GbaText;
  private readonly total: GbaText | null;
  private readonly x0: number;
  private value = 1;
  private resolve: ((value: number) => void) | null = null;

  constructor(scene: Phaser.Scene, private readonly request: QuantityRequest, depth: number = DEPTH.ui + 30) {
    const priced = request.unitPrice !== undefined;
    const rect = priced ? { left: 18, top: 11, width: 10, height: 2 } : { left: 24, top: 17, width: 5, height: 2 };
    this.objects.push(new GbaWindow(scene, rect, { depth }));
    this.x0 = rect.left * 8;
    const y = rect.top * 8 + 1;
    this.count = new GbaText(scene, this.x0, y, '', { colors: TEXT_COLORS.dark }).setDepth(depth + 1).setScrollFactor(0);
    this.objects.push(this.count);
    this.total = priced ? new GbaText(scene, this.x0, y, '', { colors: TEXT_COLORS.dark }).setDepth(depth + 1).setScrollFactor(0) : null;
    if (this.total) this.objects.push(this.total);
    this.render();
  }

  /** Espera a que se elija; 0 si se cancela. */
  result(): Promise<number> {
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  /** Atiende un botón: de uno en uno o de diez en diez. */
  handle(button: PadButton): void {
    const max = Math.max(1, this.request.max);
    if (button === 'up') this.value = this.value >= max ? 1 : this.value + 1;
    else if (button === 'down') this.value = this.value <= 1 ? max : this.value - 1;
    else if (button === 'right') this.value = Math.min(max, this.value + 10);
    else if (button === 'left') this.value = Math.max(1, this.value - 10);
    else if (button === 'a') return this.finish(this.value);
    else if (button === 'b') return this.finish(0);
    else return;
    this.render();
  }

  /** Lo quita. */
  destroy(): void {
    for (const o of this.objects) o.destroy();
    this.objects.length = 0;
  }

  /** Acaba con ese resultado. */
  private finish(value: number): void {
    const resolve = this.resolve;
    this.resolve = null;
    resolve?.(value);
  }

  /** Escribe la cantidad y el precio. */
  private render(): void {
    const count = tr('gText_xVar1', { STR_VAR_1: String(this.value).padStart(DIGITS, '0') });
    this.count.setText(count);
    if (this.total) {
      const m = moneyString((this.request.unitPrice ?? 0) * this.value);
      this.total.setText(m.text).setX(this.x0 + m.x);
    } else {
      // PrintItemQuantity: alineado a la derecha en 8 + 24 px.
      this.count.setX(this.x0 + 8 + Math.max(0, 24 - measureText('normal', count)));
    }
  }
}
