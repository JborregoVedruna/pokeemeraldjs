import Phaser from 'phaser';
import { formatScriptText, text as tr, type IntroData, type SaveSlotSummary } from '@pokejs/core';
import { GbaText } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import type { PadButton } from '../input/VirtualPad';
import { pickFromList, pickOption } from './CursorList';
import { runIntroMovie } from './IntroMovie';
import { runOptions } from './OptionsScreen';
import { slotLabel, slotName } from './SaveScreen';
import { SAVE_SLOTS, getLastSlot } from './settings';
import { MENU_DEPTH, destroyAll, textureKey, type MenuContext } from './ui';

export type TitleChoice = { readonly kind: 'continue'; readonly slot: string } | { readonly kind: 'new' };

export interface NewGameProfile {
  readonly gender: 'male' | 'female';
  readonly name: string;
}

/** Longitud máxima del nombre del jugador (PLAYER_NAME_LENGTH). */
const PLAYER_NAME_LENGTH = 7;
const FRAME_MS = 1000 / 60;
/** Capa del fundido de pantalla (por encima de todo lo de estas pantallas). */
const FADE_DEPTH = MENU_DEPTH + 400;

type Disposable = { destroy(): void };

// ------------------------------------------------------------------ utilidades

const wait = (scene: Phaser.Scene, frames: number): Promise<void> =>
  new Promise((resolve) => scene.time.delayedCall(frames * FRAME_MS, () => resolve()));

/** Espera `frames` o hasta que se pulse uno de `accept`; true si se pulsó. */
const waitOrPress = async (ctx: MenuContext, frames: number, accept: readonly PadButton[]): Promise<boolean> => {
  let timer: Phaser.Time.TimerEvent | null = null;
  const timeout = new Promise<false>((resolve) => {
    timer = ctx.scene.time.delayedCall(frames * FRAME_MS, () => resolve(false));
  });
  const pressed = ctx.input.next(accept).then(() => true as const);
  const result = await Promise.race([timeout, pressed]);
  if (result) (timer as Phaser.Time.TimerEvent | null)?.remove();
  else ctx.input.cancel();
  return result;
};

