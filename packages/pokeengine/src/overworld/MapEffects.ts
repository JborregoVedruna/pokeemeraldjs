import Phaser from 'phaser';
import { drawScene3D, type IAudioPort, type MapEffect, type MapStage, type Pixels, type Scene3D } from '@pokejs/core';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { everyFrame } from '../menus/screenFx';
import { pixelsOf } from './FilmScreen';

/** Van encima del mapa y de la gente, y debajo de los mensajes. */
const EFFECT_DEPTH = DEPTH.ui - 2;

/** Lo que necesitan de la escena del mapa. */
export interface MapEffectsHost {
  readonly scene: Phaser.Scene;
  audio(): IAudioPort | null;
  loadOnce(enqueue: () => void): Promise<void>;
  /** Los pies del jugador o de alguien del mapa, en puntos. */
  feet(object?: number): { readonly x: number; readonly y: number };
}

/** Un efecto puesto: cómo se quita. */
interface Shown {
  stop(): void;
}

/** Pinta en `context` un dibujo que se repite por los lados, corrido hasta `x`, `y`. */
export const tile = (context: Pick<CanvasRenderingContext2D, 'drawImage'>, image: CanvasImageSource, from: { readonly x: number; readonly y: number; readonly size: number }, x: number, y: number): void => {
  const { size } = from;
  // Empieza fuera de la pantalla, arriba a la izquierda, y sigue hasta taparla.
  const start = (v: number): number => (((v % size) + size) % size) - size;
  for (let top = start(y); top < SCREEN_HEIGHT; top += size) for (let left = start(x); left < SCREEN_WIDTH; left += size) context.drawImage(image, from.x, from.y, size, size, left, top, size, size);
};

/** Lo que se ve encima del mapa durante una escena: cosas en 3D en su sitio y capas de dibujos que tapan la pantalla. */
export class MapEffects {
  private readonly shown = new Map<string, Shown>();
  private made = 0;

  constructor(private readonly host: MapEffectsHost, private readonly stage: MapStage) {
    // Al salir del mapa no queda ninguno.
    host.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.hide());
  }

  /** Pone un efecto en su sitio (`object`: sobre quién, si es de los que van sobre alguien). Termina cuando se acaba o, si se repite o sigue otro, en cuanto se ve. */
  async show(index: number, object?: number): Promise<void> {
    const effect = this.stage.effects[index];
    if (!effect || !(await this.load(effect.scene))) return;
    this.hide(effect.slot);
    const done = effect.overlay ? this.drift(effect) : this.play(effect, object);
    if (!effect.loop && effect.next === undefined) await done;
  }

  /** Quita el efecto de ese sitio o, sin decir cuál, todos. */
  hide(slot?: string): void {
    for (const [key, effect] of [...this.shown]) if (slot === undefined || key === slot) {
      this.shown.delete(key);
      effect.stop();
    }
  }

  /** Quita el que esté en el sitio de ese efecto; si no hay ninguno con ese número, todos. */
  hideLike(index: number): void {
    this.hide(this.stage.effects[index]?.slot);
  }

  /** Carga los ficheros de un efecto. Dice si están. */
  private async load(name: string): Promise<boolean> {
    const { scene } = this.host;
    const key = `film:${name}`;
    await this.host.loadOnce(() => {
      if (!scene.cache.json.exists(key)) scene.load.json(key, `films/${name}.json`);
      if (!scene.textures.exists(key)) scene.load.image(key, `films/${name}.png`);
    }).catch(() => undefined);
    return scene.cache.json.exists(key) && scene.textures.exists(key);
  }

  /** Un lienzo del tamaño de la pantalla, y las imágenes que lo enseñan. */
  private canvas(spots: readonly { readonly x: number; readonly y: number }[], fixed: boolean): { readonly texture: Phaser.Textures.CanvasTexture; readonly images: Phaser.GameObjects.Image[]; readonly key: string } {
    const { scene } = this.host;
    const key = `mapeffect:${this.made++}`;
    const texture = scene.textures.createCanvas(key, SCREEN_WIDTH, SCREEN_HEIGHT) as Phaser.Textures.CanvasTexture;
    const images = spots.map(({ x, y }) => scene.add.image(x, y, key).setDepth(EFFECT_DEPTH).setScrollFactor(fixed ? 0 : 1));
    return { texture, images, key };
  }

  /** Lo ejecuta fotograma a fotograma en su sitio, y lo recoge al acabar o al quitarlo. */
  private async run(effect: MapEffect, made: ReturnType<MapEffects['canvas']>, step: (age: number) => boolean): Promise<void> {
    let over = false;
    const loop = everyFrame(this.host.scene, (age) => {
      for (const { id, frame } of effect.sounds ?? []) if (frame === age) this.host.audio()?.playSound(id);
      return step(age);
    });
    const shown: Shown = { stop: () => {
      if (over) return;
      over = true;
      loop.stop();
      made.images.forEach((image) => image.destroy());
      this.host.scene.textures.remove(made.key);
    } };
    this.shown.set(effect.slot, shown);
    await loop.done;
    // Si no lo ha quitado nadie, deja su sitio al que sigue.
    if (over) return;
    this.hide(effect.slot);
    if (effect.next !== undefined) await this.show(effect.next);
  }

  /** Una escena en 3D, vista desde la cámara del mapa. */
  private play(effect: MapEffect, object?: number): Promise<void> {
    const { scene } = this.host;
    const world = scene.cache.json.get(`film:${effect.scene}`) as Scene3D;
    const atlas = pixelsOf(scene.textures.get(`film:${effect.scene}`).getSourceImage() as HTMLImageElement);
    const feet = this.host.feet(effect.onObject ? object : undefined);
    const made = this.canvas(effect.spots.map(([x, y]) => ({ x: feet.x + x, y: feet.y + y })), false);
    const screen: Pixels & ImageData = made.texture.context.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
    return this.run(effect, made, (age) => {
      if (!effect.loop && age >= world.frames) return true;
      screen.data.fill(0);
      drawScene3D(screen, world, atlas, this.stage.camera, age % world.frames);
      made.texture.context.putImageData(screen, 0, 0);
      made.texture.refresh();
      return false;
    });
  }

  /** Unas capas de dibujos que pasan por toda la pantalla. */
  private drift(effect: MapEffect): Promise<void> {
    const { drawings, ticks, layers } = effect.overlay as NonNullable<MapEffect['overlay']>;
    const image = this.host.scene.textures.get(`film:${effect.scene}`).getSourceImage() as HTMLImageElement;
    const size = image.width / drawings;
    const made = this.canvas([{ x: SCREEN_WIDTH / 2, y: SCREEN_HEIGHT / 2 }], true);
    return this.run(effect, made, (age) => {
      made.texture.context.clearRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
      const x = (Math.floor(age / ticks) % drawings) * size;
      // La primera capa va encima de las demás.
      [...layers.entries()].reverse().forEach(([i, by]) => tile(made.texture.context, image, { x, y: i * size, size }, by.x * age, by.y * age));
      made.texture.refresh();
      return false;
    });
  }
}
