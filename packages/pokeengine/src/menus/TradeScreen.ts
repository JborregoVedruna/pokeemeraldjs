import type Phaser from 'phaser';
import { appearanceSpeciesId, text as tr, type PokemonData, type TradeView } from '@pokejs/core';
import { BALL_PARTICLES_KEY, openParticles, releaseMon, type BallFxHost, type BallParticleStyle } from '../battle/BallFx';
import { BATTLE_IMAGES, BATTLE_UI_KEY } from '../battle/BattleHud';
import { BattleWindows } from '../battle/BattleWindows';
import { speciesAnimation, animateFront } from '../battle/MonAnimation';
import { everyFrame, wait } from './screenFx';
import { lookSpecies, MENU_DEPTH, type MenuContext } from './ui';

const DATA_KEY = 'trade:data';
const IMAGES = ['platform', 'gba', 'gba_close', 'crossing', 'signal', 'glow'] as const;
const DEPTH = MENU_DEPTH + 40;

interface TradeSceneData {
  readonly signal: { readonly send: readonly (readonly number[])[]; readonly receive: readonly (readonly number[])[]; readonly steps: readonly (readonly [number, number])[] };
  readonly bounce: readonly number[];
  readonly coreColors: readonly number[];
}

/**
 * Escena de un intercambio del juego (trade.c, DoTradeAnim_Wireless): el que se va entra en su bola, viaja como una luz
 * desde una consola a la otra, se cruza con el que llega y este sale de la suya. Termina con A.
 */
