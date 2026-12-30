import type { ParticleSheet } from '@pokejs/core';
import Phaser from 'phaser';
import { everyFrame } from '../menus/screenFx';

/** Las partículas que sueltan los guiones sobre el mapa (las salas del Frente Batalla de HeartGold): láminas ya pintadas, un dibujo de cada dos fotogramas. */

const DATA_KEY = 'particles:sheets';
const DATA_FILE = 'particles/sheets.json';
/** Fotogramas que dura cada dibujo. */
const PACE = 2;
/** Por encima del mapa y su gente, y por debajo de los cuadros de texto. */
const DEPTH = 900_000;

/** Unas partículas a la vista. */
interface Live {
  /** De qué grupo son, para quitarlas a la vez. */
  readonly group: string;
  /** Si acaban solas: por las otras no se espera. */
  readonly ends: boolean;
  readonly done: Promise<void>;
  stop(): void;
}

/** Carga lo que se haya pedido, si queda algo por cargar. */
const load = (scene: Phaser.Scene, enqueue: () => void): Promise<void> => {
  enqueue();
  if (scene.load.list.size === 0) return Promise.resolve();
  return new Promise((resolve) => {
    scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
    scene.load.start();
  });
};

/** Suelta, espera y quita las partículas de una escena. */
export class ParticleFx {
  private readonly live = new Set<Live>();

  /** `scene`: la del mapa. */
  constructor(private readonly scene: Phaser.Scene) {}

  /** Suelta las del grupo y el emisor indicados en el centro de la pantalla (en espejo si se pide). Acaba en cuanto empiezan a verse; sin sus ficheros, no hace nada. */
  async play(group: string, emitter: string, mirrored = false): Promise<void> {
    const { scene } = this;
    await load(scene, () => { if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, DATA_FILE); });
    const sheet = (scene.cache.json.get(DATA_KEY) as Readonly<Record<string, ParticleSheet>> | undefined)?.[`${group}_${emitter}`];
    if (!sheet) return;
    await load(scene, () => {
      if (!scene.textures.exists(sheet.image)) scene.load.spritesheet(sheet.image, sheet.image, { frameWidth: sheet.cell[0], frameHeight: sheet.cell[1] });
    });
    if (scene.textures.exists(sheet.image)) this.start(group, sheet, mirrored);
  }

  /** Las pone a andar. */
  private start(group: string, sheet: ParticleSheet, mirrored: boolean): void {
    const { width, height } = this.scene.scale;
    const { image, cell, origin, frames, again } = sheet;
    // Las que no paran salen por oleadas, que se pisan: hacen falta tantas como quepan a la vez.
    const waves = again ? Math.ceil((frames * PACE) / again) : 1;
    const sprites = Array.from({ length: waves }, () =>
      this.scene.add.sprite(width / 2, height / 2, image, 0).setOrigin((mirrored ? cell[0] - origin[0] : origin[0]) / cell[0], origin[1] / cell[1]).setFlipX(mirrored).setDepth(DEPTH).setScrollFactor(0).setVisible(false));
    const run = everyFrame(this.scene, (age) => {
      sprites.forEach((sprite, i) => {
        // Cada oleada sale a su hora y, al acabar, espera a que le vuelva a tocar.
        const since = age - i * (again ?? 0);
        const frame = Math.floor((again ? since % (waves * again) : since) / PACE);
        sprite.setVisible(since >= 0 && frame < frames);
        if (sprite.visible) sprite.setFrame(frame);
      });
      return !again && age >= frames * PACE;
    });
    const one: Live = { group, ends: !again, stop: run.stop, done: run.done.then(() => {
      sprites.forEach((sprite) => sprite.destroy());
      this.live.delete(one);
    }) };
    this.live.add(one);
  }

  /** Espera a que no quede ninguna de las que acaban solas. */
  async finished(): Promise<void> {
    await Promise.all([...this.live].filter(({ ends }) => ends).map(({ done }) => done));
  }

  /** Quita las de un grupo. */
  async clear(group: string): Promise<void> {
    const gone = [...this.live].filter((one) => one.group === group);
    for (const one of gone) one.stop();
    await Promise.all(gone.map(({ done }) => done));
  }
}
