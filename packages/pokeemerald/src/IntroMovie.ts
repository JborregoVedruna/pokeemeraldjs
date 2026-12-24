import { Phaser } from '@pokejs/pokeengine';
import { FRAME_MS, MENU_DEPTH, textureKey, type MenuContext } from '@pokejs/pokeengine';
import type { EmeraldIntroData } from './EmeraldIntroData';

type Movie = NonNullable<EmeraldIntroData['movie']>;
const W = 240;
const H = 160;
/** Sin/Cos del original: tabla de 256 pasos por vuelta, multiplicada por `amp`. */
const sin = (i: number, amp: number): number => Math.trunc(Math.sin(((i & 0xff) / 256) * Math.PI * 2) * amp);
/** El coseno del original: ángulo de 0 a 255, con esa amplitud. */
const cos = (i: number, amp: number): number => Math.trunc(Math.cos(((i & 0xff) / 256) * Math.PI * 2) * amp);
const GRAY = 0x4a5252; // RGB(9, 10, 10)

/** Fundido de pantalla por fotogramas (BeginNormalPaletteFade): `delay` fotogramas extra por paso. */
class Fade {
  private target = 0;
  private step = 0;
  private wait = 0;
  private delay = 0;
  constructor(readonly rect: Phaser.GameObjects.Rectangle) {}
  /** Lo pone de golpe. */
  set(color: number, alpha: number): void {
    this.rect.setFillStyle(color, 1).setAlpha(alpha);
    this.target = alpha;
  }
  /** Empieza a fundir de una opacidad a otra. `delay`: fotogramas de espera entre pasos. */
  start(color: number, from: number, to: number, delay = 0): void {
    this.rect.setFillStyle(color, 1).setAlpha(from);
    this.target = to;
    this.step = (to - from) / 16;
    this.delay = delay;
    this.wait = 0;
  }
  /** ¿Sigue fundiendo? */
  get active(): boolean {
    return this.rect.alpha !== this.target;
  }
  /** Un fotograma del fundido. */
  tick(): void {
    if (!this.active) return;
    if (this.wait > 0) {
      this.wait--;
      return;
    }
    this.wait = this.delay;
    const next = this.rect.alpha + this.step;
    this.rect.setAlpha(this.step > 0 ? Math.min(next, this.target) : Math.max(next, this.target));
  }
}

/**
 * Película de introducción (intro.c): escena 1 (gotas sobre las hojas, el logo de GAME FREAK,
 * destellos y Flygon cruzando el cielo), escena 2 (el protagonista en bici con Manectric,
 * Torchic, Volbeat y Flygon) y escena 3 (la Poké Ball, Groudon, Kyogre, la tormenta y
 * Rayquaza). Sigue los tiempos (TIMER_*) y los movimientos del original. Cualquier botón la
 * corta. Devuelve true si se cortó.
 */