export const runTrade = async (ctx: MenuContext, view: TradeView): Promise<void> => {
  const { scene, audio } = ctx;
  const sent = lookOf(ctx, view.sent);
  const received = lookOf(ctx, view.received);
  await ctx.load(() => {
    const image = (key: string, path: string): void => {
      if (!scene.textures.exists(key)) scene.load.image(key, ctx.asset(path));
    };
    const sheet = (key: string, path: string, frameWidth: number, frameHeight: number): void => {
      if (!scene.textures.exists(key)) scene.load.spritesheet(key, ctx.asset(path), { frameWidth, frameHeight });
    };
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/trade_scene.json'));
    if (!scene.cache.json.exists(BATTLE_UI_KEY)) scene.load.json(BATTLE_UI_KEY, ctx.asset('../data/battle_interface.json'));
    for (const name of BATTLE_IMAGES) image(`battle:${name}`, `battle/${name}.png`);
    for (const name of IMAGES) image(`trade:${name}`, `trade/${name}.png`);
    sheet('trade:pokeball', 'trade/pokeball.png', 16, 16);
    sheet('trade:screen', 'trade/screen.png', 64, 32);
    sheet('trade:shadow', 'trade/shadow.png', 16, 32);
    sheet('trade:shadow_core', 'trade/shadow_core.png', 16, 32);
    sheet('trade:ball', 'balls/poke.png', 16, 16);
    for (const [n, file] of [[1, 'ball_particles'], [2, 'ball_particles2']] as const) sheet(BALL_PARTICLES_KEY(n), `battle/${file}.png`, 8, 8);
    for (const m of [sent, received]) sheet(m.key, m.path, 64, 64);
  });
  const data = scene.cache.json.get(DATA_KEY) as TradeSceneData | undefined;
  if (!data) return;
  const ui = scene.cache.json.get(BATTLE_UI_KEY) as { ballParticles?: Readonly<Record<string, BallParticleStyle>> } | undefined;
  const ballHost: BallFxHost = { scene, ballId: 'poke_ball', ballTexture: 'trade:ball', styles: ui?.ballParticles ?? {}, sound: (id) => audio?.playSound(id) };
  const objects: { destroy(): void }[] = [];
  const add = <T extends { destroy(): void }>(o: T): T => {
    objects.push(o);
    return o;
  };
  const frames = (step: (n: number) => boolean | void): Promise<void> => everyFrame(scene, step).done;
  const say = (text: string): void => {
    windows.setMessage(text);
    window(true);
  };
  const black = add(scene.add.rectangle(0, 0, 240, 160, 0).setOrigin(0).setDepth(DEPTH));
  void black;
  const cover = add(scene.add.rectangle(0, 0, 240, 160, 0).setOrigin(0).setDepth(DEPTH + 90).setAlpha(0));
  /** BeginNormalPaletteFade a negro o desde negro. */
  const fade = (dark: boolean): Promise<void> => frames((n) => {
    const level = Math.min(16, Math.floor(n / 2) * 2) / 16;
    cover.setAlpha(dark ? level : 1 - level);
    return level === 1;
  });
  // El cuadro del combate; la ventana de fondo no se ve en las escenas de la consola (BG0 apagado).
  const windows = new BattleWindows(scene, DEPTH + 40);
  const boxed = scene.children.list.slice(-2) as unknown as { setVisible(v: boolean): unknown }[];
  for (const o of boxed) add(o as unknown as { destroy(): void });
  const window = (on: boolean): void => boxed.forEach((o) => o.setVisible(on));
  const bounce = (n: number): number => data.bounce[n] ?? 0;

  try {
    // --- La despedida: entra deslizándose sobre su plataforma.
    windows.setMessage('');
    if (view.music) audio?.playMusic(view.music);
    const platform = add(scene.add.image(-180, 0, 'trade:platform').setOrigin(0).setDepth(DEPTH + 1));
    const leaving = add(scene.add.sprite(120 - 180, 60 + sent.y, sent.key, 0).setDepth(DEPTH + 10));
    await frames(() => {
      platform.x = Math.min(0, platform.x + 3);
      leaving.x = Math.min(120, leaving.x + 3);
      return platform.x === 0;
    });
    say(tr('gText_XWillBeSentToY', view.names));
    if (!view.sent.isEgg) void audio?.playCry(sent.species);
    await wait(scene, 80);
    say(tr('gText_ByeByeVar1', view.names));
    const opening = add(scene.add.image(120, 32, 'trade:ball', 0).setDepth(DEPTH + 12));
    await wait(scene, 20);
    await backToBall(ballHost, opening, leaving);
    opening.destroy();
    const ball = add(scene.add.sprite(120, 32, 'trade:pokeball', 0).setDepth(DEPTH + 12));
    await frames((n) => {
      ball.y += bounce(n);
      ball.setFrame(spin(n, 1));
      if (n === 22) audio?.playSound('se_ball_bounce_1');
      return n === 43;
    });
    audio?.playSound('se_m_mega_kick');
    const glare = add(scene.add.sprite(ball.x, ball.y, 'trade:pokeball', 0).setTintFill(0xffffff).setAlpha(0).setDepth(DEPTH + 13));
    await frames((n) => {
      glare.setAlpha(Math.min(1, n / 9)).setY(ball.y);
      if (n < 20) return false;
      // Se estira hacia arriba y sale disparada.
      const width = 256 / Math.max(96, 256 - 8 * (n - 20));
      for (const b of [ball, glare]) b.setScale(1 / width, 1).setY(b.y - bounce(n - 20));
      return n === 42;
    });
    ball.destroy();
    glare.destroy();
    await fade(true);

    // --- La consola: se aleja, su pantalla parpadea y sale la señal.
    leaving.setVisible(false);
    platform.setVisible(false);
    window(false);
    const close = add(scene.add.image(120, 80, 'trade:gba_close').setOrigin(64 / 128, 92 / 128).setDepth(DEPTH + 2).setScale(8));
    await fade(false);
    await frames((n) => {
      const size = 1024 - 0x34 * (n + 1);
      close.setScale(size / 128);
      return size <= 0x100;
    });
    close.setVisible(false);
    // BG1 de 256×512, con lo que se ve empezando en `at`.
    const gba = add(scene.add.tileSprite(0, 0, 240, 160, 'trade:gba').setOrigin(0).setDepth(DEPTH + 3));
    const signal = add(new Signal(scene, data, DEPTH + 2));
    let at = 348;
    const pan = (value: number): void => {
      at = value;
      gba.tilePositionY = at;
    };
    pan(348);
    await wait(scene, 20);
    await flashScreen(ctx, add, 2);
    await signal.play(data.signal.send, 80, () => audio?.playSound('se_m_heal_bell'));
    await frames(() => {
      pan(at - 1);
      return at === 316;
    });
    const light = add(new Light(scene, data, 120, 80, true, DEPTH + 6, () => audio?.playSound('se_m_swagger2')));
    await frames(() => {
      pan(at - 3);
      return at <= 166;
    });
    await frames(() => {
      light.move(0, -2);
      return light.y < -8;
    });
    await fade(true);
    light.destroy();
    gba.setVisible(false);

    // --- El cruce: las dos luces pasan y en la columna blanca se ven los dos Pokémon.
    const up = add(new Light(scene, data, 111, 170, false, DEPTH + 6));
    const down = add(new Light(scene, data, 129, -10, false, DEPTH + 6));
    const cross = (): void => {
      up.move(0, -3);
      down.move(0, 3);
    };
    void fade(false).then(() => audio?.playSound('se_warp_out'));
    await frames(() => {
      cross();
      return up.y <= 170 - 90;
    });
    up.still = down.still = true;
    const column = add(scene.add.image(0, 0, 'trade:crossing').setOrigin(0).setDepth(DEPTH + 4).setCrop(120, 0, 0, 160));
    const open = (half: number): void => void column.setCrop(120 - half, 0, half * 2, 160);
    void frames((n) => {
      open(Math.min(40, n * 5));
      return n >= 8;
    });
    await wait(scene, 4);
    leaving.setVisible(true).setScale(1).setAlpha(1).setPosition(40, 192).setFlipX(!speciesAnimation(scene, sent.species)?.noFlip).setDepth(DEPTH + 10);
    const arriving = add(scene.add.sprite(200, -32, received.key, 0).setDepth(DEPTH + 10));
    await frames((n) => {
      leaving.y -= 3;
      arriving.y += 3;
      if (n === 53) audio?.playSound('se_warp_in');
      return leaving.y < 192 - 222;
    });
    leaving.setVisible(false);
    arriving.setVisible(false);
    up.still = down.still = false;
    void frames((n) => {
      open(Math.max(0, 40 - n * 5));
      return n >= 8;
    });
    await frames(() => {
      cross();
      return up.y <= 170 - 222;
    });
    up.destroy();
    down.destroy();
    await fade(true);
    column.destroy();

    // --- La luz que llega baja hasta la consola.
    pan(166);
    gba.setVisible(true);
    const incoming = add(new Light(scene, data, 120, -20, true, DEPTH + 6, () => audio?.playSound('se_m_swagger2')));
    await fade(false);
    await frames(() => {
      incoming.move(0, 4);
      return incoming.y >= 64;
    });
    let signalled: Promise<void> = Promise.resolve();
    await frames((n) => {
      pan(Math.min(316, at + 3));
      signal.scroll(412 + 3 * (n + 1));
      if (n === 9) signalled = signal.play(data.signal.receive, null, () => audio?.playSound('se_m_heal_bell'));
      return at === 316;
    });
    incoming.destroy();
    await signalled;
    await wait(scene, 10);
    await frames(() => {
      pan(at + 1);
      return at === 348;
    });
    await flashScreen(ctx, add, 8);
    gba.setVisible(false);
    audio?.playSound('se_m_sand_attack');
    close.setVisible(true);
    await frames((n) => {
      const size = Math.min(0x400, 128 + 0x34 * (n + 1));
      close.setScale(size / 128);
      return size === 0x400;
    });
    await fade(true);

    // --- La bola cae, bota y sale el nuevo.
    close.setVisible(false);
    platform.setVisible(true);
    await fade(false);
    const landing = add(scene.add.sprite(120, -8, 'trade:pokeball', 0).setDepth(DEPTH + 12));
    const shine = add(scene.add.sprite(120, -8, 'trade:pokeball', 0).setTintFill(0xffffff).setDepth(DEPTH + 13));
    let step = 0;
    await frames((n) => {
      const width = n < 5 ? 96 : Math.min(256, 96 + 8 * (n - 4));
      if (step === 0) {
        landing.y += 4;
        if (landing.y > 74) {
          step = 0x16;
          audio?.playSound('se_ball_bounce_1');
        }
      } else {
        const sound = ({ 0x42: 2, 0x5c: 3, 0x6b: 4 } as Readonly<Record<number, number>>)[step];
        if (sound) audio?.playSound(`se_ball_bounce_${sound}`);
        landing.y += bounce(step++);
      }
      landing.setFrame(spin(n, 2)).setScale(width / 256, 1);
      shine.setPosition(landing.x, landing.y).setScale(width / 256, 1).setAlpha(Math.max(0, 1 - n / 27));
      return step >= 0x6c;
    });
    shine.destroy();
    landing.destroy();
    const newMon = add(scene.add.sprite(120, 60 + received.y, received.key, 0).setDepth(DEPTH + 10).setVisible(false));
    const last = add(scene.add.image(120, 84, 'trade:ball', 0).setDepth(DEPTH + 12));
    say(tr('gText_XSentOverY', view.names));
    await wait(scene, 20);
    const cried = audio?.playCry(received.species);
    await releaseMon(ballHost, last, newMon, 120, 84);
    void animateFront(scene, newMon, received.species);
    await Promise.all([wait(scene, 30), cried]);
    await wait(scene, 10);
    if (view.fanfare) void audio?.playFanfare(view.fanfare);
    await wait(scene, 240);
    say(tr('gText_TakeGoodCareOfX', view.names));
    await wait(scene, 60);
    await ctx.input.next(['a']);
    await fade(true);
  } finally {
    for (const o of objects) o.destroy();
  }
};

