import type Phaser from 'phaser';
import type { GimmickKind } from '@pokejs/core';

/** Texturas del botón de cada mecánica (battle/gimmick_<id>_{off,on}.png del data-pipeline). */
export const GIMMICK_IMAGES = (['mega', 'z_move', 'ultra_burst', 'dynamax', 'tera'] as const).flatMap((k) => [`gimmick_${k}_off`, `gimmick_${k}_on`]);

/**
 * El botón de la mecánica en el menú de movimientos (CreateGimmickTriggerSprite y SpriteCb_GimmickTrigger de
 * battle_gimmick.c): sale de detrás del recuadro de PS del que elige, un píxel por fotograma, de x-15 a x-30; START lo
 * enciende o lo apaga y al cerrar el menú vuelve a esconderse.
 */
export class GimmickTrigger {
  private readonly image: Phaser.GameObjects.Image;
  private readonly timer: Phaser.Time.TimerEvent;
  private hiding = false;

  /** `center`: el centro del recuadro de PS; `drop`: lo que baja (10 en individuales, 4 en dobles). */
  constructor(scene: Phaser.Scene, private readonly kind: GimmickKind, private readonly center: { x: number; y: number }, drop: number, depth: number) {
    this.image = scene.add.image(center.x - 15, center.y + drop, `battle:gimmick_${kind}_off`).setDepth(depth);
    this.timer = scene.time.addEvent({ delay: 1000 / 60, loop: true, callback: () => this.step() });
  }

  /** Lo enciende o lo apaga. */
  setOn(on: boolean): void {
    this.image.setTexture(`battle:gimmick_${this.kind}_${on ? 'on' : 'off'}`);
  }

  /** TryChangeZTrigger: el movimiento Z solo enseña el botón en los movimientos que lo tienen. */
  setShown(shown: boolean): void {
    this.hiding = !shown;
  }

  /** Lo quita. */
  destroy(): void {
    this.timer.remove(false);
    this.image.destroy();
  }

  /** Un fotograma de su entrada o de su salida. */
  private step(): void {
    const target = this.center.x - (this.hiding ? 15 : 30);
    if (this.image.x !== target) this.image.x += Math.sign(target - this.image.x);
    this.image.setVisible(!(this.hiding && this.image.x === target));
  }
}
