import Phaser from 'phaser';
import { DEPTH } from '../constants';

const FONT = { fontFamily: 'monospace', fontSize: '10px', color: '#1d1d2b' } as const;

/** Ventana de dinero (arriba a la izquierda), como en las tiendas del original. */
export class MoneyBox {
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly text: Phaser.GameObjects.Text;

  /** `label` y `unit`: DINERO/₽ o, para las fichas del Casino, FICHAS sin unidad; `y` por si van las dos. */
  constructor(scene: Phaser.Scene, private readonly label = 'DINERO', private readonly unit = '₽', y = 4) {
    this.bg = scene.add.rectangle(4, y, 64, 28, 0xf8f8f0).setOrigin(0).setStrokeStyle(2, 0x5a5a8a).setScrollFactor(0).setDepth(DEPTH.ui + 25).setVisible(false);
    this.text = scene.add.text(10, y + 4, '', { ...FONT, lineSpacing: 2 }).setScrollFactor(0).setDepth(DEPTH.ui + 26).setVisible(false);
  }

  show(amount: number | null): void {
    const visible = amount !== null;
    this.bg.setVisible(visible);
    this.text.setVisible(visible).setText(visible ? `${this.label}\n${amount.toLocaleString('es-ES')}${this.unit}` : '');
  }
}
