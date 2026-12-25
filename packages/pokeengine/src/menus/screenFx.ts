import Phaser from 'phaser';
import type { PadButton } from '../input/VirtualPad';
import { MENU_DEPTH, textureKey, type MenuContext } from './ui';

/**
 * Utilidades de las pantallas a pantalla completa (título, presentaciones, películas): tiempo en
 * fotogramas de 60 fps como el original, fundidos e imágenes. Son del motor: las usan sus pantallas y
 * las de cada juego (p. ej. la película de introducción de `emerald/`).
 */

export const FRAME_MS = 1000 / 60;
export const BLACK = 0x000000;
export const WHITE = 0xffffff;
/** Capa del fundido de pantalla (por encima de todo lo de estas pantallas). */
const FADE_DEPTH = MENU_DEPTH + 400;

export type Disposable = { destroy(): void };

/** [r, g, b] de 8 bits a color de Phaser. */
export const rgb = ([r, g, b]: readonly [number, number, number]): number => (r << 16) | (g << 8) | b;

/** Espera ese número de fotogramas. */
export const wait = (scene: Phaser.Scene, frames: number): Promise<void> =>
  new Promise((resolve) => scene.time.delayedCall(frames * FRAME_MS, () => resolve()));

/** Espera `frames` o hasta que se pulse uno de `accept`; true si se pulsó. */
export const waitOrPress = async (ctx: MenuContext, frames: number, accept: readonly PadButton[]): Promise<boolean> => {
  let timer: Phaser.Time.TimerEvent | null = null;
  const timeout = new Promise<false>((resolve) => {
    timer = ctx.scene.time.delayedCall(frames * FRAME_MS, () => resolve(false));
  });
  const pressed = ctx.input.next(accept).then(() => true as const);
  const result = await Promise.race([timeout, pressed]);
  if (result) (timer as Phaser.Time.TimerEvent | null)?.remove();
  else ctx.input.cancel();
  return result;
};

