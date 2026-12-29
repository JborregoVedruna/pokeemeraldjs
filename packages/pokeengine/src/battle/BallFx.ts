import Phaser from 'phaser';
import { everyFrame } from '../menus/screenFx';

/**
 * Las Poké Balls del combate (battle_anim_throw.c y pokeball.c): la bola que vuela, se abre, absorbe o suelta al Pokémon,
 * rebota y se agita, con sus partículas y el color de cada una (`ballParticles` de battle_interface.json).
 */

export interface BallParticleStyle {
  readonly sheet: number;
  readonly color: number;
  /** sAnims_BallParticles. */
  readonly anim: number;
  /** Qué bola les da el movimiento (…BallOpenParticleAnimation). */
  readonly motion: string;
}

export interface BallFxHost {
  readonly scene: Phaser.Scene;
  readonly styles: Readonly<Record<string, BallParticleStyle>>;
  /** Hoja de la bola: 16×16, el 0 cerrada, el 1 entreabierta y el 2 abierta. */
  readonly ballTexture: string;
  readonly ballId: string;
  /** Lo que se ve al abrirse en vez de sus partículas: los sellos de su cápsula. */
  readonly burst?: (x: number, y: number) => void;
  sound(id: string): void;
}

/** La clave de la hoja de partículas con ese número. */
export const BALL_PARTICLES_KEY = (sheet: number): string => `battle:ball_particles:${sheet}`;

/** El seno del original: ángulo de 0 a 255, con esa amplitud. */
const sin = (angle: number, amplitude: number): number => Math.trunc(Math.sin((angle * Math.PI) / 128) * amplitude);
/** El coseno del original: ángulo de 0 a 255, con esa amplitud. */
const cos = (angle: number, amplitude: number): number => Math.trunc(Math.cos((angle * Math.PI) / 128) * amplitude);

/** sAnims_BallParticles: [dibujo, fotogramas, espejo], y si se repite. */
const PARTICLE_ANIMS: readonly { readonly frames: readonly (readonly [number, number, boolean?])[]; readonly loop: boolean }[] = [
  { frames: [[0, 1], [1, 1], [2, 1], [0, 1, true], [2, 1], [1, 1]], loop: true },
  { frames: [[3, 1]], loop: false },
  { frames: [[4, 1]], loop: false },
  { frames: [[5, 1]], loop: false },
  { frames: [[6, 4], [7, 4]], loop: true },
  { frames: [[7, 4]], loop: false },
];

/** El fotograma de una partícula en ese momento y si va dada la vuelta. */
const frameOf = (anim: number, n: number): readonly [number, number, boolean?] => {
  const { frames, loop } = PARTICLE_ANIMS[anim] ?? PARTICLE_ANIMS[0]!;
  const total = frames.reduce((a, f) => a + f[1], 0);
  let t = loop ? n % total : Math.min(n, total - 1);
  for (const f of frames) {
    if (t < f[1]) return f;
    t -= f[1];
  }
  return frames[frames.length - 1]!;
};

/** Una partícula: sale en `from` y su sitio en cada fotograma; al devolver null, se acaba. */
interface Particle {
  readonly from: number;
  readonly at: (n: number) => { readonly x: number; readonly y: number } | null;
}

/** FanOutBallOpenParticles_Step1: gira y se abre. */
const fan = (from: number, angle: number, spin: number, dx: number, dy: number): Particle => ({
  from,
  at: (n) => (n >= 50 ? null : { x: sin((angle + spin * n) & 0xff, dx * n), y: cos((angle + spin * n) & 0xff, dy * n) }),
});
/** Partículas repartidas en círculo que se abren girando. */
const ring = (count: number, step: number, spin: number, dx: number, dy: number, from = 0): Particle[] =>
  Array.from({ length: count }, (_, i) => fan(from, i * step, spin, dx, dy));

/** Las partículas de cada …BallOpenParticleAnimation. */
export const particlesFor = (motion: string): Particle[] => {
  switch (motion) {
    case 'timer': return ring(8, 32, 10, 2, 1);
    case 'dive': return ring(8, 32, 10, 1, 2);
    case 'safari': return ring(8, 32, 4, 1, 1);
    case 'ultra': return ring(10, 25, 5, 1, 1);
    case 'great': return [...ring(8, 32, 8, 2, 2), ...ring(8, 32, 8, 2, 2, 9)];
    case 'master': return [...ring(8, 32, 8, 2, 1), ...ring(8, 32, 8, 1, 2)];
    case 'repeat':
      return Array.from({ length: 12 }, (_, i) => ({ from: 0, at: (n: number) => { const a = (i * 21 + 6 * n) & 0xff; return n >= 50 ? null : { x: sin(a, n), y: cos(a, sin(a, n)) }; } }));
    case 'premier':
      return Array.from({ length: 8 }, (_, i) => ({ from: 0, at: (n: number) => { const a = (i * 32 + 10 * n) & 0xff; return n >= 50 ? null : { x: sin(a, n), y: cos(a, sin(a & 0x3f, n)) }; } }));
    default:
      // PokeBallOpenParticleAnimation: 16, una por fotograma, en línea recta hacia fuera.
      return Array.from({ length: 16 }, (_, i) => ({ from: i, at: (n: number) => { const a = (i % 8) * 32; return n >= 25 ? null : { x: sin(a, n * 2), y: cos(a, n * 2) }; } }));
  }
};

