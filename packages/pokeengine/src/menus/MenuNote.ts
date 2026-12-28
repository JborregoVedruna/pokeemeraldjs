import type { Scene } from 'phaser';
import { GbaText } from '../gba/GbaText';

/** Las franjas de la barra, de arriba abajo: [color, dónde empieza, cuánto mide] (graphics/help_system/msg_window.png). */
const STRIPES = [[0x005273, 120, 2], [0x10acde, 122, 1], [0x007bc5, 123, 34], [0x00738b, 157, 1], [0x005273, 158, 2]] as const;
const COLORS = { fg: 0xffffff, shadow: 0x626262 } as const;

/** La barra de abajo que explica la opción marcada de un menú (DrawHelpMessageWindowWithText, help_message.c). */
export class MenuNote {
  private readonly bars: Phaser.GameObjects.Rectangle[];
  private readonly text: GbaText;

  constructor(scene: Scene, depth: number) {
    this.bars = STRIPES.map(([color, y, height]) => scene.add.rectangle(0, y, 240, height, color).setOrigin(0).setDepth(depth).setScrollFactor(0));
    this.text = new GbaText(scene, 2, 125, '', { colors: COLORS, letterSpacing: 1, lineSpacing: 1 }).setDepth(depth + 1).setScrollFactor(0);
    this.show(null);
  }

  /** Lo que dice; `null`, no se ve. */
  show(note: string | null): void {
    for (const bar of this.bars) bar.setVisible(note !== null);
    this.text.setText(note ?? '').setVisible(note !== null);
  }

  /** Quita la barra. */
  destroy(): void {
    for (const bar of this.bars) bar.destroy();
    this.text.destroy();
  }
}