/** Los dibujos de la bola que gira: doce de tres fotogramas, `turns` vueltas de más, y se queda en el primero. */
const spin = (n: number, turns: number): number => (n < 36 * (turns + 1) ? Math.floor(n / 3) % 12 : 0);

/** El dibujo que toca a ese Pokémon y su altura. */
const lookOf = (ctx: MenuContext, mon: PokemonData): { readonly species: string; readonly key: string; readonly path: string; readonly y: number } => {
  const species = lookSpecies(ctx.catalog, mon);
  const id = appearanceSpeciesId(species, mon.speciesId, mon.personality);
  const path = (mon.shiny ? species?.sprites.frontShiny : species?.sprites.front) ?? `pokemon/${mon.speciesId}/front.png`;
  return { species: id, key: `trade:mon:${path}`, path, y: species?.battlePic?.frontY ?? 0 };
};

/** SpriteCB_TradePokeball: la bola se abre y el Pokémon se encoge hasta ella (BATTLER_AFFINE_RETURN). */
const backToBall = async (host: BallFxHost, ball: Phaser.GameObjects.Image, mon: Phaser.GameObjects.Sprite): Promise<void> => {
  const { scene } = host;
  void openParticles(host, ball.x, ball.y - 5, mon.depth + 1);
  const home = mon.y;
  await everyFrame(scene, (n) => {
    ball.setFrame(n < 5 ? 1 : 2);
    if (n === 10) host.sound('se_ball_trade');
    const size = n < 18 ? 256 - 2 * (n + 1) : 220 - 16 * (n - 17);
    mon.setScale(Math.max(0, size) / 256).setY(home - Math.floor((96 * (n + 1)) / 256));
    // LaunchBallFadeMonTask: se tapa del color de la bola.
    if (n === 12) mon.setTintFill(host.styles['poke']?.color ?? 0xffffff);
    return n >= 32;
  }).done;
  mon.setVisible(false).clearTint().setScale(1);
  await everyFrame(scene, (n) => {
    ball.setFrame(n < 5 ? 1 : 0);
    return n >= 9;
  }).done;
};

