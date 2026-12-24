import type Phaser from 'phaser';
import { framesPerChar } from '../menus/settings';
import { measureText, wrapText } from './GbaFonts';
import type { GbaText } from './GbaText';

const FRAME_MS = 1000 / 60;
const DOWN_ARROW_Y = [0, 1, 2, 1] as const;

/**
 * El texto de una ventana de dos líneas, letra a letra: con A o B se completa y, con la flecha que sube y baja, se pasa a lo
 * siguiente. Lo que no cabe en dos líneas sube de una en una.
 */
export class PagedText {
  private pressed: (() => void) | null = null;
  private hurry = false;
  private readonly bounce: Phaser.Time.TimerEvent;

  constructor(private readonly scene: Phaser.Scene, private readonly text: GbaText, private readonly arrow: Phaser.GameObjects.Image, private readonly width: number) {
    let count = 0;
    this.bounce = scene.time.addEvent({
      delay: FRAME_MS, loop: true,
      callback: () => {
        const dy = DOWN_ARROW_Y[Math.floor(++count / 8) % 4] ?? 0;
        arrow.setCrop(0, dy, 8, 16).setDisplayOrigin(0, dy);
      },
    });
  }

  /** A o B. */
  press(): void {
    if (this.pressed) this.pressed();
    else this.hurry = true;
  }

  /** `perLetter`: fotogramas por letra (por defecto, los de la opción VELOCIDAD DEL TEXTO). */
  async type(full: string, from = 0, perLetter: number = framesPerChar()): Promise<void> {
    this.hurry = perLetter === 0;
    this.arrow.setVisible(false);
    for (let n = from + 1; n <= full.length; n++) {
      this.text.setText(full.slice(0, this.hurry ? full.length : n));
      if (this.hurry) break;
      await new Promise<void>((done) => this.scene.time.delayedCall(perLetter * FRAME_MS, () => done()));
    }
  }

  /** Espera a A o B, con la flecha si se pide. */
  async button(showArrow: boolean): Promise<void> {
    if (showArrow) {
      const lines = this.text.text.split('\n');
      this.arrow.setPosition(this.text.x + measureText('normal', lines[lines.length - 1] ?? ''), this.text.y + (lines.length - 1) * 16).setVisible(true);
    }
    await new Promise<void>((done) => (this.pressed = done));
    this.pressed = null;
    this.arrow.setVisible(false);
  }

  /** Todas las páginas; la última pulsación, sin flecha, es la de cerrar. */
  async pages(pages: readonly string[]): Promise<void> {
    for (const [i, page] of pages.entries()) {
      const lines = wrapText('normal', page, this.width).split('\n');
      const screens = Math.max(1, lines.length - 1);
      for (let k = 0; k < screens; k++) {
        await this.type(lines.slice(k, k + 2).join('\n'), k === 0 ? 0 : (lines[k] ?? '').length + 1);
        await this.button(i < pages.length - 1 || k < screens - 1);
      }
    }
  }

  /** Quita la flecha. */
  destroy(): void {
    this.bounce.remove();
  }
}
