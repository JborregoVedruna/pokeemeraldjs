import Phaser from 'phaser';
import { text as tr, type CreditsView } from '@pokejs/core';
import { measureText } from '../gba/GbaFonts';
import { isActionHeld } from '../input/KeyMap';
import { GbaText } from '../gba/GbaText';
import { BLACK, ScreenFade, WHITE, everyFrame } from './screenFx';
import { MENU_DEPTH, textureKey, type MenuContext } from './ui';

const DATA_KEY = 'credits:data';

interface Mover {
  readonly image: string;
  readonly x: number;
  readonly y: number;
  readonly xOff: number;
  readonly vertical: boolean;
}

interface SceneData {
  readonly bg1: string;
  readonly bg2: string;
  readonly bg3: string;
  readonly bg2b?: string;
  readonly bg3b?: string;
  readonly cycle?: 'swap';
  readonly movers: readonly Mover[];
}

interface CreditsData {
  /** La música y la del final. */
  readonly music: string;
  readonly endMusic: string;
  readonly scenes: Readonly<Record<SceneName, SceneData>>;
  readonly riders: Readonly<Record<'male' | 'female', { readonly sheet: string; readonly bike: string }>>;
  readonly monsBg: string;
  readonly monBgColors: readonly number[];
  readonly monSpritePos: readonly (readonly [number, number])[];
  readonly monSlides: number;
  readonly theEnd: string;
  readonly theEndBlank: string;
  readonly pages: readonly (readonly { readonly text: string; readonly title: boolean }[])[];
  readonly textColors: { readonly title: { fg: number; shadow: number }; readonly normal: { fg: number; shadow: number } };
  readonly fadeColors: { readonly bike: number; readonly mons: number };
}

type SceneName = 'ocean_morning' | 'ocean_sunset' | 'forest_rival_arrive' | 'forest_catch_rival' | 'city_night';
const SCENES: readonly SceneName[] = ['ocean_morning', 'ocean_sunset', 'forest_rival_arrive', 'forest_catch_rival', 'city_night'];

/** Sin(angle, amplitude) de trig.c: gSineTable (256 pasos por vuelta) × amplitud / 256. */
const sin = (idx: number, amplitude: number): number => Math.trunc((amplitude * Math.trunc(Math.sin(((idx & 0xff) / 256) * Math.PI * 2) * 256)) / 256);

/** Una animación de sprite (ANIMCMD_FRAME…): los dibujos y sus duraciones; `loop` = ANIMCMD_JUMP(0). */
interface Anim {
  readonly frames: readonly number[];
  readonly duration: number | readonly number[];
  readonly loop: boolean;
}
/** Una animación con esos fotogramas y lo que dura cada uno. */
const anim = (frames: number[], duration: number | number[], loop = true): Anim => ({ frames, duration, loop });
/** sAnims_Player y sAnims_Rival de credits.c (los dibujos son los tiles / 64). */
const PLAYER_ANIMS: readonly Anim[] = [anim([0, 1, 2, 3], 8), anim([0, 1, 2, 3], 4), anim([4, 5, 6], 4, false), anim([6, 5, 4, 4], 30, false)];
const RIVAL_ANIMS: readonly Anim[] = [anim([0, 1, 2, 3], 8), anim([0, 1, 2, 3], 4), anim([0], 4, false)];

/** Lleva la animación de un sprite de los créditos. */
class Animator {
  private current = -1;
  private index = 0;
  private timer = 0;
  constructor(private readonly anims: readonly Anim[]) {}
  /** StartSpriteAnimIfDifferent. */
  start(n: number): void {
    if (n === this.current) return;
    this.current = n;
    this.index = 0;
    this.timer = 0;
  }
  /** Avanza un fotograma y devuelve el dibujo. */
  step(): number {
    const a = this.anims[this.current] ?? this.anims[0]!;
    const d = typeof a.duration === 'number' ? a.duration : (a.duration[this.index] ?? 1);
    if (++this.timer >= d) {
      this.timer = 0;
      if (this.index < a.frames.length - 1) this.index++;
      else if (a.loop) this.index = 0;
    }
    return a.frames[this.index] ?? 0;
  }
}

