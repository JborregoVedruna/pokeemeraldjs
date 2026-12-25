import type { Phaser } from '@pokejs/pokeengine';
import { endsAsking, rawText, text as tr, textPages } from '@pokejs/pokeengine';
import {
  BLACK, FRAME_MS, GbaText, MENU_DEPTH, ScreenFade, TEXT_COLORS, WHITE, destroyAll, disposables, everyFrame, image, loadImages, measureText, releaseFromBall, returnToBall, rgb, textureKey, tween, wait,
  type MenuContext, type NewGameProfile,
} from '@pokejs/pokeengine';
import type { FireRedData } from './FireRedData';

type Oak = FireRedData['oak'];

const BACK = MENU_DEPTH;
const PLATFORM = MENU_DEPTH + 1;
const PIC = MENU_DEPTH + 10;
const TEXT = MENU_DEPTH + 20;
/** CreateFadeInTask y CreateFadeOutTask (delay 2): la foto se va de 1 en 1 y vuelve de 2 en 2. */
const LEAVE = 48;
const ENTER = 24;
const NAME_LENGTH = 7;
/** Las ventanas de sControlsGuide_WindowTemplate_Page1..3, con lo que se separa el texto de su izquierda. */
const GUIDE: readonly (readonly { readonly text: string; readonly x: number; readonly y: number }[])[] = [
  [{ text: 'gControlsGuide_Text_Intro', x: 2, y: 56 }],
  [{ text: 'gControlsGuide_Text_DPad', x: 54, y: 24 }, { text: 'gControlsGuide_Text_AButton', x: 54, y: 80 }, { text: 'gControlsGuide_Text_BButton', x: 54, y: 120 }],
  [{ text: 'gControlsGuide_Text_StartButton', x: 54, y: 24 }, { text: 'gControlsGuide_Text_SelectButton', x: 54, y: 64 }, { text: 'gControlsGuide_Text_LRButtons', x: 54, y: 104 }],
];
const PIKACHU_PAGES = ['gPikachuIntro_Text_Page1', 'gPikachuIntro_Text_Page2', 'gPikachuIntro_Text_Page3'] as const;

/** La presentación de Oak (oak_speech.c): la guía de los botones, el aventurero, el profesor, quién se es y cómo se llaman los dos. */
export const runOakSpeech = async (ctx: MenuContext, data: Oak): Promise<NewGameProfile> => {
  await loadImages(ctx, [...data.guide, data.intro, data.background, data.platform, ...Object.values(data.pics)]);
  await runGuide(ctx, data);
  await runAdventurer(ctx, data);
  await wait(ctx.scene, 80);
  return runSpeech(ctx, data);
};

/** Lo que pone la barra de arriba (HofPCTopBar_Print y HofPCTopBar_PrintPair). */
const topBar = (scene: Phaser.Scene, help: string, title?: string): GbaText[] => {
  const put = (x: number, value: string, font: 'small' | 'normal'): GbaText => new GbaText(scene, x, 1, value, { font, colors: TEXT_COLORS.white }).setDepth(TEXT).setScrollFactor(0);
  return [put(236 - measureText('small', help), help, 'small'), ...(title ? [put(4, title, 'normal')] : [])];
};

/** La guía de los botones, antes de la bienvenida (oak_speech.c). */
const runGuide = async (ctx: MenuContext, data: Oak): Promise<void> => {
  const { scene } = ctx;
  const fade = new ScreenFade(scene, BLACK, 1);
  // Al pasar de página, todo menos la barra se funde con el color del fondo.
  const cover = scene.add.rectangle(0, 16, 240, 144, rgb(data.bar)).setOrigin(0).setDepth(TEXT + 1).setScrollFactor(0).setAlpha(0);
  let objects: { destroy(): void }[] = [];
  const show = (page: number): void => {
    destroyAll(objects);
    objects = [
      image(ctx, data.guide[page] ?? '', 0, 0, BACK),
      ...topBar(scene, tr(page === 0 ? 'gText_Next' : 'gText_NextBack'), page === 0 ? tr('gText_Controls') : undefined),
      ...(GUIDE[page] ?? []).map((t) => new GbaText(scene, t.x, t.y, tr(t.text), { colors: TEXT_COLORS.white, lineSpacing: 1 }).setDepth(TEXT).setScrollFactor(0)),
    ];
  };
  try {
    ctx.audio?.playMusic(data.music.guide);
    show(0);
    await fade.to(BLACK, 0);
    for (let page = 0; page < GUIDE.length; ) {
      const button = await ctx.input.next(['a', 'b']);
      if (button === 'b' && page === 0) continue;
      ctx.sound('select');
      page += button === 'a' ? 1 : -1;
      if (page >= GUIDE.length) break;
      await tween(scene, { targets: cover, alpha: 1, duration: 8 * FRAME_MS });
      show(page);
      await tween(scene, { targets: cover, alpha: 0, duration: 8 * FRAME_MS });
    }
    await fade.to(BLACK, 1, 48);
    await wait(scene, 32);
  } finally {
    destroyAll([...objects, cover, fade]);
  }
};