/** Ejecuta `step` una vez por fotograma (60 fps) hasta que devuelva true. */
const everyFrame = (scene: Phaser.Scene, step: (frame: number) => boolean | void): { stop(): void; done: Promise<void> } => {
  let acc = 0;
  let n = 0;
  let finish: () => void = () => undefined;
  const done = new Promise<void>((resolve) => (finish = resolve));
  const onUpdate = (_t: number, delta: number): void => {
    acc += delta;
    while (acc >= FRAME_MS) {
      acc -= FRAME_MS;
      if (step(n++) === true) {
        stop();
        return;
      }
    }
  };
  const stop = (): void => {
    scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
    finish();
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
  return { stop, done };
};

const tween = (scene: Phaser.Scene, config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> =>
  new Promise((resolve) => scene.tweens.add({ ...config, onComplete: () => resolve() }));

/** Fundido de toda la pantalla (BeginNormalPaletteFade): de `from` a `to` (0 = nada, 1 = color lleno). */
class ScreenFade {
  private readonly rect: Phaser.GameObjects.Rectangle;
  constructor(private readonly scene: Phaser.Scene, color: number, alpha: number) {
    this.rect = scene.add.rectangle(0, 0, 240, 160, color, 1).setOrigin(0).setScrollFactor(0).setDepth(FADE_DEPTH).setAlpha(alpha);
  }
  to(color: number, alpha: number, frames = 16): Promise<void> {
    this.rect.setFillStyle(color, 1);
    return tween(this.scene, { targets: this.rect, alpha, duration: frames * FRAME_MS });
  }
  set(color: number, alpha: number): void {
    this.rect.setFillStyle(color, 1).setAlpha(alpha);
  }
  destroy(): void {
    this.rect.destroy();
  }
}

const BLACK = 0x000000;
const WHITE = 0xffffff;
const rgb = ([r, g, b]: readonly [number, number, number]): number => (r << 16) | (g << 8) | b;

const loadImages = (ctx: MenuContext, paths: readonly string[]): Promise<void> =>
  ctx.load(() => {
    for (const p of paths) if (!ctx.scene.textures.exists(textureKey(p))) ctx.scene.load.image(textureKey(p), ctx.asset(p));
  });

const image = (ctx: MenuContext, path: string, x: number, y: number, depth: number): Phaser.GameObjects.Image =>
  ctx.scene.add.image(x, y, textureKey(path)).setOrigin(0).setScrollFactor(0).setDepth(depth);

const introData = async (ctx: MenuContext): Promise<IntroData | null> => (await ctx.app.queries.intro().catch(() => null)) ?? null;

// ------------------------------------------------------------------ copyright

/** Pantalla de copyright (CB2_InitCopyrightScreen): aparece, se mantiene y se va. */
const runCopyright = async (ctx: MenuContext, intro: IntroData, fade: ScreenFade): Promise<boolean> => {
  await loadImages(ctx, [intro.copyright]);
  const img = image(ctx, intro.copyright, 0, 0, MENU_DEPTH);
  try {
    fade.set(BLACK, 1);
    await fade.to(BLACK, 0);
    const pressed = await waitOrPress(ctx, 140, ['a', 'start', 'select']);
    await fade.to(BLACK, 1);
    return pressed;
  } finally {
    img.destroy();
  }
};

// ------------------------------------------------------------------ título

/**
 * Pantalla de título (title_screen.c): el logo aparece sobre blanco y brilla, baja el
 * rótulo "EMERALD VERSION", el logo sube, y salen Rayquaza, las nubes que se desplazan,
 * las marcas que laten, PRESS START parpadeando y el copyright. A o START: menú principal.
 */
const runTitleScreen = async (ctx: MenuContext, intro: IntroData, fade: ScreenFade): Promise<'pressed' | 'music_end'> => {
  const { scene } = ctx;
  const t = intro.title;
  await loadImages(ctx, [t.rayquaza, t.markings, t.clouds, t.logo, t.version, t.pressStart, t.copyright]);
  const objects: Disposable[] = [];
  const add = <T extends Disposable>(o: T): T => {
    objects.push(o);
    return o;
  };
  // Fondo blanco mientras solo está el logo (las fases 1 y 2 tienen apagados BG0 y BG1).
  const white = add(scene.add.rectangle(0, 0, 240, 160, WHITE).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH - 1));
  const rayquaza = add(image(ctx, t.rayquaza, 0, 0, MENU_DEPTH).setVisible(false));
  const markings = add(image(ctx, t.markings, 0, 0, MENU_DEPTH + 1).setVisible(false));
  // Nubes: BG1 a 6/16 sobre Rayquaza; se desplazan hacia arriba (una línea cada 4 fotogramas) con ondulación.
  const clouds = add(scene.add.tileSprite(0, 0, 240, 160, textureKey(t.clouds)).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH + 2).setAlpha(6 / 16).setVisible(false));
  const logo = add(image(ctx, t.logo, 29, 32, MENU_DEPTH + 3));
  const shine = add(scene.add.rectangle(-40, 0, 24, 160, WHITE, 0.6).setOrigin(0.5, 0).setScrollFactor(0).setDepth(MENU_DEPTH + 4).setBlendMode(Phaser.BlendModes.ADD).setVisible(false));
  const version = add(image(ctx, t.version, 66, 2 - 16, MENU_DEPTH + 5).setAlpha(0));
  const press = add(image(ctx, t.pressStart, 128 - 64 - 16, 108 - 4, MENU_DEPTH + 5).setVisible(false));
  const copyright = add(image(ctx, t.copyright, 128 - 64 - 16, 148 - 4, MENU_DEPTH + 5).setVisible(false));

  ctx.audio?.playMusic(t.music, { loop: false });
  const shineOnce = (): void => {
    shine.setVisible(true).setX(-24);
    void tween(scene, { targets: shine, x: 264, duration: 64 * FRAME_MS }).then(() => shine.setVisible(false));
  };

  try {
    // Fundido desde blanco con el logo solo.
    fade.set(WHITE, 1);
    void fade.to(WHITE, 0);
    shineOnce();
    // Fase 1 (256 fotogramas): el logo brilla dos veces más. Cualquier botón la salta.
    let skip = false;
    const phase1 = everyFrame(scene, (n) => {
      const left = 256 - n;
      if (left === 176) shineOnce();
      else if (left === 64) shineOnce();
      return left <= 0 || skip;
    });
    const watch = ctx.input.next(['a', 'b', 'start', 'select']).then(() => (skip = true));
    await phase1.done;
    // Fase 2 (144 fotogramas): baja "EMERALD VERSION" fundiéndose y sube el logo.
    let bg2Y = skip ? 0 : -32;
    let bannerY = skip ? 66 : 2;
    let blend = 64;
    if (!skip) {
      const phase2 = everyFrame(scene, (n) => {
        const counter = 144 - n;
        if (bannerY !== 66) bannerY++;
        if (blend > 0) blend--;
        if (!(counter & 1) && bg2Y !== 0) bg2Y++;
        version.setY(bannerY - 16).setAlpha(blend >= 32 ? 0 : blend >= 16 ? (32 - blend) / 16 : 1);
        logo.setY(-bg2Y);
        return counter <= 0 || skip;
      });
      await phase2.done;
    }
    ctx.input.cancel();
    void watch;
    version.setY(66 - 16).setAlpha(1);
    logo.setY(0);
    // Fase 3: aparecen Rayquaza, las nubes, PRESS START y el copyright.
    white.setVisible(false);
    rayquaza.setVisible(true);
    markings.setVisible(true);
    clouds.setVisible(true);
    press.setVisible(true);
    copyright.setVisible(true);
    let counter = 0;
    let bg1Y = 0;
    const phase3 = everyFrame(scene, () => {
      counter = (counter + 1) & 0xffff;
      if (counter & 1) bg1Y++;
      clouds.tilePositionY = bg1Y / 2;
      // ScanlineEffect_InitWave(…, 4, 4): ondulación horizontal suave de las nubes.
      clouds.tilePositionX = Math.round(Math.sin((counter / 4) * (Math.PI / 32)) * 2);
      // PRESS START: visible e invisible cada 16 fotogramas.
      press.setVisible((counter & 16) !== 0);
      // Marcas de Rayquaza (UpdateLegendaryMarkingColor): cambian cada 4 fotogramas.
      if (counter % 4 === 0) {
        const intensity = Math.cos(((counter & 0xff) / 256) * Math.PI * 2) * 0.5 + 0.5;
        const r = 31 - Math.trunc(intensity * 31);
        const g = 31 - Math.trunc(intensity * 22);
        markings.setTint((((r * 255) / 31) << 16) | (((g * 255) / 31) << 8) | Math.round((12 * 255) / 31));
      }
    });
    // Task_TitleScreenPhase3: si la música del título termina sin pulsar nada, se vuelve al copyright
    // (CB2_GoToCopyrightScreen) con un fundido a blanco.
    const ended = ctx.audio?.waitMusicEnd?.().then(() => 'music_end' as const) ?? new Promise<never>(() => undefined);
    const result = await Promise.race([ctx.input.next(['a', 'start']).then(() => 'pressed' as const), ended]);
    if (result === 'music_end') ctx.input.cancel();
    phase3.stop();
    if (result === 'pressed') ctx.audio?.stopMusic(267);
    await fade.to(WHITE, 1);
    return result;
  } finally {
    destroyAll(objects);
  }
};