/** Ejecuta `step` una vez por fotograma (60 fps) hasta que devuelva true. */
export const everyFrame = (scene: Phaser.Scene, step: (frame: number) => boolean | void): { stop(): void; done: Promise<void> } => {
  let acc = 0;
  let n = 0;
  let finish: () => void = () => undefined;
  const done = new Promise<void>((resolve) => (finish = resolve));
  const onUpdate = (_t: number, delta: number): void => {
    acc += delta;
    while (acc >= FRAME_MS) {
      acc -= FRAME_MS;
      if (step(n++) === true) {
        stop();
        return;
      }
    }
  };
  const stop = (): void => {
    scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
    finish();
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
  return { stop, done };
};

/** Un cambio gradual, como promesa. */
export const tween = (scene: Phaser.Scene, config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> =>
  new Promise((resolve) => scene.tweens.add({ ...config, onComplete: () => resolve() }));

/** Fundido de toda la pantalla (BeginNormalPaletteFade): de `from` a `to` (0 = nada, 1 = color lleno). */
export class ScreenFade {
  private readonly rect: Phaser.GameObjects.Rectangle;
  constructor(private readonly scene: Phaser.Scene, color: number, alpha: number) {
    this.rect = scene.add.rectangle(0, 0, 240, 160, color, 1).setOrigin(0).setScrollFactor(0).setDepth(FADE_DEPTH).setAlpha(alpha);
  }
  /** Funde a ese color y esa opacidad. Sin decirlo, en 16 fotogramas. */
  to(color: number, alpha: number, frames = 16): Promise<void> {
    this.rect.setFillStyle(color, 1);
    return tween(this.scene, { targets: this.rect, alpha, duration: frames * FRAME_MS });
  }
  /** Lo pone de golpe. */
  set(color: number, alpha: number): void {
    this.rect.setFillStyle(color, 1).setAlpha(alpha);
  }
  /** Lo cambia de capa. */
  setDepth(depth: number): void {
    this.rect.setDepth(depth);
  }
  /** Lo quita. */
  destroy(): void {
    this.rect.destroy();
  }
}

/**
 * El telón negro con el que se pasa de una pantalla a otra (ItemMenu_StartFadeToExitCallback): se cierra sobre lo que hay, se queda detrás
 * mientras está la otra y se abre sobre lo de antes, dibujado de nuevo.
 */
export class Curtain {
  private readonly fade: ScreenFade;
  /** @param closed Ya está cerrado: lo que se dibuje saldrá desde el negro. */
  constructor(ctx: MenuContext, closed = false) {
    this.fade = new ScreenFade(ctx.scene, BLACK, closed ? 1 : 0);
  }
  /** Todo se va a negro. */
  close(): Promise<void> {
    this.front();
    return this.fade.to(BLACK, 1);
  }
  /** Se pone detrás de la pantalla que se abre. */
  back(): void {
    this.fade.setDepth(MENU_DEPTH - 1);
  }
  /** Tapa lo que se está volviendo a dibujar. */
  front(): void {
    this.fade.setDepth(FADE_DEPTH);
  }
  /** Se abre y se quita. */
  async open(): Promise<void> {
    this.front();
    await this.fade.to(BLACK, 0);
    this.destroy();
  }
  /** Lo quita sin más. */
  destroy(): void {
    this.fade.destroy();
  }
}

/** La pantalla a oscuras salvo un trozo: para señalar algo mientras se explica. */
export class Dimmer {
  private shades: Phaser.GameObjects.Rectangle[] = [];
  private amount = 0;
  constructor(private readonly scene: Phaser.Scene) {}
  /** La oscurece tanto (de 0 a 1), menos lo que haya en `light`. */
  set(amount: number, light?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }): void {
    this.clear();
    const { x, y, width, height } = light ?? { x: 0, y: 0, width: 0, height: 0 };
    const around: readonly (readonly [number, number, number, number])[] = light
      ? [[0, 0, 240, y], [0, y, x, height], [x + width, y, 240 - x - width, height], [0, y + height, 240, 160 - y - height]]
      : [[0, 0, 240, 160]];
    for (const [left, top, w, h] of around.filter(([, , w, h]) => w > 0 && h > 0)) {
      const shade = this.scene.add.rectangle(left, top, w, h, BLACK).setOrigin(0).setScrollFactor(0).setDepth(FADE_DEPTH - 1).setAlpha(this.amount);
      this.shades.push(shade);
      if (this.amount !== amount) this.scene.tweens.add({ targets: shade, alpha: amount, duration: 16 * FRAME_MS });
    }
    this.amount = amount;
  }
  /** Quita la sombra. */
  clear(): void {
    for (const s of this.shades.splice(0)) s.destroy();
  }
}

/** Lo que gira en cada fotograma, en 256 partes de vuelta: AFFINEANIMCMD_FRAME(0, 0, ±2, n). */
const WOBBLE = [...Array<number>(2).fill(-2), ...Array<number>(4).fill(2), ...Array<number>(4).fill(-2), ...Array<number>(2).fill(2)];

/** Un dibujo que se balancea (ShakeBagSprite, SpriteCB_ShakePokeblockCase): pedirlo otra vez mientras se mueve no lo reinicia. */
export class Wobble {
  private running: { stop(): void } | null = null;
  constructor(private readonly scene: Phaser.Scene, private readonly sprite: Phaser.GameObjects.Image) {}
  /** Lo balancea una vez. */
  start(): void {
    if (this.running) return;
    let angle = 0;
    this.running = everyFrame(this.scene, (f) => {
      angle += WOBBLE[f] ?? 0;
      this.sprite.setRotation((-angle * Math.PI * 2) / 256);
      if (f < WOBBLE.length) return false;
      this.sprite.setRotation(0);
      this.running = null;
      return true;
    });
  }
  /** Lo deja como esté: su dibujo se va a quitar. */
  stop(): void {
    this.running?.stop();
    this.running = null;
  }
}

/** Carga (una vez) las imágenes de `paths`. */
export const loadImages = (ctx: MenuContext, paths: readonly string[]): Promise<void> =>
  ctx.load(() => {
    for (const p of paths) if (!ctx.scene.textures.exists(textureKey(p))) ctx.scene.load.image(textureKey(p), ctx.asset(p));
  });

/** Imagen fija en pantalla con el origen arriba a la izquierda. */
export const image = (ctx: MenuContext, path: string, x: number, y: number, depth: number): Phaser.GameObjects.Image =>
  ctx.scene.add.image(x, y, textureKey(path)).setOrigin(0).setScrollFactor(0).setDepth(depth);

/** Lista de objetos que se destruyen juntos al cerrar una pantalla. */
export const disposables = (): { readonly add: <T extends Disposable>(o: T) => T; readonly all: Disposable[] } => {
  const all: Disposable[] = [];
  return {
    all,
    add: <T extends Disposable>(o: T): T => {
      all.push(o);
      return o;
    },
  };
};
