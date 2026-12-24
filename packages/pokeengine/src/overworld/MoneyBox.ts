import { text as tr } from '@pokejs/core';
import Phaser from 'phaser';
import { DEPTH } from '../constants';
import { measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { moneyString, rightAligned } from '../gba/MoneyText';

export type MoneyBoxKind = 'money' | 'coins' | 'powder' | 'battle_points';

/**
 * Las ventanas de cantidades del original sobre el mapa:
 * - dinero (DrawMoneyBox de money.c): ventana 1,1 de 10×2, etiqueta MONEY (sprite) y "¥cantidad" en x=26;
 * - fichas (ShowCoinsWindow de coins.c): ventana 2,7 de 8×2, "cantidad COINS" alineado a la derecha en 64;
 * - polvo de bayas (DisplayBerryPowderVendorMenu): ventana 1,1 de 7×4, POWDER y la cantidad en 26,17;
 * - Puntos de Batalla (ShowBattlePointsWindow): ventana 1,1 de 6×2, "cantidad BP" alineado a la derecha en 48.
 */
export class MoneyBox {
  private objects: { destroy(): void }[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly kind: MoneyBoxKind = 'money',
    private readonly depth: number = DEPTH.ui + 25,
    private readonly origin: { left: number; top: number } = kind === 'coins' ? { left: 2, top: 7 } : { left: 1, top: 1 },
  ) {}

  /** Enseña esa cantidad; `null`, quita el recuadro. */
  show(amount: number | null): void {
    for (const o of this.objects) o.destroy();
    this.objects = [];
    if (amount === null) return;
    const { scene, depth } = this;
    const { left, top } = this.origin;
    const add = <T extends { destroy(): void }>(o: T): T => {
      this.objects.push(o);
      return o;
    };
    const put = (x: number, y: number, value: string): GbaText => add(new GbaText(scene, x, y, value, { colors: TEXT_COLORS.dark }).setDepth(depth + 1).setScrollFactor(0));
    if (this.kind === 'money') {
      add(new GbaWindow(scene, { left, top, width: 10, height: 2 }, { depth }));
      // AddMoneyLabelObject((8 * x) + 19, (8 * y) + 11) con x, y = la esquina del marco.
      if (scene.textures.exists('gba:money_label')) add(scene.add.image((left - 1) * 8 + 19, (top - 1) * 8 + 11, 'gba:money_label').setDepth(depth + 2).setScrollFactor(0));
      const m = moneyString(amount);
      put(left * 8 + m.x, top * 8 + 1, m.text);
    } else if (this.kind === 'coins') {
      add(new GbaWindow(scene, { left, top, width: 8, height: 2 }, { depth }));
      const value = tr('gText_Coins', { STR_VAR_1: rightAligned(amount, 4) });
      put(left * 8 + 64 - measureText('normal', value), top * 8 + 1, value);
    } else if (this.kind === 'battle_points') {
      add(new GbaWindow(scene, { left, top, width: 6, height: 2 }, { depth }));
      const value = `${rightAligned(amount, 4)}${tr('gText_BP')}`;
      put(left * 8 + 48 - measureText('normal', value), top * 8 + 1, value);
    } else {
      add(new GbaWindow(scene, { left, top, width: 7, height: 4 }, { depth }));
      put(left * 8, top * 8 + 1, tr('gText_Powder'));
      put(left * 8 + 26, top * 8 + 17, rightAligned(amount, 5));
    }
  }

  /** Quita el recuadro. */
  destroy(): void {
    this.show(null);
  }
}