// ------------------------------------------------------------------ menú principal

type MainMenuEntry = 'continue' | 'new' | 'options';

/**
 * Menú principal (main_menu.c): fondo de color, una ventana por opción (CONTINUAR con
 * jugador, tiempo, POKéDEX y medallas), y lo no seleccionado oscurecido (BLDY 7).
 * B vuelve a la pantalla de título.
 */
const runMainMenu = async (ctx: MenuContext, intro: IntroData, fade: ScreenFade, latest: SaveSlotSummary | null): Promise<MainMenuEntry | 'back'> => {
  const { scene } = ctx;
  const objects: Disposable[] = [];
  const add = <T extends Disposable>(o: T): T => {
    objects.push(o);
    return o;
  };
  add(scene.add.rectangle(0, 0, 240, 160, rgb(intro.mainMenu.background)).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH - 1));
  const entries: MainMenuEntry[] = latest ? ['continue', 'new', 'options'] : ['new', 'options'];
  // sWindowTemplates_MainMenu: x=2, ancho 26; CONTINUAR alto 6 (tops 1, 9, 13), sin partida tops 1 y 5.
  const rows = latest ? [{ top: 1, h: 6 }, { top: 9, h: 2 }, { top: 13, h: 2 }] : [{ top: 1, h: 2 }, { top: 5, h: 2 }];
  const label = { continue: 'main_menu.gText_MainMenuContinue', new: 'main_menu.gText_MainMenuNewGame', options: 'main_menu.gText_MainMenuOption' } as const;
  // Colores dinámicos (main_menu.c): títulos RGB(12,12,12) con sombra RGB(26,26,25); los datos usan el color 1,
  // azul RGB(4,16,31) para él o magenta RGB(31,3,21) para ella.
  const header = { fg: 0x636363, shadow: 0xd6d6ce };
  const info = { fg: latest?.gender === 'female' ? 0xff18ad : 0x2184ff, shadow: 0xd6d6ce };
  const put = (x: number, y: number, value: string, colors: { fg: number; shadow: number }, rightAlignTo?: number): void => {
    const t = add(new GbaText(scene, x, y, value, { colors }).setDepth(MENU_DEPTH + 2).setScrollFactor(0));
    if (rightAlignTo !== undefined) t.setX(rightAlignTo - t.width);
  };
  const windows: GbaWindow[] = [];
  entries.forEach((entry, i) => {
    const r = rows[i];
    if (!r) return;
    windows.push(add(new GbaWindow(scene, { left: 2, top: r.top, width: 26, height: r.h }, { depth: MENU_DEPTH + 1 })));
    const x = 16;
    const y = r.top * 8;
    put(x, y + 1, tr(label[entry]), header);
    if (entry === 'continue' && latest) {
      put(x, y + 17, tr('main_menu.gText_ContinueMenuPlayer'), info);
      put(x, y + 17, latest.playerName, info, x + 100);
      put(x + 0x6c, y + 17, tr('main_menu.gText_ContinueMenuTime'), info);
      const minutes = Math.floor(latest.playTimeMs / 60000);
      put(x, y + 17, `${Math.min(999, Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, '0')}`, info, x + 0xd0);
      if (latest.pokedex !== null && latest.pokedex !== undefined) {
        put(x, y + 33, tr('main_menu.gText_ContinueMenuPokedex'), info);
        put(x, y + 33, String(latest.pokedex), info, x + 100);
      }
      put(x + 0x6c, y + 33, tr('main_menu.gText_ContinueMenuBadges'), info);
      put(x, y + 33, String(latest.badges), info, x + 0xd0);
    }
  });
  // Oscurecido de BG0 (ventanas y marcos) fuera de WIN0, que rodea la ventana elegida (BLDCNT_EFFECT_DARKEN, BLDY 7);
  // el color de fondo no se oscurece.
  const dark = add(scene.add.graphics().setScrollFactor(0).setDepth(MENU_DEPTH + 50));
  const highlight = (i: number): void => {
    dark.clear().fillStyle(BLACK, 7 / 16);
    rows.forEach((r, k) => {
      if (k === i || k >= entries.length) return;
      dark.fillRect(8, (r.top - 1) * 8, 224, (r.h + 2) * 8);
    });
    // Las 1 px de "sombra" (MENU_SHADOW_PADDING) del borde de la elegida también quedan fuera de WIN0.
    const r = rows[i];
    if (r) {
      const x0 = 8, y0 = (r.top - 1) * 8, w = 224, h = (r.h + 2) * 8;
      dark.fillRect(x0, y0, w, 1).fillRect(x0, y0 + h - 1, w, 1).fillRect(x0, y0 + 1, 1, h - 2).fillRect(x0 + w - 1, y0 + 1, 1, h - 2);
    }
  };
  let cursor = 0;
  highlight(cursor);
  try {
    await fade.to(BLACK, 0);
    for (;;) {
      const button = await ctx.input.next(['up', 'down', 'a', 'b']);
      if (button === 'up' && cursor > 0) highlight(--cursor);
      else if (button === 'down' && cursor < entries.length - 1) highlight(++cursor);
      else if (button === 'a') {
        ctx.sound('select');
        await fade.to(BLACK, 1);
        return entries[cursor] ?? 'new';
      } else if (button === 'b') {
        ctx.sound('select');
        await fade.to(WHITE, 1);
        return 'back';
      }
    }
  } finally {
    destroyAll(objects);
  }
};