export const runIntroMovie = async (ctx: MenuContext, movie: Movie): Promise<boolean> => {
  const { scene } = ctx;
  const img = (name: string): string => textureKey(movie.images[name] ?? '');
  await ctx.load(() => {
    for (const [name, path] of Object.entries(movie.images)) {
      const key = textureKey(path);
      if (scene.textures.exists(key)) continue;
      const f = movie.frames[name];
      if (f) scene.load.spritesheet(key, ctx.asset(path), { frameWidth: f.width, frameHeight: f.height });
      else scene.load.image(key, ctx.asset(path));
    }
  });
  const T = movie.timers;
  const t = (name: string): number => T[name] ?? 0;

  const all: Phaser.GameObjects.GameObject[] = [];
  const keep = <O extends Phaser.GameObjects.GameObject>(o: O): O => {
    all.push(o);
    return o;
  };
  const clear = (): void => {
    for (const o of all.splice(0)) o.destroy();
  };
  const image = (name: string, x: number, y: number, depth: number, frame?: number): Phaser.GameObjects.Image =>
    keep(scene.add.image(x, y, img(name), frame).setScrollFactor(0).setDepth(MENU_DEPTH + depth));
  const layer = (name: string, depth: number): Phaser.GameObjects.Image => image(name, 0, 0, depth).setOrigin(0);
  const tiled = (name: string, depth: number, w = W, h = H): Phaser.GameObjects.TileSprite =>
    keep(scene.add.tileSprite(0, 0, w, h, img(name)).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH + depth));

  const backdrop = scene.add.rectangle(0, 0, W, H, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH - 1);
  const fade = new Fade(scene.add.rectangle(0, 0, W, H, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH + 300));
  // Bandas negras de la escena 3 (WIN0 de 32 px arriba y abajo).
  const bars = scene.add.graphics().setScrollFactor(0).setDepth(MENU_DEPTH + 290);
  const setBars = (h: number): void => {
    bars.clear();
    if (h > 0) bars.fillStyle(0x000000).fillRect(0, 0, W, h).fillRect(0, H - h, W, h);
  };

  let skipped = false;
  let finished = false;
  void ctx.input.next(['a', 'b', 'start', 'select']).then(() => (skipped = true));

  let frame = 0; // gIntroFrameCounter
  let sceneStep: () => void = () => undefined;

  // ------------------------------------------------------------ escena 1
  const scene1 = (): void => {
    fade.set(0x000000, 1);
    fade.start(0x000000, 1, 0);
    layer('s1_bg3', 0);
    const bgs = [
      { img: layer('s1_bg2', 1), y: 80, speed: 0x6000 / 0x10000 },
      { img: layer('s1_bg1', 2), y: 24, speed: 0x8000 / 0x10000 },
      { img: layer('s1_bg0', 3), y: 40, speed: 0xc000 / 0x10000 },
    ];
    for (const b of bgs) b.img.setY(-b.y);
    ctx.audio?.playMusic(movie.music.intro, { loop: false });

    // Letras de GAME FREAK (G A M E F R E A K) y el logo.
    const letterFrames = [0, 1, 2, 3, 4, 5, 3, 1, 6];
    const offsets = [-72, -56, -40, -24, 8, 24, 40, 56, 72];
    const delays = [0, 23, 23, 49, 62, 36, 36, 10, 10];
    const speeds = [256, 192, 128, 64, 0, 64, 128, 192, 256];
    const letters = letterFrames.map((f, i) => ({
      s: image('s1_letters', 120 + (offsets[i] ?? 0), 76, 20, f).setVisible(false).setScale(0.5),
      delay: delays[i] ?? 0, state: 0, anim: 0, x: 0, speed: speeds[i] ?? 0, i,
    }));
    const logo = image('s1_logo', 120, 74, 19).setAlpha(0);
    let logoState = 0;
    let logoAnim = 0;

    // Gotas: la grande resbala por la hoja, cuelga y cae; las pequeñas caen directamente.
    interface Drop { s: Phaser.GameObjects.Image; lower: Phaser.GameObjects.Image; x: number; y: number; scale: number; state: number; target: number; t: number; ripple?: Phaser.GameObjects.Image; rippleScale: number; rippleDelay: number }
    const drops: Drop[] = [];
    const makeDrop = (x: number, y: number, c: number, d: number, target: number, falling: boolean): Drop => {
      const scale = 256 / (c + 32);
      const drop: Drop = {
        s: image('s1_drop', x, y, 10, 0).setScale(scale), lower: image('s1_drop', x, y, 10, 1).setScale(scale),
        x, y, scale, state: falling ? 4 : 0, target, t: 0, rippleScale: 1024, rippleDelay: 8 * (d & 3),
      };
      drops.push(drop);
      return drop;
    };
    const big = makeDrop(236, -14, 0x200, 1, 0x78, false);
    const updateDrop = (d: Drop): void => {
      switch (d.state) {
        case 0: // espera a TIMER_BIG_DROP_START
          if (frame >= t('BIG_DROP_START')) d.state = 1;
          break;
        case 1: // resbala por la hoja
          if (d.x <= 116) {
            d.x += 4;
            d.t = 128;
            d.state = 2;
          } else {
            d.t += 2;
            d.x--;
            if (d.x & 1) d.y++;
          }
          break;
        case 2: // llega al borde de la hoja
          if (d.t > 0) d.t -= 8;
          else d.state = 3;
          break;
        case 3: // cuelga hasta TIMER_BIG_DROP_FALLS
          d.t += 8;
          if (frame >= t('BIG_DROP_FALLS')) d.state = 4;
          break;
        case 4: // cae
          if (d.y < d.target) d.y += 4;
          else {
            d.state = 5;
            d.s.setVisible(false);
            d.lower.setVisible(false);
            d.ripple = image('s1_ripple', d.x, d.y, 9).setVisible(false);
          }
          break;
        case 5: // onda en el agua
          if (d.rippleScale < 192) {
            d.ripple?.destroy();
            d.state = 6;
          } else if (d.rippleDelay > 0) d.rippleDelay--;
          else {
            d.ripple?.setVisible(true).setScale(256 / d.rippleScale, 256 / d.rippleScale).setAlpha(Math.min(1, (d.rippleScale - 192) / 600));
            d.rippleScale = (d.rippleScale * 95) / 100;
          }
          break;
      }
      const wobble = d.state === 1 ? Math.trunc(Math.sin(((d.t & 0xff) / 256) * Math.PI * 2) * 2) : d.state === 2 || d.state === 3 ? sin(d.t, 2) : 0;
      d.s.setPosition(d.x, d.y + wobble);
      d.lower.setPosition(d.x, d.y + wobble);
    };

    interface Sparkle { s: Phaser.GameObjects.Image; life: number }
    const sparkles: Sparkle[] = [];
    let sparkleTimer = 0;
    let sparkleSteps = 0;
    let sparkleDelay = 0;
    let sparkleCount = 0;
    let sparkling = false;

    let flygon: { s: Phaser.GameObjects.Image; state: number; scale: number; pos: number; x: number; y: number; timer: number } | null = null;

    sceneStep = (): void => {
      // Logo: aparece fundiéndose (Task_BlendLogoIn) y crece al irse.
      if (frame === t('LOGO_APPEAR')) logoState = 1;
      if (logoState === 1) logo.setAlpha(Math.min(1, logo.alpha + 1 / 64));
      if (frame === t('LOGO_BLEND_OUT')) logoState = 2;
      if (frame === t('LOGO_DISAPPEAR')) logoState = 3;
      if (logoState === 3) {
        logoAnim++;
        logo.setScale(1 + (2 * logoAnim) / 256).setAlpha(Math.max(0, 1 - logoAnim / 48));
        if (logoAnim >= 48) logo.setVisible(false);
      }
      for (const l of letters) {
        if (l.state === 0) {
          if (l.delay > 0) l.delay--;
          else {
            l.s.setVisible(true);
            l.state = 1;
            l.anim = 0;
          }
        } else if (l.state === 1) {
          // Crece y encoge (128 -> 384 -> 256 en 24 fotogramas).
          l.anim++;
          const v = l.anim <= 16 ? 128 + 16 * l.anim : Math.max(256, 384 - 16 * (l.anim - 16));
          l.s.setScale(v / 256);
          if (frame === t('LOGO_LETTERS_COLOR')) l.state = 2;
          if (l.anim >= 24 && frame >= t('LOGO_LETTERS_COLOR')) l.state = 2;
        } else if (l.state === 2) {
          // Se tiñen de azul un momento (gIntroGameFreakTextFade_Pal) y vuelven al blanco.
          const k = frame - t('LOGO_LETTERS_COLOR');
          const blue = k < 20 ? k / 20 : Math.max(0, 1 - (k - 20) / 20);
          const c = Math.round(255 - blue * 140);
          l.s.setTint((c << 16) | (c << 8) | 255);
          if (frame >= t('LOGO_DISAPPEAR')) {
            l.state = 3;
            l.anim = 0;
            l.s.clearTint();
          }
        } else if (l.state === 3) {
          // Crecen (256 + 8 por fotograma, 48) y se separan mientras se desvanecen.
          l.anim++;
          l.x += l.speed;
          const dx = (l.x & 0xff00) >> 8;
          l.s.setScale((256 + 8 * l.anim) / 256).setAlpha(Math.max(0, 1 - l.anim / 48));
          l.s.setX(120 + (offsets[l.i] ?? 0) + (l.i < 4 ? -dx : dx));
          if (l.anim >= 48) {
            l.s.setVisible(false);
            l.state = 4;
          }
        }
      }
      for (const d of drops) updateDrop(d);
      if (frame === t('SMALL_DROP_1')) makeDrop(48, 0, 0x400, 5, 0x70, true);
      if (frame === t('SMALL_DROP_2')) makeDrop(200, 60, 0x400, 9, 0x80, true);
      void big;

      // Destellos (Task_CreateSparkles): uno cada 12 fotogramas, que bajan poco a poco.
      if (frame === t('SPARKLES')) sparkling = true;
      if (sparkling) {
        if (++sparkleTimer & 1) sparkleSteps++;
        if (sparkleDelay > 0) sparkleDelay--;
        else {
          const [sx, sy] = movie.sparkleCoords[sparkleCount % movie.sparkleCoords.length] ?? [120, 40];
          sparkles.push({ s: image('s1_sparkle', sx, sy + sparkleSteps, 15, 0), life: 0 });
          sparkleCount++;
          sparkleDelay = 12;
        }
        if (sparkleSteps > 60) sparkling = false;
      }
      for (const sp of sparkles) {
        sp.life++;
        sp.s.setFrame(Math.floor(sp.life / 2) % 5);
        if (sp.life >= 12) sp.s.setVisible(false);
      }

      // La cámara sube (las capas bajan a distinta velocidad) hasta TIMER_END_PAN_UP.
      if (frame > t('SPARKLES') && frame < t('END_PAN_UP')) {
        for (const b of bgs) {
          b.y -= b.speed;
          b.img.setY(-Math.trunc(b.y));
        }
      }
      // Silueta de Flygon: cruza grande y luego vuela a lo lejos.
      if (frame === t('FLYGON_SILHOUETTE_APPEAR')) flygon = { s: image('s1_flygon', 120, H, 12), state: 1, scale: 128, pos: 0, x: 120, y: H, timer: 0 };
      if (flygon) {
        const f = flygon;
        f.timer++;
        let x2 = 0;
        let y2 = 0;
        if (f.state === 1) {
          x2 = -sin(f.pos, 140);
          y2 = -sin(f.pos, 120);
          f.scale += 7;
          f.pos += 3;
          if (f.x + x2 <= -16) {
            f.state = 2;
            f.x = 20;
            f.y = 40;
            f.scale = 512;
            f.pos = 16;
            f.s.setDepth(MENU_DEPTH + 0.5);
          }
        } else {
          x2 = sin(f.pos, 34);
          y2 = -cos(f.pos, 60);
          f.scale += 2;
          if (f.timer % 5 === 0) f.pos++;
        }
        f.s.setPosition(f.x + x2, f.y + y2).setScale(256 / f.scale);
      }
      if (frame === t('END_SCENE_1')) fade.start(0xffffff, 0, 1);
      if (frame === t('START_SCENE_2')) {
        clear();
        scene2();
      }
    };
  };

  // ------------------------------------------------------------ escena 2
  const scene2 = (): void => {
    fade.start(0xffffff, 1, 0);
    const bg3 = tiled('s2_bg3', 0, W, H);
    const bg2 = tiled('s2_bg2', 2, W, H);
    const bg1 = tiled('s2_bg1', 3, W, H);
    const offsets = { bg1: 0, bg2: 0, bg3: 8 };
    // Árboles pequeños que pasan (prioridad 3: entre el fondo lejano y los árboles cercanos).
    const treeDefs: readonly [string, number, number][] = [
      ['s2_tree_big', 16, 0x2000], ['s2_tree_big', 80, 0x2000], ['s2_tree_big', 144, 0x2000], ['s2_tree_big', 208, 0x2000],
      ['s2_tree_mid', 40, 0x1000], ['s2_tree_mid', 104, 0x1000], ['s2_tree_mid', 168, 0x1000], ['s2_tree_mid', 232, 0x1000],
      ['s2_tree_small', 56, 0x800], ['s2_tree_small', 120, 0x800], ['s2_tree_small', 184, 0x800], ['s2_tree_small', 248, 0x800],
    ];
    const trees = treeDefs.map(([name, x, speed]) => ({ s: image(name, x, 88, 1), x, speed: speed / 0x10000 }));
    let sceneryFrozen = false;

    const gender = Math.random() < 0.5 ? 's2_brendan' : 's2_may';
    const player = { s: image(gender, 272, 100, 30, 0), bike: image('s2_bicycle', 272, 108, 29, 0), x: 272, y2: 0, state: 0 };
    const manectric = { s: image('s2_manectric', 272, 128, 28, 0), x: 272, y: 128, state: 0, sinIdx: 0, cosIdx: 0, x2: 0, y2: 0, alive: true };
    const torchic = { s: image('s2_torchic', 288, 110, 31, 0), x: 288, state: 0, move: 0, delay: 0, anim: 'idle' as 'idle' | 'walk' | 'run' | 'trip', animT: 0, tripDone: false };
    const volbeat = { s: image('s2_volbeat', 272, 80, 26, 0), x: 272, y: 80, state: 0, delay: 0, next: 0, cosY: 0, sinX: 0, sinY: 0, loops: 0, x2: 0, y2: 0, alive: true };
    const flygon = { s: image('s2_flygon', -64, 60, 25), x: -64, x2: 0, state: 0, sinIdx: 0 };
    let flygonTimer = 0;
    let flygonYOffset = 0;
    let fadingOut = false;

    sceneStep = (): void => {
      if (frame === t('TORCHIC_EXIT')) sceneryFrozen = true;
      if (!sceneryFrozen) {
        offsets.bg1 -= 0x4000 / 0x1000;
        offsets.bg2 -= 0x400 / 0x1000;
        offsets.bg3 -= 0x10 / 0x1000;
        bg1.tilePositionX = Math.trunc(offsets.bg1);
        bg2.tilePositionX = Math.trunc(offsets.bg2);
        bg3.tilePositionX = Math.trunc(offsets.bg3);
        for (const tr of trees) {
          tr.x += tr.speed;
          if (tr.x > 255) tr.x = -32;
          tr.s.setX(Math.trunc(tr.x));
        }
      }
      if (frame > t('END_SCENE_2') && !fadingOut) {
        fadingOut = true;
        fade.start(0xffffff, 0, 1, 7);
      }
      // Jugador en bici (SpriteCB_PlayerOnBicycle).
      if (frame === t('PLAYER_DRIFT_BACK')) player.state = 1;
      if (frame === t('PLAYER_MOVE_FORWARD')) player.state = 0;
      if (frame === t('PLAYER_MOVE_BACKWARD')) player.state = 2;
      if (frame === t('PLAYER_HOLD_POSITION')) player.state = 3;
      if (frame === t('PLAYER_EXIT')) player.state = 4;
      if (player.state === 0) player.x--;
      else if (player.state === 1) {
        if (!(frame & 7)) player.x++;
      } else if (player.state === 2) {
        if (player.x <= 120 || frame & 7) player.x++;
      } else if (player.state === 4 && player.x > -32) player.x -= 2;
      if (!(frame & 7)) player.y2 = player.y2 !== 0 ? 0 : [-1, 1, 0, 0][Math.floor(Math.random() * 4)] ?? 0;
      player.s.setPosition(player.x, 100 + player.y2).setFrame(Math.floor(frame / 4) % 4);
      player.bike.setPosition(player.x, 108 + player.y2).setFrame(Math.floor(frame / 8) % 4);

      // Manectric.
      if (manectric.alive) {
        if (manectric.state === 0 && frame === t('MANECTRIC_ENTER')) manectric.state = 1;
        if (manectric.state === 1) {
          manectric.x -= 2;
          if (frame === t('MANECTRIC_RUN_CIRCULAR')) {
            manectric.y -= 12;
            manectric.sinIdx = 0x80;
            manectric.cosIdx = 0;
            manectric.state = 2;
          }
        }
        if (manectric.state === 2) {
          if (manectric.x + manectric.x2 <= -32) {
            manectric.alive = false;
            manectric.s.setVisible(false);
          } else {
            if ((manectric.sinIdx & 0xff) < 64) manectric.x2 = sin(manectric.sinIdx, 16);
            else {
              if ((manectric.sinIdx & 0xff) === 64) manectric.x -= 48;
              manectric.x2 = sin(manectric.sinIdx, 64);
            }
            manectric.sinIdx++;
            manectric.y2 = cos(manectric.cosIdx, 12);
            manectric.cosIdx++;
          }
        }
        manectric.s.setPosition(manectric.x + manectric.x2, manectric.y + manectric.y2).setFrame(Math.floor(frame / 4) % 4);
      }

      // Torchic.
      const tc = torchic;
      const torchicAnim = (a: typeof tc.anim): void => {
        if (tc.anim !== a) {
          tc.anim = a;
          tc.animT = 0;
        }
      };
      switch (tc.state) {
        case 0:
          if (frame === t('TORCHIC_ENTER')) {
            torchicAnim('run');
            tc.state = 1;
          }
          break;
        case 1:
          if (frame === t('PLAYER_HOLD_POSITION')) {
            torchicAnim('walk');
            tc.state = 2;
          } else {
            tc.move += 64;
            if (tc.move & 0xff00) {
              tc.x--;
              tc.move &= 0xff;
            }
          }
          break;
        case 2:
          if (frame !== t('TORCHIC_SPEED_UP')) {
            tc.move += 32;
            if (tc.move & 0xff00) {
              tc.x++;
              tc.move &= 0xff;
            }
          } else {
            torchicAnim('run');
            tc.state = 3;
            tc.delay = 80;
          }
          break;
        case 3:
          if (--tc.delay) {
            tc.move += 64;
            if (tc.move & 0xff00) {
              tc.x--;
              tc.move &= 0xff;
            }
          } else {
            torchicAnim('trip');
            tc.state = 4;
          }
          break;
        case 4:
          if (tc.animT >= 10) tc.x += 4;
          if (tc.x > 336) {
            torchicAnim('run');
            tc.state = 5;
          }
          break;
        case 5:
          if (frame >= t('TORCHIC_EXIT')) tc.x -= 2;
          break;
      }
      tc.animT++;
      // Andar (5 fotogramas por dibujo), correr (3) y tropezar (4 y 6, luego tumbado).
      const cycle = [0, 1, 2, 1];
      const f = tc.anim === 'walk' ? cycle[Math.floor(tc.animT / 5) % 4] : tc.anim === 'run' ? cycle[Math.floor(tc.animT / 3) % 4] : tc.anim === 'trip' ? (tc.animT < 4 ? 3 : tc.animT < 10 ? 4 : 5) : 0;
      tc.s.setPosition(tc.x, 110).setFrame(f ?? 0);

      // Volbeat.
      const vb = volbeat;
      const figure8 = (): void => {
        vb.x2 = sin(vb.sinX, 0x3c);
        vb.y2 = sin(vb.sinY, 0x14);
        vb.sinX += 2;
        vb.sinY += 4;
        if ((vb.sinX & 0xff) === 64) {
          vb.s.setFlipX(false);
          if (--vb.loops === 0) {
            vb.x += vb.x2;
            vb.x2 = 0;
            vb.state = 7;
          }
        }
      };
      if (vb.alive) {
        vb.cosY += 4;
        switch (vb.state) {
          case 0:
            if (++vb.delay >= 180) vb.state = 1;
            break;
          case 1:
            vb.x -= 4;
            if (vb.x === 60) Object.assign(vb, { state: 8, delay: 20, next: 2 });
            break;
          case 2:
            vb.x += 8;
            vb.y -= 2;
            if (vb.x === 124) Object.assign(vb, { state: 8, delay: 20, next: 3 });
            break;
          case 3:
            vb.y += 4;
            if (vb.y === 80) Object.assign(vb, { state: 8, delay: 10, next: 4 });
            break;
          case 4:
            vb.x -= 8;
            vb.y -= 2;
            if (vb.x === 60) Object.assign(vb, { state: 8, delay: 10, next: 5 });
            break;
          case 5:
            vb.x += 60;
            vb.sinX = 0xc0;
            vb.sinY = 0x80;
            vb.loops = 3;
            vb.state = 6;
            figure8();
            break;
          case 6:
            figure8();
            break;
          case 7:
            vb.x -= 2;
            vb.y2 = sin(vb.sinY, 0x14);
            vb.sinY += 4;
            if (vb.x < -16) {
              vb.alive = false;
              vb.s.setVisible(false);
            }
            break;
          case 8:
            vb.y2 = cos(vb.cosY, 2);
            if (!--vb.delay) vb.state = vb.next;
            break;
        }
        vb.s.setPosition(vb.x + vb.x2, vb.y + vb.y2).setFrame(Math.floor(frame / 2) % 2);
      }

      // Flygon (SpriteCB_Flygon) y su vaivén (sFlygonYOffset).
      flygonYOffset = sin((flygonTimer >> 2) & 0x7f, 48);
      if (flygonTimer < 512) flygonTimer++;
      if (frame === t('FLYGON_ENTER')) flygon.state = 1;
      if (flygon.state === 1) {
        if (flygon.x2 + flygon.x < W + 64) flygon.x2 += 8;
        else flygon.state = 2;
      } else if (flygon.state === 2) {
        if (flygon.x2 + flygon.x > 120) flygon.x2 -= 1;
        else flygon.state = 3;
      } else if (flygon.state === 3 && flygon.x2 > 0) flygon.x2 -= 2;
      flygon.s.setPosition(flygon.x + flygon.x2, 60 + sin(flygon.sinIdx, 8) - flygonYOffset);
      flygon.sinIdx += 4;

      if (frame > t('START_SCENE_3') && !fade.active) {
        clear();
        frame = 0;
        scene3();
      }
    };
  };

  // ------------------------------------------------------------ escena 3
  const scene3 = (): void => {
    ctx.audio?.playMusic(movie.music.battle, { loop: false });
    fade.start(0xffffff, 1, 0);
    backdrop.setFillStyle(0xffffff);
    // Poké Ball que gira y se acerca (zoom = 0x10000 / tZoomDiv).
    const ball = image('s3_pokeball', W / 2, H / 2, 5).setScale(0);
    let alpha = 0;
    let zoomDiv = 0;
    let zoomSpeed = 0;
    let stage: 'ball' | 'wait' | 'groudon' | 'kyogre' | 'clouds' | 'lightning' | 'rayquaza' | 'end' = 'ball';
    let stageInit = true;
    interface S3 { state: number; x: number; y: number; zoom: number; shake: number; timer: number; delay: number; trig: number; win: number; pal: number; pos: number; grayFrom: number | null; d3: number; t: number; wait: number }
    const blank = (): S3 => ({ state: 0, x: 0, y: 0, zoom: 256, shake: 0, timer: 0, delay: 0, trig: 0, win: 0, pal: 0, pos: 0, grayFrom: null, d3: 0, t: 0, wait: 0 });
    let s: S3 = blank();
    type Obj = Phaser.GameObjects.Image | Phaser.GameObjects.TileSprite | Phaser.GameObjects.Rectangle;
    let objs: Partial<Record<'bg' | 'mon' | 'sun' | 'left' | 'right' | 'gray' | 'clouds' | 'ray' | 'rayGray', Obj>> = {};
    let sprites: { o: Phaser.GameObjects.Image; [k: string]: unknown }[] = [];
    const next = (st: typeof stage): void => {
      stage = st;
      stageInit = true;
    };
    /** PanFadeAndZoomScreen sobre un fondo afín que se repite: el punto (128,128) en (sx, sy). */
    const affine = (o: Phaser.GameObjects.TileSprite, sx: number, sy: number, zoom: number): void => {
      const z = Math.max(zoom, 1) / 256;
      o.setTileScale(1 / z, 1 / z);
      o.tilePositionX = 128 - sx * z;
      o.tilePositionY = 128 - sy * z;
    };

    sceneStep = (): void => {
      switch (stage) {
        case 'ball': {
          alpha += 0x400;
          if (zoomDiv <= 0x6bf) {
            zoomDiv += zoomSpeed;
            zoomSpeed += 2;
          } else next('wait');
          ball.setScale(zoomDiv / 256).setAngle(-(alpha / 0x10000) * 360);
          if (frame === t('POKEBALL_FADE')) fade.start(0xffffff, 0, 1);
          break;
        }
        case 'wait':
          if (frame > t('START_LEGENDARIES') && !fade.active) {
            clear();
            next('groudon');
          }
          break;
        case 'groudon': {
          if (stageInit) {
            stageInit = false;
            backdrop.setFillStyle(0x000000);
            objs = { bg: tiled('s3_groudon_bg', 1), mon: tiled('s3_groudon', 2) };
            s = { ...blank(), x: -96, y: -175, zoom: 0x100 };
            fade.start(0xffffff, 1, 0);
            sprites = [];
          }
          if (s.win !== 32) {
            s.win = (s.win ?? 0) + 4;
            setBars(s.win ?? 0);
          }
          s.timer = (s.timer ?? 0) + 1;
          const st = s.state ?? 0;
          if (st >= 1 && st <= 7 && (s.timer ?? 0) % 2 === 0) s.shake = (s.shake ?? 0) ^ 3;
          (objs.bg as Phaser.GameObjects.TileSprite).tilePositionX = sin((s.timer ?? 0) * 4, 4);
          switch (st) {
            case 0:
              s.x = (s.x ?? 0) + 16;
              if (s.x === 160) {
                s.state = 1;
                s.delay = 2;
                // Rocas que suben (gAncientPowerRockSpriteTemplate).
                const rocks: [number, number, number][] = [[104, 0, 0xc0], [142, 3, 0x280], [83, 1, 0x180], [155, 0, 0x80], [56, 2, 0x200], [174, 1, 0x100]];
                sprites = rocks.map(([x, anim, speed]) => ({ o: image('s3_rocks', x, H, 3, anim), speed, acc: 0, state: 0, t: 0 }));
              }
              break;
            case 1:
              if (--s.delay! === 0) {
                s.delay = 2;
                s.state = 2;
              }
              break;
            case 2:
              if (--s.delay! === 0) {
                s.delay = 8;
                s.state = 4;
              }
              break;
            case 4:
              if (--s.delay! === 0) {
                s.x = -96;
                s.y = 169;
                s.delay = 3;
                s.state = 5;
              }
              break;
            case 5:
              if (--s.delay! === 0) {
                s.x = 80;
                s.y = 41;
                s.delay = 16;
                void ctx.audio?.playCry('groudon');
                s.state = 6;
              }
              break;
            case 6:
              if (--s.delay! === 0) {
                s.x = 80;
                s.y = 40;
                s.state = 7;
              }
              break;
            case 7:
              s.x = (s.x ?? 0) + 4;
              s.y = (s.y ?? 0) + 4;
              s.trig = (s.trig ?? 0) + 0x666;
              s.zoom = sin(((s.trig ?? 0) & 0xff00) >> 8, 64) + 256;
              if (s.x === 120) {
                fade.start(0xffffff, 0, 1, 3);
                s.zoom = 256;
                s.shake = 0;
                s.state = 8;
              }
              break;
            case 8:
              if ((s.zoom ?? 0) > 0) s.zoom = (s.zoom ?? 0) - 8;
              else s.state = 9;
              break;
            case 9:
              if (!fade.active) {
                clear();
                next('kyogre');
              }
              break;
          }
          if (stage === 'groudon') {
            affine(objs.mon as Phaser.GameObjects.TileSprite, s.x ?? 0, (s.y ?? 0) + (s.shake ?? 0), s.zoom ?? 256);
            for (const r of sprites) {
              const rock = r as unknown as { o: Phaser.GameObjects.Image; speed: number; acc: number; state: number; t: number };
              rock.t++;
              if ((s.state ?? 0) > 7) rock.state = 1;
              if (rock.state === 0) {
                rock.acc += rock.speed;
                rock.o.y -= (rock.acc & 0xff00) >> 8;
                rock.acc &= 0xff;
              } else {
                rock.o.x += rock.o.x < W / 2 ? -2 : 2;
                rock.o.y += rock.o.y < H / 2 ? -2 : 2;
              }
              rock.o.setOrigin(0.5, 0.5 + (rock.t % 2 === 0 ? 0 : 3 / 32));
            }
          }
          break;
        }
        case 'kyogre': {
          if (stageInit) {
            stageInit = false;
            objs = { bg: tiled('s3_kyogre_bg', 1), mon: tiled('s3_kyogre', 2) };
            s = { ...blank(), x: 336, y: 80, delay: 16 };
            sprites = [];
            fade.start(0xffffff, 1, 0);
          }
          s.timer = (s.timer ?? 0) + 1;
          (objs.bg as Phaser.GameObjects.TileSprite).tilePositionY = sin((s.timer ?? 0) * 4, 4);
          const bubbles = (set: number): void => {
            const data: [number, number, number][][] = [
              [[66, 64, 1], [96, 96, 8], [128, 64, 1], [144, 48, 8], [160, 72, 1], [176, 96, 8]],
              [[96, 96, 1], [112, 104, 8], [128, 96, 1], [88, 32, 8], [104, 24, 1], [120, 32, 8]],
            ];
            for (const [x, y, d] of data[set] ?? []) sprites.push({ o: image('s3_bubbles', x, y, 3, 0).setVisible(false), delay: d, t: 0, sinIdx: 0, base: 0, state: 0 });
          };
          switch (s.state) {
            case 0:
              if (--s.delay! === 0) s.state = 1;
              break;
            case 1:
              s.trig = (s.trig ?? 0) + 4;
              s.x = 344 - sin(s.trig ?? 0, 0x100);
              s.y = 84 - cos(s.trig ?? 0, 0x40);
              if (s.trig === 64) {
                s.delay = 0x19;
                s.pal = 1;
                s.state = 2;
                bubbles(0);
              }
              break;
            case 2:
              if (--s.delay! === 0) {
                s.x = (s.x ?? 0) + 256;
                s.y = (s.y ?? 0) - 258;
                s.delay = 8;
                s.state = 3;
                bubbles(0);
                bubbles(1);
              }
              break;
            case 3:
              if (--s.delay! === 0) {
                s.x = (s.x ?? 0) - 256;
                s.y = (s.y ?? 0) + 258;
                s.delay = 8;
                s.state = 4;
              }
              break;
            case 4:
              if (--s.delay! === 0) {
                s.y = (s.y ?? 0) - 252;
                s.delay = 8;
                s.state = 5;
              }
              break;
            case 5:
              if (--s.delay! === 0) {
                s.y = (s.y ?? 0) + 252;
                if (s.pal !== 0) {
                  s.delay = 12;
                  s.pal = (s.pal ?? 0) - 1;
                  s.state = 2;
                } else {
                  s.delay = 1;
                  s.state = 6;
                  void ctx.audio?.playCry('kyogre');
                }
              }
              break;
            case 6:
              if (--s.delay! === 0) {
                s.delay = 36;
                s.state = 10;
              }
              break;
            case 10:
              if (--s.delay! === 0) {
                s.trig = 0;
                s.state = 11;
                bubbles(0);
              }
              break;
            case 11:
              s.trig = (s.trig ?? 0) + 4;
              s.zoom = (s.zoom ?? 0) - 8;
              s.x = sin(s.trig ?? 0, 0x3c) + 88;
              if (s.trig === 64) {
                fade.start(0xffffff, 0, 1, 3);
                s.state = 12;
              }
              break;
            case 12:
              s.trig = (s.trig ?? 0) + 4;
              s.zoom = (s.zoom ?? 0) - 8;
              s.x = sin(s.trig ?? 0, 0x14) + 128;
              if (s.trig === 128) s.state = 13;
              break;
            case 13:
              if (!fade.active) {
                clear();
                next('clouds');
              }
              break;
          }
          if (stage === 'kyogre') {
            affine(objs.mon as Phaser.GameObjects.TileSprite, s.x ?? 0, s.y ?? 0, s.zoom ?? 256);
            for (const b of sprites) {
              const bb = b as unknown as { o: Phaser.GameObjects.Image; delay: number; t: number; sinIdx: number; base: number; state: number };
              if ((s.state ?? 0) > 11) bb.state = 1;
              if (bb.state === 0) {
                if (bb.delay === 0) {
                  bb.sinIdx = (bb.sinIdx + 11) & 0xff;
                  bb.base += 48;
                  bb.t++;
                  bb.o.setOrigin(0.5 - sin(bb.sinIdx, 4) / 16, 0.5 + (bb.base >> 8) / 32).setFrame(Math.min(4, Math.floor(bb.t / 4)));
                  if (bb.t >= 20) bb.o.setVisible(false);
                } else if (--bb.delay === 0) bb.o.setVisible(true);
              } else {
                bb.o.x += bb.o.x < W / 2 ? -3 : 3;
                bb.o.y += bb.o.y < H / 2 ? -3 : 3;
              }
            }
          }
          break;
        }
        case 'clouds': {
          if (stageInit) {
            stageInit = false;
            objs = { sun: layer('s3_clouds_sun', 1), left: tiled('s3_clouds_left', 3, W, H), right: tiled('s3_clouds_right', 3, W, H) };
            objs.gray = keep(scene.add.rectangle(0, 0, W, H, GRAY).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH + 4).setAlpha(0));
            s = { ...blank(), pos: 16 };
            fade.set(0xffffff, 1);
          }
          const left = objs.left as Phaser.GameObjects.TileSprite;
          const right = objs.right as Phaser.GameObjects.TileSprite;
          left.tilePositionX = (s.pos ?? 0) >> 8;
          right.tilePositionX = -((s.pos ?? 0) >> 8);
          if (s.state === 0) {
            if (--s.pos! === 0) {
              fade.start(0xffffff, 1, 0);
              s.pos = 80 << 8;
              s.state = 1;
            }
          } else {
            if (s.pos === 40 << 8) s.grayFrom = frame;
            if (s.grayFrom !== null) (objs.gray as Phaser.GameObjects.Rectangle).setAlpha(Math.min(0.85, (frame - (s.grayFrom ?? 0)) / 64));
            if ((s.pos ?? 0) > 0) s.pos = (s.pos ?? 0) - 128;
            else if (!fade.active) {
              clear();
              next('lightning');
            }
          }
          break;
        }
        case 'lightning': {
          if (stageInit) {
            stageInit = false;
            // Rayquaza aún gris (su paleta sigue fundida al gris de la tormenta).
            objs = { clouds: layer('s3_rayquaza_clouds', 1), ray: layer('s3_rayquaza', 2).setTintFill(GRAY) };
            objs.gray = keep(scene.add.rectangle(0, 0, W, H, GRAY).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH + 1.5).setAlpha(0.85));
            s = { ...blank(), delay: 1 };
            sprites = [];
          }
          const bolt = (x: number): void => {
            [48, 80, 112].forEach((y, i) => sprites.push({ o: image('s3_lightning', x, y, 4, i), anim: i, t: 0 }));
            (objs.ray as Phaser.GameObjects.Image).setTintFill(0x8a9494);
          };
          if (s.state === 0 && --s.delay! === 0) {
            bolt(200);
            s.state = 1;
            s.delay = 72;
          } else if (s.state === 1 && --s.delay! === 0) {
            bolt(40);
            s.state = 2;
            s.delay = 48;
          } else if (s.state === 2 && --s.delay! === 0) next('rayquaza');
          for (const b of sprites) {
            const bb = b as unknown as { o: Phaser.GameObjects.Image; anim: number; t: number };
            bb.t++;
            bb.o.setFrame(bb.anim + (Math.floor(bb.t / 2) % 2) * 3);
            if (bb.t >= 4) bb.o.setVisible(false);
            if (bb.t === 12) (objs.ray as Phaser.GameObjects.Image).setTintFill(GRAY);
          }
          break;
        }
        case 'rayquaza': {
          if (stageInit) {
            stageInit = false;
            s = blank();
          }
          s.t = (s.t ?? 0) + 1;
          // El fondo vuelve a su color (todas las paletas menos la 0 y la de Rayquaza).
          const gray = objs.gray as Phaser.GameObjects.Rectangle;
          gray.setAlpha(Math.max(0, gray.alpha - 0.85 / 16));
          const ray = objs.ray as Phaser.GameObjects.Image;
          if (s.state === 0) {
            // Se encienden los ojos y las marcas (Task_RayquazaAttack) y sale la esfera.
            if ((s.t ?? 0) === 40) {
              const orb = image('s3_orb', 120, 88, 6);
              sprites = [{ o: orb, d1: 0, d7: 0 }];
              ctx.audio?.playSound(movie.sounds.blast);
              s.state = 1;
              s.d3 = 16;
            }
          } else if (s.state === 1) {
            if ((s.t ?? 0) & 1) {
              if (--s.d3! !== 0) {
                // BlendPalette(5, 16, d3, gris): Rayquaza aparece en color.
                ray.clearTint();
                ray.setTint(0xffffff);
                ray.setAlpha(1);
                objs.rayGray ??= layer('s3_rayquaza', 2.1).setTintFill(GRAY);
                (objs.rayGray as Phaser.GameObjects.Image).setAlpha((s.d3 ?? 0) / 16);
              } else {
                s.state = 2;
                s.d3 = 53;
                (objs.rayGray as Phaser.GameObjects.Image | undefined)?.setVisible(false);
              }
            }
          } else if (s.state === 2) {
            if (--s.d3! === 0) {
              fade.start(0xffffff, 0, 1);
              s.state = 3;
            }
          } else if (s.state === 3 && !fade.active) {
            s.wait = 0x8c;
            s.state = 4;
          } else if (s.state === 4 && --s.wait! <= 0) {
            finished = true;
          }
          for (const o of sprites) {
            const orb = o as unknown as { o: Phaser.GameObjects.Image; d1: number; d7: number };
            orb.d7++;
            if (orb.d7 & 1) orb.o.setVisible(false);
            else {
              orb.o.setVisible(true);
              if (orb.d1 < 64) orb.d1++;
            }
            orb.o.setScale(256 / (256 - sin(orb.d1, 256) / 2));
          }
          break;
        }
        case 'end':
          break;
      }
    };
  };

  scene1();
  try {
    await new Promise<void>((resolve) => {
      let acc = 0;
      const onUpdate = (_t: number, delta: number): void => {
        acc += delta;
        while (acc >= FRAME_MS) {
          acc -= FRAME_MS;
          if (skipped || finished) {
            scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
            resolve();
            return;
          }
          frame++;
          sceneStep();
          fade.tick();
        }
      };
      scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    });
  } finally {
    ctx.input.cancel();
    clear();
    backdrop.destroy();
    fade.rect.destroy();
    bars.destroy();
    ctx.audio?.stopMusic(0);
  }
  return skipped;
};
