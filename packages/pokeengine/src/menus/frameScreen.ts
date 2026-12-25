import type Phaser from 'phaser';
import type { PadButton } from '../input/VirtualPad';
import { GbaText, type GbaTextStyle } from '../gba/GbaText';
import { everyFrame } from './screenFx';
import { destroyAll, type MenuContext } from './ui';

/** Piezas de las pantallas que se dibujan fotograma a fotograma (la Pokédex, el POKéNAV…). */

/** gSineTable: seno de 256 pasos por vuelta, de -256 a 256. */
export const sine = (angle: number): number => Math.round(Math.sin((angle * Math.PI) / 128) * 256);

/** Los objetos de una pantalla, que se destruyen juntos. */
export class Layer {
  private readonly objects: { destroy(): void }[] = [];
  /** `prefix`: el de sus texturas ("pokedex", "pokenav"…); `textDepth`: la capa de sus textos. */
  constructor(readonly scene: Phaser.Scene, private readonly prefix: string, private readonly textDepth: number) {}

  /** Apunta un dibujo para quitarlo con la capa. */
  keep<T extends { destroy(): void }>(o: T): T {
    this.objects.push(o);
    return o;
  }
  /** Una de sus imágenes, por su centro (los sprites) o por su esquina (los fondos: `origin` 0). */
  image(name: string, x: number, y: number, depth: number, origin = 0.5): Phaser.GameObjects.Image {
    return this.keep(this.scene.add.image(x, y, `${this.prefix}:${name}`).setOrigin(origin).setDepth(depth).setScrollFactor(0));
  }
  /** Escribe un texto en la capa; sin decir la profundidad, encima de los dibujos. */
  text(value: string, x: number, y: number, style: GbaTextStyle, depth: number = this.textDepth): GbaText {
    return this.keep(new GbaText(this.scene, x, y, value, style).setDepth(depth).setScrollFactor(0));
  }
  /** Quita todo lo de la capa. */
  destroy(): void {
    destroyAll(this.objects);
    this.objects.length = 0;
  }
}

/** Los botones de una pantalla que se dibuja fotograma a fotograma: hay que llamar a `tick` en cada uno. */
export class Buttons {
  private readonly queued: PadButton[] = [];
  private pressed: PadButton | null = null;
  private readonly heldFor = new Map<PadButton, number>();
  private stopped = false;
  /** Por qué ya no hay botones (alguien ha cerrado la pantalla desde fuera). */
  failure: unknown = null;

  constructor(private readonly ctx: MenuContext) {
    this.listen().catch((error: unknown) => {
      this.failure = error;
    });
  }
  /** Va guardando los botones que se pulsan. */
  private async listen(): Promise<void> {
    while (!this.stopped) this.queued.push(await this.ctx.input.next());
  }
  /** Un fotograma: el botón recién pulsado y cuánto llevan las direcciones. */
  tick(): void {
    this.pressed = this.queued.shift() ?? null;
    for (const b of ['up', 'down', 'left', 'right'] as const) this.heldFor.set(b, this.held(b) ? (this.heldFor.get(b) ?? 0) + 1 : 0);
  }
  /** JOY_NEW */
  new(...buttons: PadButton[]): boolean {
    return this.pressed !== null && buttons.includes(this.pressed);
  }
  /** JOY_HELD */
  held(button: PadButton): boolean {
    return this.pressed === button || (this.ctx.held?.(button) ?? false);
  }
  /** JOY_REPEAT: al pulsar y, tras `delay` fotogramas, cada `every` (gKeyRepeatStartDelay y …ContinueDelay). */
  repeat(button: 'up' | 'down' | 'left' | 'right', delay = 40, every = 5): boolean {
    const n = this.heldFor.get(button) ?? 0;
    return this.new(button) || (n > delay && (n - delay - 1) % every === 0);
  }
  /** Olvida lo pulsado mientras no se atendía. */
  flush(): void {
    this.queued.length = 0;
    this.pressed = null;
  }
  /** Deja de escuchar. */
  stop(): void {
    this.stopped = true;
    this.ctx.input.cancel();
  }
}

/** Una pantalla fotograma a fotograma hasta que `step` devuelva algo. */
export const runFrames = async <T>(ctx: MenuContext, step: (buttons: Buttons, frame: number) => T | undefined): Promise<T> => {
  const buttons = new Buttons(ctx);
  let result: T | undefined;
  await everyFrame(ctx.scene, (f) => {
    buttons.tick();
    result = buttons.failure ? undefined : step(buttons, f);
    return result !== undefined || buttons.failure !== null;
  }).done;
  buttons.stop();
  if (buttons.failure) throw buttons.failure;
  return result as T;
};
