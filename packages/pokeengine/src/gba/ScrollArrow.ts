import Phaser from 'phaser';

export type ArrowDir = 'left' | 'right' | 'up' | 'down';

/**
 * Flecha de desplazamiento del original (AddScrollIndicatorArrowPair, list_menu.c): la imagen de
 * graphics/interface/scroll_indicator.png que oscila 2 px (gSineTable · 2 / 256, avanzando 8 por imagen).
 */
export class ScrollArrow {
  readonly sprite: Phaser.GameObjects.Image;
  private phase = 0;
  private readonly timer: Phaser.Time.TimerEvent;

  constructor(scene: Phaser.Scene, private readonly x: number, private readonly y: number, private readonly dir: ArrowDir, depth: number) {
    this.sprite = scene.add
      .image(x, y, 'gba:scroll_indicator', dir === 'left' || dir === 'right' ? 0 : 1)
      .setFlipX(dir === 'right')
      .setFlipY(dir === 'down')
      .setDepth(depth)
      .setScrollFactor(0);
    // Las de arriba/izquierda empiezan en un sentido y las de abajo/derecha en el contrario (frecuencia ±8).
    const frequency = dir === 'left' || dir === 'up' ? 8 : -8;
    this.timer = scene.time.addEvent({
      delay: 1000 / 60,
      loop: true,
      callback: () => {
        this.phase = (this.phase + frequency + 256) % 256;
        const offset = Math.trunc(Math.sin((this.phase / 256) * Math.PI * 2) * 2);
        if (this.dir === 'left' || this.dir === 'right') this.sprite.setPosition(this.x + offset, this.y);
        else this.sprite.setPosition(this.x, this.y + offset);
      },
    });
  }

  /** La enseña o la esconde. */
  setVisible(visible: boolean): this {
    this.sprite.setVisible(visible);
    return this;
  }

  /** La quita. */
  destroy(): void {
    this.timer.remove();
    this.sprite.destroy();
  }
}