/** CONTINUAR con varias ranuras: elegir cuál, y cargar o borrar. */
const pickSlot = async (ctx: MenuContext, saves: readonly SaveSlotSummary[], latest: SaveSlotSummary): Promise<string | null> => {
  if (saves.length === 1) return latest.slot;
  const bySlot = new Map(saves.map((s) => [s.slot, s]));
  const bg = ctx.scene.add.rectangle(0, 0, 240, 160, BLACK).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH - 1);
  try {
    for (;;) {
      const slotIndex = await pickFromList(ctx, SAVE_SLOTS.map((s) => slotLabel(s, bySlot.get(s))), {
        x: 20, y: 40, width: 200, initial: Math.max(0, SAVE_SLOTS.findIndex((s) => s === latest.slot)), depth: MENU_DEPTH + 20,
        disabled: SAVE_SLOTS.map((s) => !bySlot.has(s)),
      });
      const slot = typeof slotIndex === 'number' ? SAVE_SLOTS[slotIndex] : undefined;
      if (!slot) return null;
      const action = await pickOption(ctx, [tr('title.load'), tr('title.delete'), tr('gText_Cancel')], 150, 96);
      if (action === 0) return slot;
      if (action === 1 && (await ctx.say(tr('title.delete_confirm', { slot: slotName(slot) }), true))) {
        await ctx.app.commands.dispatch({ type: 'game.delete_save', slot });
        return null;
      }
    }
  } finally {
    bg.destroy();
  }
};