/** El aspecto de las partículas de esa bola. */
const styleOf = (host: BallFxHost): BallParticleStyle | undefined => host.styles[host.ballId.replace(/_ball$/, '')] ?? host.styles['poke'];

/** AnimateBallOpenParticles: las partículas al abrirse la bola (con SE_BALL_OPEN). */
export const openParticles = (host: BallFxHost, x: number, y: number, depth: number): Promise<void> => {
  const { scene } = host;
  const style = styleOf(host);
  host.sound('se_ball_open');
  const key = BALL_PARTICLES_KEY(style?.sheet ?? 1);
  if (!style || !scene.textures.exists(key)) return Promise.resolve();
  const live = particlesFor(style.motion).map((p) => ({ p, image: null as Phaser.GameObjects.Image | null, done: false }));
  return everyFrame(scene, (frame) => {
    for (const item of live) {
      if (item.done || frame < item.p.from) continue;
      const n = frame - item.p.from;
      const at = item.p.at(n);
      if (!at) {
        item.image?.destroy();
        item.done = true;
        continue;
      }
      item.image ??= scene.add.image(x, y, key, 0).setDepth(depth);
      const [f, , flip] = frameOf(style.anim, n);
      item.image.setPosition(x + at.x, y + at.y).setFrame(f).setFlipX(flip ?? false);
    }
    return live.every((i) => i.done);
  }).done;
};

/** Tapa al Pokémon con el color de la bola, de 0 a 16 (LaunchBallFadeMonTask). */
export class MonTint {
  private readonly cover: Phaser.GameObjects.Sprite;

  constructor(private readonly mon: Phaser.GameObjects.Sprite, color: number) {
    this.cover = mon.scene.add.sprite(mon.x, mon.y, mon.texture.key, mon.frame.name).setTintFill(color).setDepth(mon.depth + 0.1).setAlpha(0).setOrigin(mon.originX, mon.originY).setScrollFactor(mon.scrollFactorX, mon.scrollFactorY);
  }

  /** Lo teñido que está el Pokémon, de 0 a 16. */
  set(level: number): void {
    const { mon, cover } = this;
    if (!mon.active) return;
    cover.setPosition(mon.x, mon.y).setScale(mon.scaleX, mon.scaleY).setVisible(mon.visible).setAlpha(Math.max(0, Math.min(16, level)) / 16);
  }

  /** Quita el tinte. */
  destroy(): void {
    this.cover.destroy();
  }
}

/** El color con el que esa bola tiñe al Pokémon. */
const colorOf = (host: BallFxHost): number => styleOf(host)?.color ?? 0xffffff;

/**
 * El Pokémon sale de la bola (BATTLER_AFFINE_EMERGE: de 40/256 a su tamaño en 12 fotogramas, subiendo los 16 píxeles de
 * más) con el color de la bola, que se le va quitando. La bola se abre y desaparece.
 */
export const releaseMon = async (host: BallFxHost, ball: Phaser.GameObjects.Image | null, mon: Phaser.GameObjects.Sprite, x: number, y: number): Promise<void> => {
  const { scene } = host;
  const home = mon.y;
  mon.setVisible(true).setAlpha(1).setScale(40 / 256);
  const tint = new MonTint(mon, colorOf(host));
  tint.set(16);
  if (host.burst) {
    host.sound('se_ball_open');
    host.burst(mon.x, home);
  } else void openParticles(host, x, y - 5, mon.depth + 1);
  await everyFrame(scene, (n) => {
    // StartSpriteAnim(1): entreabierta 5 fotogramas y abierta otros 5.
    if (ball?.active) {
      if (n < 5) ball.setFrame(1);
      else if (n < 10) ball.setFrame(2);
      else ball.setVisible(false);
    }
    if (!mon.active) return true;
    const size = Math.min(256, 40 + 18 * (n + 1));
    mon.setScale(size / 256).setY(size >= 256 ? home : home + 16 - (288 * (n + 1)) / 256);
    tint.set(n < 16 ? 16 : 16 - (n - 16));
    return n >= 32;
  }).done;
  if (mon.active) mon.setScale(1).setY(home);
  tint.destroy();
  ball?.destroy();
};

