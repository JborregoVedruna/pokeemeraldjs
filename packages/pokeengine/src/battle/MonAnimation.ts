import Phaser from 'phaser';
import { feature, type BattleCatalog } from '@pokejs/core';
import { REGISTRY_KEYS } from '../constants';
import { everyFrame } from '../menus/screenFx';
import { monPoses, type MonPose } from './monPoses';

/** Pone en marcha las animaciones de `monPoses.ts` sobre los sprites (pokemon.c y pokemon_animation.c). */

/** Lo que el pipeline saca de cada especie (mon_animations.json). */
export interface MonAnimationData {
  readonly species: Readonly<Record<string, SpeciesAnimation>>;
  /** Los tres de cada grupo de espaldas (sBackAnimationIds). */
  readonly backSets: Readonly<Record<string, readonly string[]>>;
  /** Cuál de los tres usa cada naturaleza (gNaturesInfo[].backAnim). */
  readonly natures: Readonly<Record<string, number>>;
}
export interface SpeciesAnimation {
  readonly front?: string;
  /** Fotogramas de espera antes de la de frente. */
  readonly delay?: number;
  /** Los dibujos de la hoja de frente: [dibujo, fotogramas]. */
  readonly frames?: readonly (readonly [number, number])[];
  readonly back?: string;
  /** En la ficha no va en espejo (por ejemplo, con un dibujo asimétrico). */
  readonly noFlip?: boolean;
  /** Lo que cambia con los dibujos de Game Boy Advance. */
  readonly gba?: Pick<SpeciesAnimation, 'front' | 'delay' | 'back' | 'noFlip'>;
}
export const MON_ANIMATIONS_KEY = 'battle:mon_animations';

export interface MonAnimationOptions {
  /** ANIM_* sin el prefijo. */
  readonly id: string | null;
  /** Fotogramas de espera antes de moverse (los dibujos empiezan ya). */
  readonly delay?: number;
  readonly frames?: readonly (readonly [number, number])[];
  /** El dibujo va en espejo (ficha): también sus movimientos. */
  readonly mirrored?: boolean;
}

/**
 * Anima un sprite: suma su desplazamiento al que tenga (así no estorba a otras animaciones) y al acabar, o si se para, lo
 * deja como estaba.
 */
export const animateMon = (scene: Phaser.Scene, sprite: Phaser.GameObjects.Sprite, options: MonAnimationOptions): { stop(): void; done: Promise<void> } => {
  const poses = options.id ? monPoses(options.id) : null;
  const side = options.mirrored ? -1 : 1;
  const size = { x: sprite.scaleX, y: sprite.scaleY };
  const angle = sprite.rotation;
  const timeline = (options.frames ?? []).flatMap(([frame, n]) => Array.from({ length: Math.max(1, n) }, () => frame));
  let dx = 0;
  let dy = 0;
  let hidden = false;
  let moving = !!poses;
  let tint: Phaser.GameObjects.Sprite | null = null;
  const pose = (p: MonPose): void => {
    const x = (p.x ?? 0) * side;
    const y = p.y ?? 0;
    sprite.setPosition(sprite.x + x - dx, sprite.y + y - dy);
    [dx, dy] = [x, y];
    sprite.setScale((size.x * 256) / (p.sx || 256), (size.y * 256) / (p.sy || 256)).setRotation(angle - (side * (p.turn ?? 0) * Math.PI) / 32768);
    if (hidden !== !!p.hidden) sprite.setVisible((hidden = !!p.hidden) === false);
    if (p.blend) {
      tint ??= scene.add.sprite(0, 0, sprite.texture.key).setDepth(sprite.depth);
      tint.setTintFill(p.color ?? 0).setAlpha(p.blend / 16).setFrame(sprite.frame.name).setPosition(sprite.x, sprite.y)
        .setScale(sprite.scaleX, sprite.scaleY).setRotation(sprite.rotation).setFlipX(sprite.flipX).setVisible(sprite.visible);
    } else tint?.setVisible(false);
  };
  let ended = false;
  const reset = (): void => {
    if (ended) return;
    ended = true;
    if (sprite.active) {
      pose({});
      if (timeline.length > 0) sprite.setFrame(0);
    }
    tint?.destroy();
    tint = null;
  };
  const run = everyFrame(scene, (n) => {
    if (!sprite.active) return true;
    if (n < timeline.length) sprite.setFrame(Math.min(timeline[n] ?? 0, sprite.texture.frameTotal - 2));
    else if (n === timeline.length && n > 0) sprite.setFrame(0);
    if (moving && n >= (options.delay ?? 0)) {
      const next = poses!.next();
      if (next.done) {
        moving = false;
        pose({});
      } else pose(next.value);
    }
    return !moving && n >= timeline.length;
  });
  return {
    stop: () => {
      run.stop();
      reset();
    },
    done: run.done.then(reset),
  };
};

/** La animación de una especie (BootScene carga el fichero). */
export const speciesAnimation = (scene: Phaser.Scene, speciesId: string): SpeciesAnimation | undefined => {
  const own = (scene.cache.json.get(MON_ANIMATIONS_KEY) as MonAnimationData | undefined)?.species[speciesId];
  const classic = own?.gba && feature(scene.registry.get(REGISTRY_KEYS.catalog) as BattleCatalog | undefined, 'graphics.gbaSprites');
  return classic ? { ...own, ...own.gba } : own;
};

/** DoMonFrontSpriteAnimation y PokemonSummaryDoMonAnimation: la de frente de una especie, fuera del combate. */
export const animateFront = (scene: Phaser.Scene, sprite: Phaser.GameObjects.Sprite, speciesId: string, mirrored = false): { stop(): void; done: Promise<void> } => {
  const own = speciesAnimation(scene, speciesId);
  return animateMon(scene, sprite, { id: own?.front ?? null, delay: own?.delay ?? 0, frames: own?.frames ?? [], mirrored });
};