/**
 * Arranque del juego: copyright, pantalla de título y menú principal (CONTINUAR, NUEVA
 * PARTIDA, OPCIONES), como en el original.
 */
export const runTitle = async (ctx: MenuContext): Promise<TitleChoice> => {
  const intro = await introData(ctx);
  const fade = new ScreenFade(ctx.scene, BLACK, 1);
  try {
    for (;;) {
      // Copyright y la película de introducción (cualquier botón la corta y pasa al título).
      if (intro && !(await runCopyright(ctx, intro, fade)) && intro.movie) {
        fade.set(BLACK, 0);
        await runIntroMovie(ctx, intro.movie);
        fade.set(WHITE, 1);
      }
      const choice = await runTitleAndMenu(ctx, intro, fade);
      // Sin pulsar nada hasta que acaba la música del título: vuelta a empezar desde el copyright.
      if (choice) return choice;
      fade.set(BLACK, 1);
    }
  } finally {
    fade.destroy();
  }
};

/** Título y menú principal; null si la música del título terminó sin pulsar nada. */
const runTitleAndMenu = async (ctx: MenuContext, intro: IntroData | null, fade: ScreenFade): Promise<TitleChoice | null> => {
  {
    for (;;) {
      if (intro && (await runTitleScreen(ctx, intro, fade)) === 'music_end') return null;
      for (;;) {
        const saves = await ctx.app.queries.listSaves();
        const last = getLastSlot();
        const latest = [...saves].sort((a, b) => (a.slot === last ? -1 : b.slot === last ? 1 : b.savedAt.localeCompare(a.savedAt)))[0] ?? null;
        const entry = intro ? await runMainMenu(ctx, intro, fade, latest) : latest ? 'continue' : 'new';
        if (entry === 'back') break;
        if (entry === 'new') return { kind: 'new' };
        if (entry === 'options') {
          fade.set(BLACK, 0);
          await runOptions(ctx);
          fade.set(BLACK, 1);
          continue;
        }
        if (!latest) continue;
        fade.set(BLACK, 0);
        const slot = await pickSlot(ctx, saves, latest);
        fade.set(BLACK, 1);
        if (slot) return { kind: 'continue', slot };
      }
    }
  }
};