/**
 * Créditos (credits.c): la música, las páginas de nombres que se encienden desde el verde (Task_UpdatePage), cinco
 * escenas en bici con el rival (Task_BikeScene, SpriteCB_Player/Rival, el paisaje de intro_credits_graphics.c) y,
 * entre ellas, cuatro tandas de Pokémon capturados (Task_ShowMons, DeterminePokemonToShow); al final, los dos se van,
 * "THE END" y, con un botón o a los 7200 fotogramas, todo a blanco. Si ya se había terminado antes, B los acelera.
 */
export const runCredits = async (ctx: MenuContext, view: CreditsView): Promise<void> => {
  const { scene, catalog } = ctx;
  const depth = MENU_DEPTH + 40;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/credits.json'));
  });
  const data = scene.cache.json.get(DATA_KEY) as CreditsData | undefined;
  if (!data) return;
  const playerKey: 'male' | 'female' = view.gender === 'female' ? 'female' : 'male';
  const rivalKey: 'male' | 'female' = view.gender === 'female' ? 'male' : 'female';
  const monsToShow = pickMons(view, catalog, data.monSlides);
  const monPics = monsToShow.map((id) => catalog.species.get(id as never)?.sprites.front).filter((p): p is string => !!p);
  await ctx.load(() => {
    const images = new Set<string>([data.monsBg, data.theEnd, data.theEndBlank]);
    for (const s of SCENES) {
      const d = data.scenes[s];
      for (const p of [d.bg1, d.bg2, d.bg3, d.bg2b, d.bg3b, ...d.movers.map((m) => m.image)]) if (p) images.add(p);
    }
    for (const p of images) if (!scene.textures.exists(textureKey(p))) scene.load.image(textureKey(p), ctx.asset(p));
    for (const who of [playerKey, rivalKey]) {
      const r = data.riders[who];
      if (!scene.textures.exists(textureKey(r.sheet))) scene.load.spritesheet(textureKey(r.sheet), ctx.asset(r.sheet), { frameWidth: 64, frameHeight: 64 });
      if (!scene.textures.exists(textureKey(r.bike))) scene.load.spritesheet(textureKey(r.bike), ctx.asset(r.bike), { frameWidth: 64, frameHeight: 32 });
    }
    for (const p of new Set(monPics)) if (!scene.textures.exists(textureKey(p))) scene.load.spritesheet(textureKey(p), ctx.asset(p), { frameWidth: 64, frameHeight: 64 });
  });

  const fade = new ScreenFade(scene, BLACK, 1);
  const root = scene.add.container(0, 0).setScrollFactor(0).setDepth(depth);
  const layer = scene.add.container(0, 0);
  root.add([scene.add.rectangle(0, 0, 240, 160, BLACK).setOrigin(0), layer]);
  const textLayer = scene.add.container(0, 0);
  root.add(textLayer);
  ctx.audio?.playMusic(data.music, { loop: false });

  // ---- Estado de la escena de la bici (gIntroCredits_MovingScenery*) y los sprites.
  const V_BASE = 34;
  let vOffset = 0;
  let sceneNum: SceneName = 'ocean_morning';
  let mode: 'bike' | 'mons' = 'bike';
  let nextMode: 'bike' | 'mons' | null = null;
  let frameCount = 0;
  type Rider = { s: Phaser.GameObjects.Sprite; bike: Phaser.GameObjects.Sprite; anim: Animator; bikeAnim: Animator; x: number; y2: number; state: number; t7: number };
  let bike: {
    bg1: Phaser.GameObjects.TileSprite; bg2: Phaser.GameObjects.TileSprite; bg3: Phaser.GameObjects.TileSprite;
    pos: [number, number, number]; speeds: [number, number, number]; bg2Bob: boolean; data: SceneData;
    movers: { s: Phaser.GameObjects.Image; x: number; m: Mover }[];
    player: Rider; rival: Rider;
    task: { state: number; sinIdx: number; delay: number }; palTimer: number;
  } | null = null;
  let mons: {
    slides: { mon: Phaser.GameObjects.Sprite; bg: Phaser.GameObjects.Rectangle; pos: number; state: number; size: number; hold: number; blend: number; t7: number }[];
    task: { state: number; delay: number };
  } | null = null;
  let printedPage = false;
  let imgCounter = 0;
  let nextImgPos = 0;
  let currShownMon = 0;

  const makeRider = (who: 'male' | 'female', anims: readonly Anim[], x: number): Rider => {
    const r = data.riders[who];
    const bikeSprite = scene.add.sprite(x, 54, textureKey(r.bike), 0);
    const s = scene.add.sprite(x, 46, textureKey(r.sheet), 0);
    layer.add([bikeSprite, s]);
    return { s, bike: bikeSprite, anim: new Animator(anims), bikeAnim: new Animator([anim([0, 1, 2, 3], 8)]), x, y2: 0, state: 0, t7: 0 };
  };

  /** LoadBikeScene + SetBikeScene: el paisaje, los que pasan y dónde empiezan los dos. */
  const loadBike = (name: SceneName): void => {
    layer.removeAll(true);
    const d = data.scenes[name];
    const tile = (key: string): Phaser.GameObjects.TileSprite => scene.add.tileSprite(0, 0, 240, 160, textureKey(key)).setOrigin(0);
    const bg3 = tile(d.bg3);
    layer.add(bg3);
    const movers = d.movers.map((m) => ({ s: scene.add.image(m.x, m.y, textureKey(m.image)), x: m.x, m }));
    layer.add(movers.map((m) => m.s));
    const bg2 = tile(d.bg2);
    const bg1 = tile(d.bg1);
    layer.add([bg2, bg1]);
    // CreateBicycleBgAnimationTask(modo, velocidades): el mar casi quieto; árboles y casas a 1/8 de píxel.
    const ocean = name === 'ocean_morning' || name === 'ocean_sunset';
    const speeds: [number, number, number] = [0x2000, ocean ? 0x20 : 0x200, 8];
    const start: Record<SceneName, [number, number]> = {
      ocean_morning: [272, 272], ocean_sunset: [120, 272], forest_rival_arrive: [120, 272], forest_catch_rival: [120, -32], city_night: [88, 152],
    };
    const [px, rx] = start[name];
    const player = makeRider(playerKey, PLAYER_ANIMS, px);
    const rival = makeRider(rivalKey, RIVAL_ANIMS, rx);
    bike = {
      bg1, bg2, bg3, pos: [0, 0, 8], speeds, bg2Bob: !ocean, data: d, movers, player, rival,
      task: { state: 0, sinIdx: name === 'forest_rival_arrive' ? 69 : 0, delay: 0 }, palTimer: 0,
    };
    vOffset = 0;
    mons = null;
  };

  /** Task_LoadShowMons: la hierba de Birch (BG3, VOFS 32) y las diapositivas. */
  const loadMons = (): void => {
    layer.removeAll(true);
    layer.add(scene.add.tileSprite(0, 0, 240, 160, textureKey(data.monsBg)).setOrigin(0).setTilePosition(0, 32));
    bike = null;
    mons = { slides: [], task: { state: 1, delay: 0 } };
  };

  // ---- Páginas (Task_UpdatePage).
  const page = { state: 0, delay: 0, current: 0 };
  let pageText: GbaText[] = [];
  let textAlpha = 0;
  let textFade: { from: number; to: number; t: number } | null = null;
  const printPage = (n: number): void => {
    for (const t of pageText) t.destroy();
    pageText = (data.pages[n] ?? []).map((e, i) => {
      const value = tr(e.text);
      const colors = e.title ? data.textColors.title : data.textColors.normal;
      // GetStringCenterAlignXOffsetWithLetterSpacing(FONT_NORMAL, …, 240, 1) en la ventana de y = 72.
      const width = measureText('normal', value) + [...value].length;
      const t = new GbaText(scene, Math.floor((240 - width) / 2), 72 + 5 + i * 16, value, { colors, letterSpacing: 1 });
      textLayer.add(t);
      return t;
    });
  };
  const setTextAlpha = (a: number): void => {
    textAlpha = a;
    for (const t of pageText) t.setAlpha(a);
  };

  // ---- Fundido de la pantalla (BeginNormalPaletteFade: 2 pasos de 16 por cada `delay`+1 fotogramas).
  let screen: { to: number; delay: number; t: number; from: number } | null = null;
  let level = 1;
  let fadeColor = BLACK;
  const fadeScreen = (to: number, delay = 0, color = BLACK): void => {
    screen = { to, delay, t: 0, from: level };
    fadeColor = color;
    fade.set(color, level);
  };
  const fading = (): boolean => screen !== null;

  let main: 'wait_fade' | 'main' | 'ready_bike' | 'ready_mons' | 'end1' | 'end2' | 'end3' | 'end4' | 'end5' | 'end6' | 'reset' = 'wait_fade';
  let endCredits = false;
  let theEndDelay = 0;
  let endDelay = 0;
  let endImage: Phaser.GameObjects.Image | null = null;
  let resolveDone: () => void = () => undefined;
  const done = new Promise<void>((r) => (resolveDone = r));
  let anyKey = false;
  void ctx.input.next(['a', 'b', 'start', 'select', 'up', 'down', 'left', 'right', 'l', 'r']).then(() => (anyKey = true));

  // La primera escena: el mar por la mañana, con la bici quieta (tState = 40) hasta la segunda página.
  loadBike('ocean_morning');
  if (bike) (bike as { task: { state: number } }).task.state = 40;
  fadeScreen(0);

  const stepBike = (): void => {
    if (!bike) return;
    const b = bike;
    // Task_CycleSceneryPalette.
    if (sceneNum === 'ocean_morning' && b.palTimer !== 0x7fff && page.current === 2) {
      b.task.state = 20;
      b.palTimer = 0x7fff;
    }
    if (sceneNum === 'forest_rival_arrive' && b.palTimer !== 0x7fff && (b.task.sinIdx & -128) === 640) {
      b.task.state = 1;
      b.palTimer = 0x7fff;
    }
    if (sceneNum === 'forest_catch_rival' && b.palTimer !== 0x7fff) {
      if (b.palTimer === 584) {
        b.task.state = 10;
        b.palTimer = 0x7fff;
      } else b.palTimer++;
    }
    if (b.data.cycle && !fading() && (frameCount & 3) === 0) {
      const alt = sceneNum === 'city_night' ? (frameCount & 4) === 0 : (frameCount & 7) === 0 ? b.bg3.texture.key === textureKey(b.data.bg3) : b.bg3.texture.key !== textureKey(b.data.bg3);
      if (b.data.bg3b && b.data.bg2b) {
        b.bg3.setTexture(textureKey(alt ? b.data.bg3b : b.data.bg3));
        b.bg2.setTexture(textureKey(alt ? b.data.bg2b : b.data.bg2));
      }
    }
    // Task_BikeScene.
    const t = b.task;
    switch (t.state) {
      case 0:
        vOffset = sin((t.sinIdx >> 1) & 0x7f, 12);
        t.sinIdx++;
        break;
      case 1:
        if (vOffset !== 0) {
          vOffset = sin((t.sinIdx >> 1) & 0x7f, 12);
          t.sinIdx++;
        } else {
          b.player.state = 2;
          t.sinIdx = 0;
          t.state++;
        }
        break;
      case 2:
        if (t.sinIdx < 64) {
          t.sinIdx++;
          vOffset = sin(t.sinIdx & 0x7f, 20);
        } else t.state++;
        break;
      case 3:
        b.player.state = 3;
        b.rival.state = 1;
        t.delay = 120;
        t.state++;
        break;
      case 4:
        if (t.delay !== 0) t.delay--;
        else {
          t.sinIdx = 64;
          t.state++;
        }
        break;
      case 5:
        if (t.sinIdx > 0) {
          t.sinIdx--;
          vOffset = sin(t.sinIdx & 0x7f, 20);
        } else {
          b.player.state = 1;
          t.state++;
        }
        break;
      case 6:
        t.state = 50;
        break;
      case 10:
        b.rival.state = 2;
        t.state = 50;
        break;
      case 20:
        b.player.state = 4;
        t.state = 50;
        break;
      case 30:
        b.player.state = 5;
        b.rival.state = 3;
        t.state = 50;
        break;
      case 50:
        t.state = 0;
        break;
    }
    // Task_BicycleBgAnimation: 16.16 hacia la izquierda (el paisaje va a la derecha).
    for (let i = 0; i < 3; i++) b.pos[i] = b.pos[i]! - (b.speeds[i]! * 16) / 0x10000;
    b.bg1.setTilePosition(Math.floor(b.pos[0]), V_BASE + vOffset);
    b.bg2.setTilePosition(Math.floor(b.pos[1]), V_BASE + (b.bg2Bob ? vOffset : 0));
    b.bg3.setTilePosition(Math.floor(b.pos[2]), V_BASE);
    // SpriteCB_MovingScenery.
    for (const m of b.movers) {
      m.x += m.m.xOff / 0x10000;
      if (m.x >= 256) m.x = -32;
      m.s.setPosition(Math.floor(m.x), m.m.y - (V_BASE + (m.m.vertical ? vOffset : 0)));
    }
    // SpriteCB_Player.
    const p = b.player;
    switch (p.state) {
      case 0: p.anim.start(0); break;
      case 1: p.anim.start(1); if (p.x > -32) p.x--; break;
      case 2: p.anim.start(2); break;
      case 3: p.anim.start(3); break;
      case 4: p.anim.start(0); if (p.x > 120) p.x--; break;
      case 5: p.anim.start(0); if (p.x > -32) p.x--; break;
    }
    // SpriteCB_Rival.
    const r = b.rival;
    switch (r.state) {
      case 0: r.y2 = 0; r.anim.start(0); break;
      case 1:
        r.anim.start(r.x > 200 ? 1 : 2);
        if (r.x > -32) r.x -= 2;
        r.y2 = -vOffset;
        break;
      case 2:
        r.t7++;
        r.anim.start(0);
        if ((r.t7 & 3) === 0) r.x++;
        break;
      case 3: r.anim.start(0); if (r.x > -32) r.x--; break;
    }
    for (const rider of [p, r]) {
      rider.s.setFrame(rider.anim.step()).setPosition(rider.x, 46 + rider.y2);
      rider.bike.setFrame(rider.bikeAnim.step()).setPosition(rider.x, 54 + rider.y2);
    }
  };

  const stepMons = (): void => {
    if (!mons) return;
    const m = mons;
    // Task_ShowMons.
    switch (m.task.state) {
      case 1:
        if (!(nextImgPos === 0 && !printedPage)) m.task.state++;
        break;
      case 2: {
        if (imgCounter === data.monSlides || main !== 'main') break;
        const species = monsToShow[currShownMon];
        const pic = species ? catalog.species.get(species as never)?.sprites.front : undefined;
        const [x, y] = data.monSpritePos[nextImgPos] ?? [120, 36];
        if (pic) {
          const bg = scene.add.rectangle(x, y, 64, 64, data.monBgColors[nextImgPos] ?? WHITE).setVisible(false);
          const mon = scene.add.sprite(x, y, textureKey(pic), 0).setVisible(false);
          layer.add([bg, mon]);
          const hold = currShownMon < monsToShow.length - 1 ? 50 : 512;
          m.slides.push({ mon, bg, pos: nextImgPos + 1, state: 0, size: 16, hold, blend: 16, t7: 0 });
        }
        currShownMon = currShownMon < monsToShow.length - 1 ? currShownMon + 1 : 0;
        imgCounter++;
        nextImgPos = nextImgPos === 2 ? 0 : nextImgPos + 1;
        m.task.delay = 50;
        m.task.state++;
        break;
      }
      case 3:
        if (m.task.delay !== 0) m.task.delay--;
        else m.task.state = 1;
        break;
    }
    // SpriteCB_CreditsMon (y su fondo de color, que la sigue).
    for (let i = m.slides.length - 1; i >= 0; i--) {
      const s = m.slides[i]!;
      s.t7++;
      switch (s.state) {
        case 0:
          s.size = 16;
          s.mon.setVisible(true);
          s.bg.setVisible(true);
          s.state = 1;
          break;
        case 1:
          if (s.size < 256) s.size += 8;
          else s.state++;
          if (s.pos === 1) {
            if ((s.t7 & 3) === 0) s.mon.y++;
            s.mon.x -= 2;
          } else if (s.pos === 3) {
            if ((s.t7 & 3) === 0) s.mon.y++;
            s.mon.x += 2;
          }
          break;
        case 2:
          if (s.hold !== 0) s.hold--;
          else {
            s.blend = 16;
            s.state++;
          }
          break;
        case 3:
          if (s.blend !== 0) {
            s.blend--;
            s.mon.setAlpha(s.blend / 16);
            s.bg.setAlpha(s.blend / 16);
          } else {
            s.mon.destroy();
            s.bg.destroy();
            m.slides.splice(i, 1);
            continue;
          }
          break;
      }
      const scale = Math.min(1, s.size / 256);
      s.mon.setScale(scale);
      s.bg.setScale(scale).setPosition(s.mon.x, s.mon.y);
    }
  };

  /** CheckChangeScene: cada PAGE_COUNT / 9 páginas, una tanda de Pokémon o la siguiente escena en bici. */
  const changeScene = (n: number): boolean => {
    const interval = Math.floor(data.pages.length / 9);
    const plan: Record<number, ['mons'] | ['bike', SceneName]> = {
      [interval]: ['mons'], [interval * 2]: ['bike', 'ocean_sunset'], [interval * 3]: ['mons'], [interval * 4]: ['bike', 'forest_rival_arrive'],
      [interval * 5]: ['mons'], [interval * 6]: ['bike', 'forest_catch_rival'], [interval * 7]: ['mons'], [interval * 8]: ['bike', 'city_night'],
    };
    const next = plan[n];
    if (!next) return false;
    nextMode = next[0];
    if (next[0] === 'bike') sceneNum = next[1];
    return true;
  };

  const stepPage = (): void => {
    switch (page.state) {
      case 0:
        if (!fading()) {
          page.state = 1;
          page.delay = 72;
          printedPage = false;
        }
        break;
      case 1:
        if (page.delay !== 0) page.delay--;
        else page.state++;
        break;
      case 2:
        if (main === 'main') {
          if (page.current < data.pages.length) {
            printPage(page.current);
            page.current++;
            page.state++;
            printedPage = true;
            setTextAlpha(0);
            textFade = { from: 0, to: 1, t: 0 };
            return;
          }
          page.state = 10;
          return;
        }
        printedPage = false;
        break;
      case 3:
        if (!textFade) {
          page.delay = 115;
          page.state++;
        }
        break;
      case 4:
        if (page.delay !== 0) {
          page.delay--;
          break;
        }
        if (changeScene(page.current)) {
          page.state++;
          break;
        }
        page.state++;
        textFade = { from: textAlpha, to: 0, t: 0 };
        break;
      case 5:
        if (!textFade && !fading()) {
          for (const t of pageText) t.destroy();
          pageText = [];
          page.state = 2;
        }
        break;
      case 10:
        endCredits = true;
        page.state = 11;
        break;
    }
  };

  const step = (): boolean => {
    frameCount++;
    // Fundido de pantalla.
    if (screen) {
      const s = screen;
      s.t++;
      const steps = Math.floor(s.t / (s.delay + 1));
      const k = Math.min(1, (steps * 2) / 16);
      level = s.from + (s.to - s.from) * k;
      fade.set(fadeColor, level);
      if (k >= 1) screen = null;
    }
    // Fundido de las páginas (BeginNormalPaletteFade(0x300, 0, …)): 8 fotogramas.
    if (textFade) {
      textFade.t++;
      const k = Math.min(1, textFade.t / 8);
      setTextAlpha(textFade.from + (textFade.to - textFade.from) * k);
      if (k >= 1) textFade = null;
    }
    switch (main) {
      case 'wait_fade':
        if (!fading()) main = 'main';
        break;
      case 'main':
        if (endCredits) {
          if (bike) bike.task.state = 30;
          theEndDelay = 256;
          main = 'end1';
        } else if (nextMode === 'bike' || nextMode === 'mons') {
          mode = nextMode;
          nextMode = null;
          fadeScreen(1);
          main = mode === 'bike' ? 'ready_bike' : 'ready_mons';
        }
        break;
      case 'ready_bike':
        if (!fading()) {
          loadBike(sceneNum);
          fadeScreen(0);
          main = 'wait_fade';
        }
        break;
      case 'ready_mons':
        if (!fading()) {
          loadMons();
          fadeScreen(0);
          main = 'wait_fade';
        }
        break;
      case 'end1':
        if (theEndDelay) theEndDelay--;
        else {
          fadeScreen(1, 12);
          main = 'end2';
        }
        break;
      case 'end2':
        if (!fading()) {
          layer.removeAll(true);
          textLayer.removeAll(true);
          bike = null;
          mons = null;
          endImage = scene.add.image(0, 0, textureKey(data.theEndBlank)).setOrigin(0);
          layer.add(endImage);
          fadeScreen(0, 8);
          endDelay = 235;
          main = 'end4';
        }
        break;
      case 'end4':
        if (!fading()) {
          if (endDelay) endDelay--;
          else {
            fadeScreen(1, 6);
            main = 'end5';
          }
        }
        break;
      case 'end5':
        if (!fading()) {
          endImage?.setTexture(textureKey(data.theEnd));
          level = 0;
          fade.set(BLACK, 0);
          endDelay = 7200;
          anyKey = false;
          void ctx.input.next(['a', 'b', 'start', 'select', 'up', 'down', 'left', 'right', 'l', 'r']).then(() => (anyKey = true));
          main = 'end6';
        }
        break;
      case 'end6':
        if (endDelay === 0 || anyKey) {
          ctx.audio?.stopMusic(1000);
          level = 0;
          fadeScreen(1, 8, WHITE);
          main = 'reset';
          break;
        }
        if (endDelay === 7144) ctx.audio?.stopMusic(500);
        if (endDelay === 6840) ctx.audio?.playMusic(data.endMusic, { loop: false });
        endDelay--;
        break;
      case 'reset':
        if (!fading()) {
          resolveDone();
          return true;
        }
        break;
    }
    if (main !== 'end4' && main !== 'end5' && main !== 'end6' && main !== 'reset') {
      stepBike();
      stepMons();
      if (page.state !== 11) stepPage();
    }
    return false;
  };

  const loop = everyFrame(scene, (n) => {
    const fast = view.replay && main === 'main' && isActionHeld('b');
    if (step()) return true;
    if (fast && step()) return true;
    void n;
    return false;
  });
  try {
    await done;
    loop.stop();
  } finally {
    ctx.input.cancel();
    root.destroy(true);
    fade.destroy();
  }
};

