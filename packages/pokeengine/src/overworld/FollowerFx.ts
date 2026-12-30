import Phaser from 'phaser';
import { FOLLOWER_EMOTIONS, FOLLOWER_EXTRA_EMOTES, type FollowerEmotion, type FollowerExtraEmote } from '@pokejs/core';
import { DEPTH } from '../constants';

const FRAME_MS = 1000 / 60;
const EMOTES = 'field_effects:emotes';
const EXTRA_EMOTES = 'field_effects:emotes_extra';
/** sSpriteAnim_Emotes*: los dos dibujos de cada ánimo y cuánto se ve cada uno. */
const EMOTE_FRAMES = [[0, 30], [1, 25], [0, 30]] as const;

type Load = (enqueue: () => void) => Promise<void>;
type Actor = Phaser.GameObjects.Sprite;

/** Espera ese número de fotogramas. */
const wait = (scene: Phaser.Scene, frames: number): Promise<void> => new Promise((resolve) => scene.time.delayedCall(frames * FRAME_MS, () => resolve()));

/** ¿Es uno de los ánimos del Pokémon que sigue al jugador? */
export const isFollowerEmote = (emote: string): emote is FollowerEmotion | FollowerExtraEmote => ([...FOLLOWER_EMOTIONS, ...FOLLOWER_EXTRA_EMOTES] as readonly string[]).includes(emote);

/** FLDEFF_EMOTE: el bocadillo de su ánimo, que salta sobre su cabeza (SpriteCB_TrainerIcons) y se mueve. */
export const showFollowerEmote = async (scene: Phaser.Scene, load: Load, actor: Actor, emote: FollowerEmotion | FollowerExtraEmote): Promise<void> => {
  // Los de siempre van en una hoja y los que trae cada juego, en otra, con más sitio alrededor.
  const extra = (FOLLOWER_EXTRA_EMOTES as readonly string[]).indexOf(emote);
  const [key, file, size] = extra < 0 ? [EMOTES, 'emotes', 16] as const : [EXTRA_EMOTES, 'emotes_extra', 32] as const;
  await load(() => {
    if (!scene.textures.exists(key)) scene.load.spritesheet(key, `field_effects/${file}.png`, { frameWidth: size, frameHeight: size });
  }).catch(() => undefined);
  if (!scene.textures.exists(key)) return;
  const base = (extra < 0 ? (FOLLOWER_EMOTIONS as readonly string[]).indexOf(emote) : extra) * 2;
  const above = (): number => actor.y - actor.displayHeight / 2 - 16;
  const bubble = scene.add.sprite(actor.x, above(), key, base).setDepth(DEPTH.overhead + 1);
  let offset = 0;
  let velocity = -5;
  const timer = scene.time.addEvent({
    delay: FRAME_MS, loop: true,
    callback: () => {
      offset += velocity;
      velocity = Math.min(0, velocity + 1);
      if (actor.active) bubble.setPosition(actor.x, above() + offset);
    },
  });
  for (const [frame, frames] of EMOTE_FRAMES) {
    bubble.setFrame(base + frame);
    await wait(scene, frames);
  }
  timer.remove(false);
  bubble.destroy();
};

/**
 * MovementAction_ExitPokeball / EnterPokeball: la Ball y el Pokémon en blanco, que se ensancha al salir (o se estrecha al
 * entrar). `fast`: sale en la mitad de tiempo, si el jugador corre.
 */
export const playPokeball = async (scene: Phaser.Scene, load: Load, actor: Actor, phase: 'enter' | 'exit', ball: string, fast: boolean): Promise<void> => {
  const key = `follower_ball:${ball}`;
  await load(() => {
    if (!scene.textures.exists(key)) scene.load.spritesheet(key, `field_effects/follower_balls/${ball}.png`, { frameWidth: 16, frameHeight: 32 });
  }).catch(() => undefined);
  const showBall = async (frames: number, opening: boolean): Promise<void> => {
    actor.setVisible(false);
    if (!scene.textures.exists(key) || !actor.active) return wait(scene, frames);
    const last = Math.min(4, scene.textures.get(key).frameTotal - 2);
    const sprite = scene.add.sprite(actor.x, actor.y, key, opening ? 0 : last).setOrigin(0.5, 1).setDepth(actor.depth);
    for (let i = 0; i < frames; i++) {
      const step = Math.min(last, Math.floor((i * (last + 1)) / frames));
      sprite.setFrame(opening ? step : last - step);
      await wait(scene, 1);
    }
    sprite.destroy();
  };
  const stretch = async (from: number, to: number): Promise<void> => {
    if (!actor.active) return;
    actor.setVisible(true).setTintFill(0xffffff);
    for (let i = 0; i < 4 && actor.active; i++) {
      actor.setScale(from + ((to - from) * i) / 3, 1);
      await wait(scene, 1);
    }
    if (actor.active) actor.clearTint().setScale(1);
  };
  if (phase === 'exit') {
    await showBall(fast ? 5 : 9, true);
    await stretch(0.25, 1);
    if (actor.active) actor.setVisible(true);
    if (!fast) await wait(scene, 3);
    return;
  }
  await wait(scene, 5);
  await stretch(1, 0.25);
  await showBall(7, false);
};

/** UpdateFollowerTransformEffect: se pixela (el mosaico de la GBA), cambia de aspecto a mitad y vuelve. */
export const playTransform = async (scene: Phaser.Scene, actor: Actor, texture: string): Promise<void> => {
  const mosaic = actor.preFX?.addPixelate(0) ?? null;
  for (let f = 0; f < 16 && actor.active; f++) {
    if (mosaic) mosaic.amount = (f < 8 ? f >> 1 : (16 - f) >> 1) / 2;
    if (f === 8 && scene.textures.exists(texture)) actor.setTexture(texture, Number(actor.frame.name) || 0);
    await wait(scene, 1);
  }
  if (mosaic && actor.active) actor.preFX?.remove(mosaic);
};