/** Los fotogramas de Pikachu (sPikachuIntro_Pikachu*_Anim): [dibujo, cuánto]. */
const BODY = [[0, 30], [1, 30]] as const;
const EARS = [[0, 360], [1, 12], [0, 12], [1, 12], [0, 180], [1, 12], [0, 12], [1, 12]] as const;
const EYES = [[0, 300], [1, 8], [0, 8], [1, 8], [0, 180], [1, 8], [0, 8], [1, 8]] as const;
/** El fotograma de una animación en ese momento. */
const frameAt = (anim: readonly (readonly [number, number])[], tick: number): number => {
  let left = tick % anim.reduce((n, [, time]) => n + time, 0);
  for (const [frame, time] of anim) {
    if (left < time) return frame;
    left -= time;
  }
  return 0;
};

/** La página de la aventura que empieza (oak_speech.c). */
const runAdventurer = async (ctx: MenuContext, data: Oak): Promise<void> => {
  const { scene } = ctx;
  const { add, all } = disposables();
  const fade = add(new ScreenFade(scene, BLACK, 1));
  const { body, ears, eyes } = data.pikachu;
  await ctx.load(() => {
    for (const [path, frameWidth, frameHeight] of [[body, 32, 32], [ears, 32, 16], [eyes, 16, 8]] as const) if (!scene.textures.exists(textureKey(path))) scene.load.spritesheet(textureKey(path), ctx.asset(path), { frameWidth, frameHeight });
  });
  add(image(ctx, data.intro, 0, 0, BACK));
  const sprite = (path: string, x: number, y: number, depth: number): Phaser.GameObjects.Sprite => add(scene.add.sprite(x, y, textureKey(path), 0).setDepth(TEXT + depth).setScrollFactor(0));
  const pikachu = { body: sprite(body, 16, 17, 2), ears: sprite(ears, 16, 9, 1), eyes: sprite(eyes, 24, 13, 3) };
  const moving = everyFrame(scene, (tick) => {
    const breath = frameAt(BODY, tick);
    pikachu.body.setFrame(breath);
    pikachu.ears.setFrame(frameAt(EARS, tick)).setY(9 + breath);
    pikachu.eyes.setFrame(frameAt(EYES, tick)).setY(13 + breath);
  });
  let help: GbaText[] = [];
  // Con la fuente de 14 de alto, como en Rojo Fuego: con la de Esmeralda (16) la última línea se sale de la ventana.
  const text = add(new GbaText(scene, 11, 37, '', { font: 'short', colors: TEXT_COLORS.dark }).setDepth(TEXT).setScrollFactor(0));
  const show = (page: number): void => {
    destroyAll(help);
    help = topBar(scene, tr(page === 0 ? 'gText_Next' : 'gText_NextBack'));
    text.setText(tr(PIKACHU_PAGES[page] ?? ''));
  };
  try {
    ctx.audio?.playMusic(data.music.intro);
    show(0);
    await fade.to(BLACK, 0, 48);
    for (let page = 0; ; ) {
      const button = await ctx.input.next(['a', 'b']);
      if (button === 'b' && page === 0) continue;
      ctx.sound('select');
      page += button === 'a' ? 1 : -1;
      if (page === PIKACHU_PAGES.length) break;
      await tween(scene, { targets: text, alpha: 0, duration: 8 * FRAME_MS });
      show(page);
      await tween(scene, { targets: text, alpha: 1, duration: 8 * FRAME_MS });
    }
    ctx.audio?.playMusic(data.music.exit);
    await wait(scene, 24);
    await fade.to(BLACK, 1, 48);
  } finally {
    moving.stop();
    destroyAll([...help, ...all]);
  }
};