/**
 * DeterminePokemonToShow: las especies capturadas (en orden de la Pokédex nacional), NUM_MON_SLIDES elegidas al azar
 * sin repetir (si faltan, se repiten en orden) y el inicial siempre la última.
 */
const pickMons = (view: CreditsView, catalog: MenuContext['catalog'], slides: number): string[] => {
  const byDex = view.caught
    .map((id) => ({ id, dex: catalog.species.get(id as never)?.nationalDex ?? 0 }))
    .filter((m) => m.dex > 0)
    .sort((a, b) => a.dex - b.dex)
    .map((m) => m.id);
  const pool = [...byDex];
  const show: string[] = [];
  while (pool.length > 0 && show.length < slides) {
    const i = Math.floor(Math.random() * pool.length);
    show.push(pool[i]!);
    pool[i] = pool[pool.length - 1]!;
    pool.pop();
  }
  const starter = view.starter;
  if (show.length === 0) return starter ? [starter] : [];
  const count = show.length;
  for (let j = count, p = 0; j < slides; j++) {
    show.push(show[p]!);
    p = (p + 1) % count;
  }
  if (starter) {
    const at = show.indexOf(starter);
    if (at >= 0 && at < slides - 1 && count >= slides) show[at] = show[slides - 1]!;
    show[slides - 1] = starter;
  }
  return show;
};
