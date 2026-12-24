import type Phaser from 'phaser';
import type { Direction, DowsingState } from '@pokejs/core';

const FRAME_MS = 1000 / 60;
const STATES: readonly DowsingState[] = ['none', 'slow', 'normal', 'fast', 'faster'];
/** Dibujos por fila: quieto (sur, norte, oeste) y moviéndose (dos por dirección; el este, en espejo). */
const COLUMNS = 9;
const STILL: Readonly<Record<Direction, number>> = { down: 0, up: 1, left: 2, right: 2 };
const WIGGLE: Readonly<Record<Direction, readonly [number, number]>> = { down: [3, 4], up: [5, 6], left: [7, 8], right: [7, 8] };
/** Fotogramas de cada dibujo; despacio solo se mueve hacia un lado (sAnimTable_ORASDowsing). */
const EVERY: Readonly<Record<DowsingState, number>> = { none: 16, slow: 32, normal: 32, fast: 16, faster: 8 };
/** Al lado del objeto, el pitido se repite. */
const BEEP_FRAMES = 70;

/** El Zahorí de Rubí Omega y Zafiro Alfa (oras_dowse.c): la antena que lleva el jugador, que se mueve y cambia de color. */
export class DowsingFx {
  private sprite: Phaser.GameObjects.Sprite | null = null;
  private view: { readonly state: DowsingState; readonly sounds: boolean } | null = null;
  private frames = 0;
  private still = 0;
  private last = { x: 0, y: 0 };
  private readonly update = (): void => this.tick();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly load: (enqueue: () => void) => Promise<void>,
    private readonly player: () => Phaser.GameObjects.Components.Transform & Phaser.GameObjects.Components.Depth & Phaser.GameObjects.GameObject | null | undefined,
    private readonly gender: () => string,
    private readonly beep: () => void,
  ) {}

  /** Enseña la señal con esa fuerza; `null`, la quita. */
  async show(view: { readonly state: DowsingState; readonly sounds: boolean } | null): Promise<void> {
    if (!view) {
      this.view = null;
      this.scene.events.off('update', this.update);
      this.sprite?.destroy();
      this.sprite = null;
      return;
    }
    if (view.state !== this.view?.state) this.still = 0;
    this.view = view;
    const key = `dowsing:${this.gender()}`;
    if (!this.scene.textures.exists(key)) await this.load(() => this.scene.load.spritesheet(key, `field_effects/dowsing_${this.gender()}.png`, { frameWidth: 16, frameHeight: 32 })).catch(() => undefined);
    if (!this.view || this.sprite?.active || !this.scene.textures.exists(key)) return;
    this.sprite = this.scene.add.sprite(0, 0, key, 0).setOrigin(0.5, 1);
    this.scene.events.off('update', this.update).on('update', this.update);
    this.tick();
  }

  /** Un fotograma: sigue al jugador, parpadea y suena. */
  private tick(): void {
    const { sprite, view } = this;
    const player = this.player();
    if (!sprite?.active || !view || !player?.active) return;
    const facing = (player.getData('facing') as Direction | undefined) ?? 'down';
    this.frames += this.scene.game.loop.delta / FRAME_MS;
    const step = Math.floor(this.frames / EVERY[view.state]) % 4;
    const [one, two] = WIGGLE[facing];
    const pose = view.state === 'none' ? STILL[facing] : view.state === 'slow' ? (step < 2 ? STILL[facing] : two) : step % 2 === 0 ? STILL[facing] : step === 1 ? one : two;
    sprite.setFrame(STATES.indexOf(view.state) * COLUMNS + pose).setFlipX(facing === 'right');
    sprite.setPosition(player.x, player.y).setDepth(player.depth + 0.5);
    if (player.x !== this.last.x || player.y !== this.last.y) {
      this.last = { x: player.x, y: player.y };
      this.still = 0;
    } else if (view.sounds && view.state === 'faster' && (this.still += this.scene.game.loop.delta / FRAME_MS) >= BEEP_FRAMES) {
      this.still = 0;
      this.beep();
    }
  }
}
