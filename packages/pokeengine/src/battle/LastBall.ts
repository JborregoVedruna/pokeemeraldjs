import Phaser from 'phaser';
import type { PadButton } from '../input/VirtualPad';

/** Lo último que se lanzó y lo que enseña la ventana (gLastThrownBall, gBallToDisplay): duran entre combates. */
const memory: { thrown: string | null; shown: string | null } = { thrown: null, shown: null };

/** Recuerda la última bola lanzada. */
export const rememberThrownBall = (ballId: string): void => {
  memory.thrown = ballId;
  memory.shown = ballId;
};

const HIDDEN_X = -14;
const SHOWN_X = 14;

export interface LastBallOptions {
  readonly balls: readonly string[];
  readonly double: boolean;
  readonly depth: number;
  held(): boolean;
  sound(): void;
  icon(ballId: string): Promise<string | null>;
  /** Se suelta R: a lanzarla. */
  throwBall(ballId: string): void;
}

/**
 * La última Poké Ball (B_LAST_USED_BALL, B_LAST_USED_BALL_CYCLE): una ventana a la izquierda del menú de acciones con la
 * bola. Se lanza al soltar R; con R pulsado, la cruceta cambia de bola (y al soltarla ya no se lanza) y B lo deja.
 */
export class LastBall {
  private readonly window: Phaser.GameObjects.Image;
  private image: Phaser.GameObjects.Image | null = null;
  private readonly timer: Phaser.Time.TimerEvent;
  private readonly y: number;
  private pressed = false;
  private swapped = false;
  private leaving = false;
  /** Bote al cambiar de bola: sube y baja 2 píxeles, uno cada 4 fotogramas. */
  private bounce = 0;

  /** Saca la ventana de la última bola; `null` si no quedan. */
  static create(scene: Phaser.Scene, options: LastBallOptions): LastBall | null {
    const { balls } = options;
    if (balls.length === 0) return null;
    if (!memory.thrown || !balls.includes(memory.thrown) || !memory.shown || !balls.includes(memory.shown)) memory.shown = memory.shown && memory.thrown && balls.includes(memory.shown) ? memory.shown : balls[0]!;
    return new LastBall(scene, options);
  }

  private constructor(private readonly scene: Phaser.Scene, private readonly options: LastBallOptions) {
    // LAST_USED_BALL_Y: 68, o 78 en dobles; la ventana, 8 píxeles más arriba.
    this.y = options.double ? 78 : 68;
    this.window = scene.add.image(HIDDEN_X, this.y - 8, 'battle:last_ball_window').setDepth(options.depth);
    void this.drawBall();
    this.timer = scene.time.addEvent({ delay: 1000 / 60, loop: true, callback: () => this.step() });
  }

  /** Dibuja la bola que toca. */
  private async drawBall(): Promise<void> {
    const id = memory.shown;
    const key = id ? await this.options.icon(id) : null;
    if (!key || !this.window.active || id !== memory.shown) return;
    this.image?.destroy();
    // El icono de 24×24 va en la esquina de un sprite de 32×32.
    this.image = this.scene.add.image(this.window.x - 4, this.y - 4, key).setDepth(this.options.depth + 1);
  }

  /** Un fotograma de su entrada o de su salida. */
  private step(): void {
    const { window } = this;
    if (this.leaving ? window.x > HIDDEN_X : window.x < SHOWN_X) window.x += this.leaving ? -1 : 1;
    else if (this.leaving) {
      this.destroy();
      return;
    }
    if (this.bounce > 0) this.bounce--;
    const lift = this.bounce === 0 ? 0 : this.bounce > 8 ? Math.ceil((16 - this.bounce) / 4) : Math.ceil(this.bounce / 4);
    this.image?.setPosition(window.x - 4, this.y - 4 - lift);
    if (!this.pressed || this.options.held()) return;
    this.pressed = false;
    window.setTexture('battle:last_ball_window');
    if (this.swapped || !memory.shown) {
      this.swapped = false;
      return;
    }
    this.options.sound();
    this.options.throwBall(memory.shown);
  }

  /** Botones del menú de acciones; devuelve si se los ha quedado. */
  handle(button: PadButton): boolean {
    if (this.leaving) return false;
    if (!this.pressed) {
      if (button !== 'r') return false;
      this.pressed = true;
      this.swapped = false;
      this.window.setTexture('battle:last_ball_window_arrows');
      return true;
    }
    if (button === 'b') {
      this.pressed = false;
      this.window.setTexture('battle:last_ball_window');
      return true;
    }
    const step = button === 'down' || button === 'right' ? 1 : button === 'up' || button === 'left' ? -1 : 0;
    if (step !== 0) {
      const { balls } = this.options;
      const at = Math.max(0, balls.indexOf(memory.shown ?? ''));
      memory.shown = balls[(at + step + balls.length) % balls.length] ?? memory.shown;
      this.swapped = true;
      this.bounce = 16;
      this.options.sound();
      void this.drawBall();
    }
    return true;
  }

  /** Se va por la izquierda. */
  hide(): void {
    this.leaving = true;
    this.pressed = false;
  }

  /** La quita. */
  destroy(): void {
    this.timer.remove(false);
    this.window.destroy();
    this.image?.destroy();
  }
}