// ------------------------------------------------------------------ presentación de Birch

/**
 * Presentación del profesor Birch (Task_NewGameBirchSpeech_* de main_menu.c): Birch
 * aparece sobre la plataforma, saca a Lotad de su Poké Ball, se despide, aparece el
 * protagonista (chico o chica: el sprite cambia al mover el cursor), se elige el nombre,
 * Birch vuelve a hablar y el protagonista encoge mientras todo se funde.
 */
export const runNewGameProfile = async (ctx: MenuContext): Promise<NewGameProfile> => {
  const { scene } = ctx;
  const intro = await introData(ctx);
  if (!intro) return { gender: 'male', name: 'BRENDAN' };
  const b = intro.birch;
  const lotadId = b.lotad.replace(/^SPECIES_/, '').toLowerCase();
  const lotadFront = ctx.catalog.species.get(lotadId)?.sprites.front ?? null;
  await loadImages(ctx, [b.background, b.platform, b.birch, b.players.male, b.players.female]);
  if (lotadFront) await ctx.load(() => {
    if (!scene.textures.exists(textureKey(lotadFront))) scene.load.spritesheet(textureKey(lotadFront), ctx.asset(lotadFront), { frameWidth: 64, frameHeight: 64 });
  });

  const objects: Disposable[] = [];
  const add = <T extends Disposable>(o: T): T => {
    objects.push(o);
    return o;
  };
  const fade = new ScreenFade(scene, BLACK, 1);
  add(fade);
  add(scene.add.rectangle(0, 0, 240, 160, BLACK).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH - 2));
  // La plataforma iluminada (paleta 0) se funde desde negro y se desplaza (BG1HOFS); las franjas de arriba quedan fijas.
  const spot = add(image(ctx, b.background, 0, 0, MENU_DEPTH - 1).setAlpha(0));
  add(image(ctx, b.platform, 0, 0, MENU_DEPTH));
  // Sprites: el centro en (x, y) como en el original.
  const sprite = (path: string, frameIndex?: number): Phaser.GameObjects.Image =>
    add(scene.add.image(0, 0, textureKey(path), frameIndex).setScrollFactor(0).setDepth(MENU_DEPTH + 10).setVisible(false).setAlpha(0));
  const birch = sprite(b.birch);
  const lotad = lotadFront && scene.textures.exists(textureKey(lotadFront)) ? sprite(lotadFront, 0) : null;
  const players = { male: sprite(b.players.male), female: sprite(b.players.female) };
  const fadeSprites = (targets: readonly (Phaser.GameObjects.Image | null)[], to: 0 | 1, delay: number): Promise<void> =>
    tween(scene, { targets: targets.filter((x): x is Phaser.GameObjects.Image => x !== null), alpha: to, duration: 16 * (delay + 1) * FRAME_MS });
  // FadePlatformOut ilumina la plataforma; FadePlatformIn la apaga (8 pasos tras 8 fotogramas).
  const platform = (lit: boolean, delay: number): Promise<void> =>
    tween(scene, { targets: spot, alpha: lit ? 1 : 0, delay: 8 * FRAME_MS, duration: 8 * (delay + 1) * FRAME_MS });
  const slidePlatform = (x: number): Promise<void> => tween(scene, { targets: spot, x, duration: (Math.abs(x - spot.x) / 2) * FRAME_MS });
  const say = async (raw: string, name: string, options: { wait?: boolean; ask?: 'none' | 'yesno' } = {}): Promise<boolean> =>
    ctx.dialog.show(formatScriptText(raw, { playerName: name, rivalName: '', strVars: [] }), options.ask ?? 'none', options.wait ?? true);

  ctx.audio?.playMusic(b.music);
  try {
    await fade.to(BLACK, 0);
    await wait(scene, 0xd8);
    // Birch aparece y se ilumina la plataforma.
    birch.setPosition(136, 60).setVisible(true);
    await Promise.all([fadeSprites([birch], 1, 10), platform(true, 20)]);
    await wait(scene, 80);
    await say(b.texts.welcome, '');
    // "This is what we call a POKéMON": Lotad sale de su Poké Ball.
    const lotadShown = say(b.texts.thisIsAPokemon, '', { wait: false });
    if (lotad) await releaseFromBall(ctx, lotad, lotadId);
    await lotadShown;
    await ctx.dialog.waitForButton();
    await say(b.texts.mainSpeech, '');
    await say(b.texts.andYouAre, '', { wait: false });
    // Birch y Lotad se van; la plataforma se apaga y se desplaza a la derecha.
    await Promise.all([fadeSprites([birch, lotad], 0, 2), platform(false, 1)]);
    birch.setVisible(false);
    lotad?.setVisible(false);
    await slidePlatform(60);
    await wait(scene, 64);

    let gender: 'male' | 'female' = 'male';
    let name = '';
    let current = players.male.setPosition(180, 60).setVisible(true);
    await Promise.all([fadeSprites([current], 1, 2), platform(true, 1)]);
    for (;;) {
      // ¿Chico o chica?: el sprite cambia en cuanto se mueve el cursor.
      await say(b.texts.boyOrGirl, '', { wait: false });
      const choice = await chooseGender(ctx, gender, async (g) => {
        await Promise.all([fadeSprites([current], 0, 0), tween(scene, { targets: current, x: current.x + 4 * 17, duration: 17 * FRAME_MS })]);
        current.setVisible(false);
        current = players[g].setPosition(240, 60).setVisible(true).setAlpha(0);
        await Promise.all([fadeSprites([current], 1, 0), tween(scene, { targets: current, x: 180, duration: 15 * FRAME_MS })]);
      });
      gender = choice;
      ctx.sound('select');
      await say(b.texts.whatsYourName, '', { wait: false });
      await ctx.dialog.waitForButton();
      ctx.dialog.close();
      await fade.to(BLACK, 1);
      // Nombre propuesto: el del protagonista (BRENDAN o MAY).
      const fallback = gender === 'male' ? 'BRENDAN' : 'MAY';
      // sPlayerNamingScreenTemplate: empieza vacía; si se deja vacía, el nombre por defecto.
      const typed = (await ctx.dialog.askText('', '', PLAYER_NAME_LENGTH, { kind: 'player', playerGender: gender })).trim().slice(0, PLAYER_NAME_LENGTH);
      name = typed || fallback;
      await fade.to(BLACK, 0);
      ctx.sound('select');
      if (await say(b.texts.soItsPlayer, name, { ask: 'yesno' })) break;
      ctx.sound('select');
    }
    // Vuelven Birch y Lotad.
    ctx.sound('select');
    await Promise.all([fadeSprites([current], 0, 2), platform(false, 1)]);
    await slidePlatform(0);
    current.setVisible(false);
    birch.setPosition(136, 60).setVisible(true);
    lotad?.setPosition(100, 75).setVisible(true);
    await Promise.all([fadeSprites([birch, lotad], 1, 2), platform(true, 1), say(b.texts.yourePlayer, name)]);
    await Promise.all([fadeSprites([birch, lotad], 0, 2), platform(false, 1)]);
    birch.setVisible(false);
    lotad?.setVisible(false);
    await wait(scene, 64);
    current = players[gender].setPosition(120, 60).setVisible(true).setAlpha(0);
    await Promise.all([fadeSprites([current], 1, 2), platform(true, 1), say(b.texts.areYouReady, name)]);
    ctx.dialog.close();
    // El protagonista encoge (−2/256 por fotograma, 48 fotogramas) mientras el fondo se funde a negro.
    ctx.audio?.stopMusic(267);
    const black = add(scene.add.rectangle(0, 0, 240, 160, BLACK).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH + 5).setAlpha(0));
    await Promise.all([
      tween(scene, { targets: current, scale: 1 - 96 / 256, y: 60 + 12, duration: 48 * FRAME_MS }),
      tween(scene, { targets: black, alpha: 1, duration: 16 * FRAME_MS }),
    ]);
    // Y se funde a blanco.
    current.setTintFill(WHITE).setAlpha(0);
    await tween(scene, { targets: current, alpha: 1, duration: 16 * FRAME_MS });
    await wait(scene, 8);
    current.setVisible(false);
    fade.set(BLACK, 1);
    return { gender, name };
  } finally {
    ctx.dialog.close();
    destroyAll(objects);
  }
};