/** SpriteCB_GbaScreen: la pantalla parpadea `loops` veces de más. */
const flashScreen = async (ctx: MenuContext, add: <T extends { destroy(): void }>(o: T) => T, loops: number): Promise<void> => {
  const screen = add(ctx.scene.add.sprite(120, 80, 'trade:screen', 0).setFlip(true, true).setDepth(DEPTH + 5));
  const order = [0, 1, 2, 3, 2, 1, 0];
  await everyFrame(ctx.scene, (n) => {
    if (n % 15 === 14) ctx.audio?.playSound('se_m_minimize');
    screen.setFrame(order[Math.floor(n / 2) % order.length] ?? 0);
    return n >= order.length * 2 * (loops + 1) - 1;
  }).done;
  screen.destroy();
};

/** La luz que viaja: el núcleo, que cambia de color, y su halo, que late (SpriteCB_LinkMonGlow y LinkMonShadow). */
class Light {
  still = false;
  private readonly core: Phaser.GameObjects.Sprite;
  private readonly body: Phaser.GameObjects.Sprite;
  private readonly glow: Phaser.GameObjects.Image | null;
  private readonly run: { stop(): void };

  /** `small`: la del viaje, con halo; sin él, la grande del cruce. */
  constructor(scene: Phaser.Scene, data: TradeSceneData, x: number, public y: number, small: boolean, depth: number, beat?: () => void) {
    const frame = small ? 1 : 0;
    this.glow = small ? scene.add.image(x, y, 'trade:glow').setDepth(depth).setAlpha(0.75) : null;
    this.body = scene.add.sprite(x, y, 'trade:shadow', frame).setFlip(true, true).setDepth(depth + 1);
    this.core = scene.add.sprite(x, y, 'trade:shadow_core', frame).setFlip(true, true).setDepth(depth + 2);
    let color = 0;
    this.run = everyFrame(scene, (n) => {
      if (!this.still) {
        color = (color + 1) % Math.max(1, data.coreColors.length);
        this.core.setTint(data.coreColors[color] ?? 0xffffff);
      }
      // AFFINEANIMCMD_FRAME(-10, -10, 0, 5) y de vuelta.
      const t = (n % 10) + 1;
      this.glow?.setScale((256 - 10 * (t <= 5 ? t : 10 - t)) / 256);
      if (n % 10 === 9) beat?.();
      return false;
    });
  }