/** AnimTask_SwitchOutBallEffect y AnimTask_SwitchOutShrinkMon: vuelve a su bola (se encoge en 10 fotogramas). */
export const recallMon = async (host: BallFxHost, mon: Phaser.GameObjects.Sprite, x: number, y: number): Promise<void> => {
  const tint = new MonTint(mon, colorOf(host));
  const home = mon.y;
  void openParticles(host, x, y + 32, mon.depth + 1);
  await everyFrame(host.scene, (n) => {
    if (!mon.active) return true;
    tint.set(n);
    if (n < 16) return false;
    const param = 0x100 + 0x30 * (n - 15);
    mon.setScale(256 / param).setY(home + 32 - (32 * 256) / param);
    return param >= 0x2d0;
  }).done;
  tint.destroy();
  mon.setVisible(false);
};

/** TranslateAnimHorizontalArc: en línea recta con un arco de `height` píxeles. */
const arc = (scene: Phaser.Scene, image: Phaser.GameObjects.Image, to: { x: number; y: number }, frames: number, height: number, each?: (n: number) => void): Promise<void> => {
  const from = { x: image.x, y: image.y };
  return everyFrame(scene, (n) => {
    const t = Math.min(1, (n + 1) / frames);
    image.setPosition(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * height);
    each?.(n);
    return n + 1 >= frames;
  }).done;
};

/**
 * SpriteCB_MonSendOut: la bola que se lanza para sacar a un Pokémon, girando (25 fotogramas, arco de 30).
 * @param how `still`: ya está en su sitio y solo se abre; `silent`: sin el sonido de lanzarla.
 */
export const throwToSendOut = async (host: BallFxHost, from: { x: number; y: number }, to: { x: number; y: number }, depth: number, how: { readonly still?: boolean; readonly silent?: boolean } = {}): Promise<Phaser.GameObjects.Image> => {
  const ball = host.scene.add.image(from.x, from.y, host.ballTexture, 0).setDepth(depth);
  if (!how.silent) host.sound('se_ball_throw');
  if (how.still) return ball;
  await arc(host.scene, ball, to, 25, 30, (n) => ball.setAngle((-25 * (n + 1) * 360) / 256));
  ball.setAngle(0);
  return ball;
};

export interface CatchThrow {
  readonly shakes: number;
  readonly success: boolean;
  readonly critical: boolean;
  readonly blocked: boolean;
  readonly mon: Phaser.GameObjects.Sprite | null;
  /** BATTLER_COORD_X / Y del salvaje. */
  readonly spot: { readonly x: number; readonly y: number };
  readonly depth: number;
  /** Zona Safari: sale de la mano del entrenador. */
  readonly from?: { readonly x: number; readonly y: number };
}

