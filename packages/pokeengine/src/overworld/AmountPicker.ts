import type Phaser from 'phaser';
import { DEPTH } from '../constants';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import type { PadButton } from '../input/VirtualPad';
import { stepAmount, type AmountEntry } from '../menus/quantity';

/** La ventana, en casillas, y lo que separa una cifra de otra. */
const RECT = { left: 18, top: 11, width: 10, height: 2 };
const STEP = 8;

/** Elegir una cantidad grande cifra a cifra: a los lados se cambia de cifra (la de color) y arriba o abajo, su valor. A la acepta y B la deja. */
export class AmountPicker {
  private readonly objects: { destroy(): void }[] = [];
  private readonly digits: GbaText[];
  private entry: AmountEntry;
  private resolve: ((value: number) => void) | null = null;

  constructor(scene: Phaser.Scene, private readonly max: number, depth: number = DEPTH.ui + 30) {
    // Tantas cifras como tenga lo máximo, y se empieza por las unidades.
    const count = String(max).length;
    this.entry = { amount: 0, digit: 0 };
    this.objects.push(new GbaWindow(scene, RECT, { depth }));
    const y = RECT.top * 8 + 1;
    const right = (RECT.left + RECT.width) * 8;
    /** Un carácter de la ventana. */
    const put = (x: number, value: string): GbaText => {
      const label = new GbaText(scene, x, y, value, { colors: TEXT_COLORS.dark }).setDepth(depth + 1).setScrollFactor(0);
      this.objects.push(label);
      return label;
    };
    put(right - (count + 1) * STEP - 2, '¥');
    // La primera de la lista es la de las unidades, la de más a la derecha.
    this.digits = Array.from({ length: count }, (_, i) => put(right - (i + 1) * STEP, '0'));
    this.render();
  }

  /** Espera a que se elija; 0 si se cancela. */
  result(): Promise<number> {
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  /** Atiende un botón. */
  handle(button: PadButton): void {
    if (button === 'a' || button === 'b') {
      const { resolve } = this;
      this.resolve = null;
      resolve?.(button === 'a' ? this.entry.amount : 0);
      return;
    }
    this.entry = stepAmount(this.entry, this.max, button);
    this.render();
  }

  /** Lo quita. */
  destroy(): void {
    for (const o of this.objects) o.destroy();
    this.objects.length = 0;
  }

  /** Escribe las cifras, con la elegida en rojo. */
  private render(): void {
    this.digits.forEach((label, i) => {
      label.setText(String(Math.floor(this.entry.amount / 10 ** i) % 10));
      label.setColors(i === this.entry.digit ? TEXT_COLORS.red : TEXT_COLORS.dark);
    });
  }
}