  /** Mueve la luz. */
  move(dx: number, dy: number): void {
    this.y += dy;
    for (const o of [this.glow, this.body, this.core]) o?.setPosition(o.x + dx, this.y);
  }

  /** Quita la luz. */
  destroy(): void {
    this.run.stop();
    this.glow?.destroy();
    this.body.destroy();
    this.core.destroy();
  }
}

/** La señal (Task_AnimateWirelessSignal): una capa cuya paleta cambia, por detrás de la consola. */
class Signal {
  private static readonly KEY = 'trade:signal_canvas';
  /** Dos copias, una debajo de otra: la capa da la vuelta cada 256 píxeles. */
  private readonly images: readonly Phaser.GameObjects.Image[] = [];
  private readonly canvas: Phaser.Textures.CanvasTexture | null = null;
  private readonly indexes: Uint8Array = new Uint8Array(0);
  private run: { stop(): void } | null = null;

  constructor(private readonly scene: Phaser.Scene, private readonly data: TradeSceneData, depth: number) {
    const { textures } = scene;
    if (!textures.exists('trade:signal')) return;
    if (textures.exists(Signal.KEY)) textures.remove(Signal.KEY);
    this.canvas = textures.createCanvas(Signal.KEY, 256, 256);
    if (!this.canvas) return;
    const { context } = this.canvas;
    context.drawImage(textures.get('trade:signal').getSourceImage() as CanvasImageSource, 0, 0);
    const pixels = context.getImageData(0, 0, 256, 256).data;
    this.indexes = Uint8Array.from({ length: 256 * 256 }, (_, i) => (pixels[i * 4 + 3] ? Math.round((pixels[i * 4] ?? 0) / 16) : 0));
    this.paint(null);
    this.images = [0, 1].map(() => scene.add.image(0, 0, Signal.KEY).setOrigin(0).setDepth(depth).setVisible(false));
  }

  /** Pinta la señal con esos colores; `null`, los suyos. */
  private paint(palette: readonly number[] | null): void {
    if (!this.canvas) return;
    const { context } = this.canvas;
    const pixels = context.createImageData(256, 256);
    const out = new Uint32Array(pixels.data.buffer);
    this.indexes.forEach((p, i) => {
      const c = palette?.[p] ?? 0;
      out[i] = p && palette ? (0xff000000 | ((c & 0xff) << 16) | (c & 0xff00) | (c >> 16)) >>> 0 : 0;
    });
    context.putImageData(pixels, 0, 0);
    this.canvas.refresh();
  }

  /** Desplaza la señal. */
  scroll(y: number): void {
    this.images.forEach((image, i) => image.setY(i * 256 - (y & 255)));
  }

  /** `y`: dónde empieza a verse la capa, o null si ya se está moviendo. */
  play(palettes: readonly (readonly number[])[], y: number | null, beat: () => void): Promise<void> {
    if (y !== null) this.scroll(y);
    for (const image of this.images) image.setVisible(true);
    const { steps } = this.data.signal;
    let at = 0;
    let timer = 0;
    const run = everyFrame(this.scene, () => {
      const [palette, frames] = steps[at] ?? [16, 0];
      if (timer === 0) {
        this.paint(palettes[palette] ?? null);
        if (palette === 0) beat();
      }
      if (timer++ >= frames) {
        at++;
        timer = 0;
      }
      return at >= steps.length;
    });
    this.run = run;
    return run.done.then(() => this.images.forEach((image) => image.active && image.setVisible(false)));
  }

  /** Quita la señal. */
  destroy(): void {
    this.run?.stop();
    for (const image of this.images) image.destroy();
  }
}
