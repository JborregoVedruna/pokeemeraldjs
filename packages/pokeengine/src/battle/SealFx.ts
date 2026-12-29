import { sealDelay, type PlacedSeal, type SealEffects } from '@pokejs/core';
import Phaser from 'phaser';
import { everyFrame } from '../menus/screenFx';

/** Lo que sueltan los sellos de una cápsula al abrirse la Poké Ball (BallSealEffect, battle_anim_ball.c): láminas ya pintadas, un dibujo de cada dos fotogramas. */

const DATA_KEY = 'seals:effects';
const DATA_FILE = 'seals/effects.json';
/** Fotogramas que dura cada dibujo. */
const PACE = 2;

/** Carga lo que se haya pedido, si queda algo por cargar. */
const load = (scene: Phaser.Scene, enqueue: () => void): Promise<void> => {
  enqueue();
  if (scene.load.list.size === 0) return Promise.resolve();
  return new Promise((resolve) => {
    scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
    scene.load.start();
  });
};

/** Carga lo que se ve de unos sellos. Sin los ficheros del juego, `null`. */
export const loadSealEffects = async (scene: Phaser.Scene, seals: readonly PlacedSeal[]): Promise<SealEffects | null> => {
  await load(scene, () => { if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, DATA_FILE); });
  const data = scene.cache.json.get(DATA_KEY) as SealEffects | undefined;
  if (!data) return null;
  await load(scene, () => {
    // Cada lámina, una sola vez aunque haya varios sellos iguales.
    for (const image of new Set(seals.flatMap(({ id }) => data.effects[id]?.image ?? []))) {
      const cell = Object.values(data.effects).find((effect) => effect.image === image)?.cell;
      if (cell && !scene.textures.exists(image)) scene.load.spritesheet(image, image, { frameWidth: cell[0], frameHeight: cell[1] });
    }
  });
  return data;
};

/** Suelta los sellos alrededor de (x, y), el centro de la cápsula. Acaba cuando no queda ninguno. */
export const playSeals = (scene: Phaser.Scene, data: SealEffects, seals: readonly PlacedSeal[], x: number, y: number, depth: number): Promise<void> => {
  const live = seals.flatMap((seal) => {
    const effect = data.effects[seal.id];
    return effect && scene.textures.exists(effect.image) ? [{ seal, effect, from: sealDelay(data, seal), sprite: null as Phaser.GameObjects.Sprite | null }] : [];
  });
  return everyFrame(scene, (age) => {
    let left = 0;
    for (const one of live) {
      const frame = Math.floor((age - one.from) / PACE);
      if (frame < one.effect.frames) left++;
      if (frame < 0) continue;
      // Sale en su sitio de la cápsula, y se quita al acabar.
      const { effect: { origin, cell, frames, image }, seal } = one;
      one.sprite ??= scene.add.sprite(x + seal.x, y + seal.y, image, 0).setOrigin(origin[0] / cell[0], origin[1] / cell[1]).setDepth(depth).setScrollFactor(0);
      one.sprite.setVisible(frame < frames).setFrame(Math.min(frame, frames - 1));
    }
    if (left > 0) return false;
    for (const { sprite } of live) sprite?.destroy();
    return true;
  }).done;
};