/** La bienvenida del profesor Oak: personaje, nombre y nombre del rival (oak_speech.c). */
const runSpeech = async (ctx: MenuContext, data: Oak): Promise<NewGameProfile> => {
  const { scene } = ctx;
  const { add, all } = disposables();
  const front = ctx.catalog.species.get(data.species as never)?.sprites.front ?? null;
  if (front) await ctx.load(() => {
    if (!scene.textures.exists(textureKey(front))) scene.load.spritesheet(textureKey(front), ctx.asset(front), { frameWidth: 64, frameHeight: 64 });
  });
  const fade = add(new ScreenFade(scene, BLACK, 1));
  add(image(ctx, data.background, 0, 0, BACK));
  const platform = add(image(ctx, data.platform, 72, 96, PLATFORM));
  const pic = add(image(ctx, data.pics.oak, 88, 16, PIC));
  let player = '';
  let rival = '';
  // Los textos que acaban en \p esperan, con la flecha, a que se pulse.
  const say = (key: string): Promise<boolean> => {
    const asks = endsAsking(rawText(key) ?? '');
    return ctx.dialog.show(textPages(key, { PLAYER: player, RIVAL: rival }), 'none', asks, undefined, asks);
  };
  // Task_SlowFadeIn y Task_SlowFadeOut: la foto se mezcla con el fondo, y la plataforma se va o vuelve de golpe a la mitad.
  const leave = async (): Promise<void> => {
    ctx.dialog.close();
    await Promise.all([tween(scene, { targets: pic, alpha: 0, duration: LEAVE * FRAME_MS }), wait(scene, LEAVE / 2).then(() => platform.setVisible(false))]);
  };
  const enter = async (who: keyof Oak['pics']): Promise<void> => {
    pic.setTexture(textureKey(data.pics[who])).setX(88).setAlpha(0);
    platform.setX(72);
    await Promise.all([tween(scene, { targets: pic, alpha: 1, duration: ENTER * FRAME_MS }), wait(scene, ENTER / 2).then(() => platform.setVisible(true))]);
  };
  const aside = (): void => {
    pic.setX(148);
    platform.setX(132);
  };
  const name = async (kind: 'player' | 'rival', gender: 'male' | 'female'): Promise<string> =>
    (await ctx.dialog.askText('', '', NAME_LENGTH, { kind, playerGender: gender })).trim().slice(0, NAME_LENGTH);
  const isRight = async (): Promise<boolean> => {
    await wait(scene, 25);
    return (await ctx.dialog.choose('', [tr('gText_Yes'), tr('gText_No')], { cancellable: true, window: { left: 2, top: 2, width: 6, height: 4 } })) === 0;
  };

  try {
    ctx.audio?.playMusic(data.music.speech);
    await fade.to(BLACK, 0, 96);
    await wait(scene, 80);
    await say('gOakSpeech_Text_WelcomeToTheWorld');
    await say('gOakSpeech_Text_ThisWorld');
    await wait(scene, 30);
    const mon = front && scene.textures.exists(textureKey(front)) ? add(scene.add.sprite(96, 96, textureKey(front), 0).setDepth(PIC + 1).setScrollFactor(0).setVisible(false)) : null;
    if (mon) await releaseFromBall(ctx, mon, data.species, { ball: [100, 66], mon: [96, 96] });
    await say('gOakSpeech_Text_IsInhabitedFarAndWide');
    await say('gOakSpeech_Text_IStudyPokemon');
    ctx.dialog.close();
    if (mon) await returnToBall(ctx, mon, [100, 66]);
    await wait(scene, 48);
    await say('gOakSpeech_Text_TellMeALittleAboutYourself');
    await leave();
    await wait(scene, 48);

    await say('gOakSpeech_Text_AskPlayerGender');
    const chosen = await ctx.dialog.choose('', [tr('gText_Boy'), tr('gText_Girl')], { window: { left: 18, top: 9, width: 9, height: 4 } });
    const gender = chosen === 1 ? 'female' : 'male';
    ctx.dialog.close();
    await enter(gender);
    await wait(scene, 32);
    const presets = data.names[gender];
    do {
      player = '';
      await say('gOakSpeech_Text_YourNameWhatIsIt');
      ctx.dialog.close();
      await fade.to(BLACK, 1);
      // Si se deja vacío, uno de los propuestos al azar (GetDefaultName).
      player = (await name('player', gender)) || tr(presets[Math.floor(Math.random() * presets.length)] ?? 'title.default_name');
      aside();
      await fade.to(BLACK, 0);
      await say('gOakSpeech_Text_SoYourNameIsPlayer');
    } while (!(await isRight()));
    ctx.sound('select');
    await leave();
    await wait(scene, 40);

    await enter('rival');
    await say('gOakSpeech_Text_WhatWasHisName');
    await tween(scene, { targets: [pic, platform], x: '+=60', duration: 30 * FRAME_MS });
    for (;;) {
      const names = data.names.rival.map((k) => tr(k));
      const pick = await ctx.dialog.choose('', [tr('gOtherText_NewName'), ...names], { window: { left: 2, top: 2, width: 12, height: 10 } });
      if (pick > 0) rival = names[pick - 1] ?? '';
      else {
        await fade.to(BLACK, 1);
        rival = (await name('rival', gender)) || (names[0] ?? '');
        await fade.to(BLACK, 0);
      }
      await say('gOakSpeech_Text_ConfirmRivalName');
      if (await isRight()) break;
      ctx.sound('select');
      await say('gOakSpeech_Text_YourRivalsNameWhatWasIt');
    }
    ctx.sound('select');
    await say('gOakSpeech_Text_RememberRivalsName');
    await leave();
    await wait(scene, 40);

    await enter(gender);
    await say('gOakSpeech_Text_LetsGo');
    await wait(scene, 30);
    ctx.audio?.stopMusic(4 * 16 * FRAME_MS);
    await shrink(ctx, data.pics[gender], pic, add);
    fade.set(BLACK, 1);
    return { gender, name: player, rivalName: rival };
  } finally {
    ctx.dialog.close();
    destroyAll(all);
  }
};

