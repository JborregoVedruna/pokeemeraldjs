import Phaser from 'phaser';

/** data/battle_anims.json (pipeline: battle_anim_scripts.s). */
export interface BattleAnimData {
  readonly tags: Readonly<Record<string, { readonly file: string; readonly w: number; readonly h: number }>>;
  readonly moves: Readonly<Record<string, {
    readonly sprites: readonly { readonly tag: string; readonly on: 'attacker' | 'target' }[];
    readonly sounds: readonly string[];
    readonly lunge: boolean;
    readonly shake: boolean;
  }>>;
  /** Animaciones generales (B_ANIM_*): Megaevolución, regresión primigenia… */
  readonly general?: BattleAnimData['moves'];
}

export const BATTLE_ANIMS_KEY = 'battle:anims';
const tagKey = (tag: string): string => `battle_anim:${tag}`;

export interface MoveAnimationTarget {
  readonly scene: Phaser.Scene;
  /** Sprite y centro de cada combatiente. */
  readonly user: Phaser.GameObjects.Sprite | null;
  readonly target: Phaser.GameObjects.Sprite | null;
  /** Lado del atacante (para hacia dónde se lanza). */
  readonly userSide: 'player' | 'opponent';
  /** Movimiento de contacto o físico: golpe en el objetivo en vez de proyectil. */
  readonly contact: boolean;
  /** Movimiento de estado sobre sí mismo (o sin objetivo). */
  readonly self: boolean;
  /** `pan`: -64 el lado del jugador, 63 el del rival. */
  readonly playSound: (id: string, pan: number) => void;
  readonly tween: (config: Phaser.Types.Tweens.TweenBuilderConfig) => Promise<void>;
  readonly wait: (ms: number) => Promise<void>;
  readonly depth: number;
}

/** Carga los gráficos que usa una animación (una vez). */
export const loadMoveAnimation = async (scene: Phaser.Scene, data: BattleAnimData, move: string | BattleAnimData['moves'][string]): Promise<void> => {
  const anim = typeof move === 'string' ? data.moves[move] : move;
  if (!anim) return;
  let pending = 0;
  for (const s of anim.sprites) {
    const tag = data.tags[s.tag];
    if (!tag || scene.textures.exists(tagKey(s.tag))) continue;
    scene.load.spritesheet(tagKey(s.tag), tag.file, { frameWidth: tag.w, frameHeight: tag.h });
    pending++;
  }
  if (pending === 0) return;
  await new Promise<void>((resolve) => {
    scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
    scene.load.start();
  });
};

/**
 * Animación de un movimiento (ESCENA DE COMBATE activada). No interpreta los scripts del original (cada uno tiene su
 * código en C): usa lo que el pipeline sacó del script de cada movimiento —sus sprites (ANIM_TAG_*), sus efectos de
 * sonido y si el atacante se lanza o el objetivo tiembla— y los mueve de forma genérica: los golpes aparecen sobre el
 * objetivo, lo demás viaja del atacante al objetivo y los de estado salen sobre quien los usa.
 */
export const playMoveAnimation = async (anim: BattleAnimData['moves'][string] | undefined, t: MoveAnimationTarget): Promise<void> => {
  if (!anim) return;
  const { scene, user, target } = t;
  const sounds = [...anim.sounds];
  const nextSound = (): void => {
    const id = sounds.shift();
    // El primero suena del lado de quien ataca; los demás, del que recibe.
    const own = t.self || sounds.length + 1 === anim.sounds.length;
    if (id) t.playSound(id, (t.userSide === 'player') === own ? -64 : 63);
  };
  if (anim.lunge && user) {
    nextSound();
    const dx = t.userSide === 'player' ? 12 : -12;
    await t.tween({ targets: user, x: user.x + dx, duration: 100, yoyo: true });
  }
  for (const s of anim.sprites) {
    const key = tagKey(s.tag);
    if (!scene.textures.exists(key)) continue;
    nextSound();
    const from = user;
    const to = t.self ? user : target;
    if (!to) continue;
    const frames = scene.textures.get(key).frameTotal - 1;
    const sprite = scene.add.sprite(to.x, to.y, key, 0).setDepth(t.depth);
    const cycle = scene.time.addEvent({ delay: 1000 / 60 * 4, loop: true, callback: () => sprite.setFrame((Number(sprite.frame.name) + 1) % Math.max(1, frames)) });
    if (!t.contact && !t.self && from && from !== to) {
      // Proyectil: del atacante al objetivo.
      sprite.setPosition(from.x, from.y);
      await t.tween({ targets: sprite, x: to.x, y: to.y, duration: 320 });
    } else {
      // Golpe o efecto en el sitio.
      sprite.setScale(0.6);
      await t.tween({ targets: sprite, scale: 1, duration: 140 });
      await t.wait(120);
    }
    cycle.remove();
    sprite.destroy();
  }
  while (sounds.length > 0) {
    nextSound();
    await t.wait(80);
  }
  if (anim.shake && target && !t.self) {
    const x = target.x;
    for (let i = 0; i < 3; i++) {
      await t.tween({ targets: target, x: x + 3, duration: 40 });
      await t.tween({ targets: target, x: x - 3, duration: 40 });
    }
    target.setX(x);
  }
};