/** Menú CHICO / CHICA (ventana 3,5 de 6×4 tiles); `onChange` cambia el sprite. B no hace nada. */
const chooseGender = async (ctx: MenuContext, initial: 'male' | 'female', onChange: (g: 'male' | 'female') => Promise<void>): Promise<'male' | 'female'> => {
  const { scene } = ctx;
  const depth = MENU_DEPTH + 300;
  // sNewGameBirchSpeechTextWindows[1]: ventana 3,5 de 6×4 casillas con CHICO/CHICA (sMenuActions_Gender).
  const objects: Disposable[] = [
    new GbaWindow(scene, { left: 3, top: 5, width: 6, height: 4 }, { depth }),
    new GbaText(scene, 32, 41, tr('gText_Boy')).setDepth(depth + 1).setScrollFactor(0),
    new GbaText(scene, 32, 57, tr('gText_Girl')).setDepth(depth + 1).setScrollFactor(0),
  ];
  const arrow = new GbaText(scene, 24, 41, tr('gText_SelectorArrow3')).setDepth(depth + 2).setScrollFactor(0);
  objects.push(arrow);
  let g = initial;
  ctx.dialog.setPassThrough(true);
  try {
    for (;;) {
      arrow.setY(g === 'male' ? 41 : 57);
      const button = await ctx.input.next(['up', 'down', 'a']);
      if (button === 'a') return g;
      const next = button === 'up' ? 'male' : 'female';
      if (next !== g) {
        g = next;
        arrow.setY(g === 'male' ? 41 : 57);
        await onChange(g);
      }
    }
  } finally {
    ctx.dialog.setPassThrough(false);
    destroyAll(objects);
  }
};