/**
 * El final (Task_OakSpeech_SetUpExitAnimation): el jugador encoge a saltos cada 20 fotogramas mientras se vuelve blanco, cada vez
 * más deprisa, y todo lo demás se funde a negro.
 */
const shrink = async (ctx: MenuContext, path: string, pic: Phaser.GameObjects.Image, add: <T extends { destroy(): void }>(o: T) => T): Promise<void> => {
  const { scene } = ctx;
  const black = add(scene.add.rectangle(0, 0, 240, 160, BLACK).setOrigin(0).setScrollFactor(0).setDepth(PIC - 1).setAlpha(0));
  const white = add(image(ctx, path, pic.x, pic.y, PIC + 1).setTintFill(WHITE).setAlpha(0));
  void tween(scene, { targets: black, alpha: 1, duration: 80 * FRAME_MS }).then(() => ctx.dialog.close());
  let delay = 8;
  let next = 8;
  let blend = 0;
  let size = 256;
  await everyFrame(scene, (f) => {
    // Task_OakSpeech_FadePlayerPicWhite.
    if (next > 0) next--;
    else if (blend < 16) {
      if (delay > 0) delay--;
      white.setAlpha(blend > 14 ? 1 : blend / 16);
      blend++;
      next = delay;
    }
    // Task_OakSpeech_ShrinkPlayerPic, alrededor de (120, 84).
    if ((f + 1) % 20 !== 0) return false;
    if (f + 1 === 40) ctx.audio?.playSound('se_warp_in');
    size -= 32;
    const scale = (size - 16) / 256;
    for (const p of [pic, white]) p.setScale(scale).setPosition(120 + (88 - 120) * scale, 84 + (16 - 84) * scale);
    return size <= 96;
  }).done;
  await wait(scene, 36);
  await tween(scene, { targets: [pic, white], alpha: 0, duration: 48 * FRAME_MS });
};
