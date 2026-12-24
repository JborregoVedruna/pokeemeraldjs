import { Phaser } from '@pokejs/pokeengine';
import type { MenuContext, ScreenFade, TitleSequence } from '@pokejs/pokeengine';
import { BLACK, MENU_DEPTH, WHITE, destroyAll, disposables, everyFrame, image, loadImages, textureKey, tween, waitOrPress, FRAME_MS } from '@pokejs/pokeengine';
import type { EmeraldIntroData } from './EmeraldIntroData';
import { runExpansionIntro } from './ExpansionIntro';
import { runIntroMovie } from './IntroMovie';

/**
 * Arranque de Esmeralda para el motor (`TitleSequence`): copyright, película de introducción (intro.c) y
 * pantalla de título con Rayquaza (title_screen.c). El menú principal y lo demás son del motor.
 */
export const emeraldTitle = (intro: EmeraldIntroData): TitleSequence => ({
  intro: async (ctx, fade) => {
    // Copyright y la película (cualquier botón la corta y pasa al título).
    if (!(await runCopyright(ctx, intro.copyright, fade)) && intro.movie) {
      // COPYRIGHT_START_INTRO con EXPANSION_INTRO: la intro de RHH y después la película (cortarla no la salta).
      if (intro.expansionIntro) await runExpansionIntro(ctx, intro.expansionIntro, fade);
      fade.set(BLACK, 0);
      await runIntroMovie(ctx, intro.movie);
      fade.set(BLACK, 1);
    }
  },
  screen: (ctx, fade) => runTitleScreen(ctx, intro.title, fade),
  mainMenuBackground: intro.mainMenu.background,
});

/** Pantalla de copyright (CB2_InitCopyrightScreen): aparece, se mantiene y se va. */
const runCopyright = async (ctx: MenuContext, path: string, fade: ScreenFade): Promise<boolean> => {
  await loadImages(ctx, [path]);
  const img = image(ctx, path, 0, 0, MENU_DEPTH);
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

/**
 * Pantalla de título (title_screen.c): el logo aparece sobre blanco y brilla, baja el
 * rótulo "EMERALD VERSION", el logo sube, y salen Rayquaza, las nubes que se desplazan,
 * las marcas que laten, PRESS START parpadeando y el copyright. A o START: menú principal.
 */
const runTitleScreen = async (ctx: MenuContext, t: EmeraldIntroData['title'], fade: ScreenFade): Promise<'pressed' | 'timeout'> => {
  const { scene } = ctx;
  await loadImages(ctx, [t.rayquaza, t.markings, t.clouds, t.logo, t.version, t.pressStart, t.copyright]);
  const { add, all: objects } = disposables();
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
    const ended = ctx.audio?.waitMusicEnd?.().then(() => 'timeout' as const) ?? new Promise<never>(() => undefined);
    const result = await Promise.race([ctx.input.next(['a', 'start']).then(() => 'pressed' as const), ended]);
    if (result === 'timeout') ctx.input.cancel();
    phase3.stop();
    if (result === 'pressed') ctx.audio?.stopMusic(267);
    await fade.to(WHITE, 1);
    return result;
  } finally {
    destroyAll(objects);
  }
};