/** AnimTask_ThrowBall de principio a fin; al capturar deja la bola puesta y la devuelve. */
export const throwToCatch = async (host: BallFxHost, t: CatchThrow): Promise<Phaser.GameObjects.Image | null> => {
  const { scene } = host;
  const start = t.from ?? { x: 32, y: 80 };
  const ball = scene.add.image(start.x, start.y, host.ballTexture, 0).setDepth(t.depth);
  host.sound('se_ball_throw');
  await arc(scene, ball, { x: t.spot.x, y: t.spot.y - 16 }, 34, 40);

  if (t.blocked) {
    // SpriteCB_Ball_Block_Step: el entrenador la aparta y cae fuera de la pantalla.
    let dx = 0;
    let dy = 0;
    await everyFrame(scene, () => {
      dx += 0x680;
      dy += 0x800;
      ball.setPosition(ball.x - (dx >> 8), ball.y + (dy >> 8));
      dx &= 0xff;
      dy &= 0xff;
      return ball.y > 160 || ball.x < -8;
    }).done;
    ball.destroy();
    return null;
  }

  // Se abre, tiñe al Pokémon con su color y, a los 10 fotogramas, lo encoge hacia dentro en 28.
  const mon = t.mon;
  const tint = mon ? new MonTint(mon, colorOf(host)) : null;
  void openParticles(host, ball.x, ball.y - 5, t.depth + 1);
  const home = mon ? { x: mon.x, y: mon.y } : null;
  await everyFrame(scene, (n) => {
    ball.setFrame(n < 5 ? 1 : 2);
    tint?.set(n);
    if (n === 21) host.sound('se_ball_trade');
    if (n < 10 || !mon || !home) return n >= 41;
    const k = Math.min(28, n - 9);
    const param = 256 + 32 * k;
    mon.setScale(256 / param).setY(home.y - ((home.y - ball.y) * k) / 28);
    if (k >= 28) mon.setVisible(false);
    return n >= 41;
  }).done;
  tint?.destroy();
  // StartSpriteAnim(2): se cierra.
  await everyFrame(scene, (n) => {
    ball.setFrame(n < 5 ? 1 : 0);
    return n >= 9;
  }).done;

  // Cae y rebota (SpriteCB_Ball_Bounce_Step); en la crítica, antes tiembla en el aire.
  const ground = ball.y + 40;
  const x0 = ball.x;
  if (t.critical) {
    let bounces = 0;
    let rising = false;
    let k = 0;
    await everyFrame(scene, () => {
      if (bounces === 0) host.sound('se_ball');
      if (!rising) {
        if (bounces < 3) ball.x++;
        if (++k >= 3) {
          rising = true;
          bounces++;
        }
        return false;
      }
      if (bounces < 3 || ball.x !== x0) ball.x--;
      if (--k <= 0) {
        k = 0;
        rising = false;
      }
      return bounces >= 6;
    }).done;
    ball.x = x0;
  }
  let amplitude = 40;
  let phase = 0;
  let bounces = 0;
  let falling = true;
  await everyFrame(scene, () => {
    ball.y = ground - cos(phase, amplitude);
    if (falling) {
      phase += bounces + 4;
      if (phase >= 64) {
        amplitude -= 10;
        bounces++;
        falling = false;
        host.sound(`se_ball_bounce_${Math.min(4, bounces)}`);
        return bounces === 4;
      }
      return false;
    }
    phase -= bounces + 4;
    if (phase <= 0) {
      phase = 0;
      falling = true;
    }
    return false;
  }).done;
  ball.y = ground;

  // SpriteCB_Ball_Wobble: rueda a un lado, al otro y vuelve, cada vez con SE_BALL.
  const wobbles = t.critical ? 1 : t.success ? 3 : t.shakes;
  let side = 1;
  for (let i = 0; i < wobbles; i++) {
    await everyFrame(scene, (n) => n >= 30).done;
    host.sound('se_ball');
    for (const frames of [8, 13, 5]) {
      const dir = side;
      await everyFrame(scene, (n) => {
        ball.x += dir * 0.41;
        ball.angle += dir * ((3 * 360) / 256);
        return n + 1 >= frames;
      }).done;
      side = -side;
    }
    ball.setPosition(x0, ground).setAngle(0);
  }

  if (t.success) {
    // SpriteCB_Ball_Capture_Step: a los 40 fotogramas, el chasquido, la bola oscurecida y las tres estrellas.
    await everyFrame(scene, (n) => n >= 39).done;
    host.sound('se_rg_ball_click');
    ball.setTint(0x9f9f9f);
    void captureStars(scene, ball.x, ball.y, t.depth + 1);
    await everyFrame(scene, (n) => {
      if (n === 20) ball.setTint(0xb8b8b8);
      if (n === 28) ball.setTint(0xe0e0e0);
      if (n === 34) ball.clearTint();
      return n >= 55;
    }).done;
    return ball;
  }
  await everyFrame(scene, (n) => n >= 30).done;
  if (mon && home) {
    mon.setPosition(home.x, home.y);
    await releaseMon(host, ball, mon, ball.x, ball.y);
  } else ball.destroy();
  return null;
};

/** MakeCaptureStars: tres estrellas (las de la Master Ball) que saltan parpadeando. */
const captureStars = async (scene: Phaser.Scene, x: number, y: number, depth: number): Promise<void> => {
  const key = BALL_PARTICLES_KEY(1);
  if (!scene.textures.exists(key)) return;
  await Promise.all(([[10, 2, 3], [15, 0, 4], [-10, 2, 4]] as const).map(async ([dx, dy, height]) => {
    const star = scene.add.image(x, y, key, 3).setDepth(depth);
    await arc(scene, star, { x: x + dx, y: y + dy }, 24, height, (n) => star.setVisible(n % 2 === 0));
    star.destroy();
  }));
};

/** SpriteCB_Ball_FadeOut: la bola del capturado se desvanece. */
export const fadeCaughtBall = async (scene: Phaser.Scene, ball: Phaser.GameObjects.Image): Promise<void> => {
  await everyFrame(scene, (n) => {
    ball.setAlpha(1 - Math.floor(n / 2) / 16);
    return n >= 32;
  }).done;
  ball.destroy();
};