/** Poké Ball que se abre y suelta al Pokémon (CreatePokeballSpriteToReleaseMon): destello y crece. */
const releaseFromBall = async (ctx: MenuContext, mon: Phaser.GameObjects.Image, speciesId: string): Promise<void> => {
  const { scene } = ctx;
  const ball = scene.add.graphics().setScrollFactor(0).setDepth(MENU_DEPTH + 11);
  ball.fillStyle(0x202020).fillCircle(0, 0, 6).fillStyle(0xe83030).slice(0, 0, 5, Math.PI, 0, false).fillPath();
  ball.fillStyle(0xf8f8f8).slice(0, 0, 5, 0, Math.PI, false).fillPath();
  ball.fillStyle(0x202020).fillRect(-5, -0.5, 10, 1).fillStyle(0xf8f8f8).fillCircle(0, 0, 1.5);
  ball.setPosition(112, 58);
  await tween(scene, { targets: ball, angle: 360, duration: 20 * FRAME_MS });
  ctx.audio?.playSound('se_ball_open');
  ball.destroy();
  const flash = scene.add.circle(100, 75, 4, 0xffffff).setScrollFactor(0).setDepth(MENU_DEPTH + 12);
  void tween(scene, { targets: flash, scale: 6, alpha: 0, duration: 20 * FRAME_MS }).then(() => flash.destroy());
  mon.setPosition(100, 75).setVisible(true).setAlpha(1).setScale(0).setTintFill(0xffffff);
  await tween(scene, { targets: mon, scale: 1, duration: 20 * FRAME_MS });
  mon.clearTint();
  void ctx.audio?.playCry(speciesId);
};

