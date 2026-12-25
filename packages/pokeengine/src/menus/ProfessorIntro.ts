import { animateFront } from '../battle/MonAnimation';
import Phaser from 'phaser';
import { endsAsking, formatScriptText, text as tr } from '@pokejs/core';
import { GbaText } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { BLACK, FRAME_MS, ScreenFade, WHITE, disposables, image, loadImages, tween, wait } from './screenFx';
import { defaultProfile, type NewGameProfile } from './TitleScreen';
import { MENU_DEPTH, destroyAll, textureKey, type MenuContext } from './ui';

/** Un personaje que se puede elegir al empezar (en Esmeralda, BRENDAN y MAY). */
export interface ProfessorCharacter {
  readonly gender: 'male' | 'female';
  /** Texto de la opción en la pregunta del profesor (ya traducido; p. ej. "BOY"). */
  readonly label: string;
  /** Sprite grande del personaje (el centro en 180,60 al elegir y en 120,60 al final). */
  readonly sprite: string;
  /** Nombres propuestos: si se deja el nombre vacío, uno al azar (como sMalePresetNames). */
  readonly presetNames: readonly string[];
}

/**
 * Presentación de la partida nueva por el profesor (como Task_NewGameBirchSpeech_* de main_menu.c): el
 * profesor sobre una plataforma iluminada, saca a un Pokémon de su Poké Ball, pregunta qué personaje se es
 * (el sprite cambia al mover el cursor), pide el nombre, lo confirma y el personaje encoge mientras todo se
 * funde. Cada juego da sus imágenes, personajes y textos; los textos son del formato de los scripts
 * ({PLAYER} y demás).
 */
export interface ProfessorIntroData {
  readonly music: string;
  /** Plataforma iluminada (se funde y se desplaza) y franjas fijas por encima. */
  readonly background: string;
  readonly platform: string;
  /** Sprite del profesor. */
  readonly professor: string;
  /** Especie que enseña al hablar de los Pokémon (id del catálogo), o null para ninguna. */
  readonly demoSpecies: string | null;
  /** Personajes de la pregunta, en el orden en que salen (al menos uno). */
  readonly characters: readonly ProfessorCharacter[];
  readonly texts: {
    readonly welcome: string;
    readonly thisIsAPokemon: string;
    readonly mainSpeech: string;
    readonly andYouAre: string;
    /** La pregunta de qué personaje se es (en Esmeralda, "Are you a boy? Or are you a girl?"). */
    readonly chooseCharacter: string;
    readonly whatsYourName: string;
    readonly soItsPlayer: string;
    readonly yourePlayer: string;
    readonly areYouReady: string;
  };
  /** Longitud máxima del nombre (PLAYER_NAME_LENGTH; 7 por defecto). */
  readonly nameLength?: number;
}

const DEFAULT_NAME_LENGTH = 7;

/**
 * La bienvenida del profesor: habla, enseña un Pokémon y pregunta personaje y nombre. Los personajes, los dibujos y los
 * textos los pone el juego.
 */
export const runProfessorIntro = async (ctx: MenuContext, data: ProfessorIntroData): Promise<NewGameProfile> => {
  const { scene } = ctx;
  const first = data.characters[0];
  if (!first) return defaultProfile();
  const nameLength = data.nameLength ?? DEFAULT_NAME_LENGTH;
  const demoFront = data.demoSpecies ? ctx.catalog.species.get(data.demoSpecies)?.sprites.front ?? null : null;
  await loadImages(ctx, [data.background, data.platform, data.professor, ...data.characters.map((c) => c.sprite)]);
  if (demoFront) await ctx.load(() => {
    if (!scene.textures.exists(textureKey(demoFront))) scene.load.spritesheet(textureKey(demoFront), ctx.asset(demoFront), { frameWidth: 64, frameHeight: 64 });
  });

  const { add, all: objects } = disposables();
  const fade = add(new ScreenFade(scene, BLACK, 1));
  add(scene.add.rectangle(0, 0, 240, 160, BLACK).setOrigin(0).setScrollFactor(0).setDepth(MENU_DEPTH - 2));
  // La plataforma iluminada (paleta 0) se funde desde negro y se desplaza (BG1HOFS); las franjas de arriba quedan fijas.
  const spot = add(image(ctx, data.background, 0, 0, MENU_DEPTH - 1).setAlpha(0));
  add(image(ctx, data.platform, 0, 0, MENU_DEPTH));
  // Sprites: el centro en (x, y) como en el original.
  const sprite = (path: string, frameIndex?: number): Phaser.GameObjects.Sprite =>
    add(scene.add.sprite(0, 0, textureKey(path), frameIndex).setScrollFactor(0).setDepth(MENU_DEPTH + 10).setVisible(false).setAlpha(0));
  const professor = sprite(data.professor);
  const demo = demoFront && scene.textures.exists(textureKey(demoFront)) ? sprite(demoFront, 0) : null;
  const characters = data.characters.map((c) => sprite(c.sprite));
  const fadeSprites = (targets: readonly (Phaser.GameObjects.Image | null)[], to: 0 | 1, delay: number): Promise<void> =>
    tween(scene, { targets: targets.filter((x): x is Phaser.GameObjects.Image => x !== null), alpha: to, duration: 16 * (delay + 1) * FRAME_MS });
  // FadePlatformOut ilumina la plataforma; FadePlatformIn la apaga (8 pasos tras 8 fotogramas).
  const platform = (lit: boolean, delay: number): Promise<void> =>
    tween(scene, { targets: spot, alpha: lit ? 1 : 0, delay: 8 * FRAME_MS, duration: 8 * (delay + 1) * FRAME_MS });
  const slidePlatform = (x: number): Promise<void> => tween(scene, { targets: spot, x, duration: (Math.abs(x - spot.x) / 2) * FRAME_MS });
  const say = async (raw: string, name: string, options: { wait?: boolean; ask?: 'none' | 'yesno' } = {}): Promise<boolean> =>
    ctx.dialog.show(formatScriptText(raw, { playerName: name, rivalName: '', strVars: [] }), options.ask ?? 'none', options.wait ?? true, undefined, endsAsking(raw));
  const { texts } = data;

  ctx.audio?.playMusic(data.music);
  try {
    await fade.to(BLACK, 0);
    await wait(scene, 0xd8);
    // El profesor aparece y se ilumina la plataforma.
    professor.setPosition(136, 60).setVisible(true);
    await Promise.all([fadeSprites([professor], 1, 10), platform(true, 20)]);
    await wait(scene, 80);
    await say(texts.welcome, '');
    // "This is what we call a POKéMON": el Pokémon sale de su Poké Ball.
    const demoShown = say(texts.thisIsAPokemon, '', { wait: false });
    if (demo && data.demoSpecies) await releaseFromBall(ctx, demo, data.demoSpecies);
    await demoShown;
    await ctx.dialog.waitForButton(endsAsking(texts.thisIsAPokemon));
    await say(texts.mainSpeech, '');
    await say(texts.andYouAre, '', { wait: false });
    // El profesor y el Pokémon se van; la plataforma se apaga y se desplaza a la derecha.
    await Promise.all([fadeSprites([professor, demo], 0, 2), platform(false, 1)]);
    professor.setVisible(false);
    demo?.setVisible(false);
    await slidePlatform(60);
    await wait(scene, 64);

    let chosen = 0;
    let name = '';
    let current = (characters[0] as Phaser.GameObjects.Image).setPosition(180, 60).setVisible(true);
    await Promise.all([fadeSprites([current], 1, 2), platform(true, 1)]);
    for (;;) {
      // ¿Qué personaje?: el sprite cambia en cuanto se mueve el cursor.
      await say(texts.chooseCharacter, '', { wait: false });
      chosen = await chooseCharacter(ctx, data.characters.map((c) => c.label), chosen, async (i) => {
        await Promise.all([fadeSprites([current], 0, 0), tween(scene, { targets: current, x: current.x + 4 * 17, duration: 17 * FRAME_MS })]);
        current.setVisible(false);
        current = (characters[i] as Phaser.GameObjects.Image).setPosition(240, 60).setVisible(true).setAlpha(0);
        await Promise.all([fadeSprites([current], 1, 0), tween(scene, { targets: current, x: 180, duration: 15 * FRAME_MS })]);
      });
      const character = data.characters[chosen] ?? first;
      ctx.sound('select');
      await say(texts.whatsYourName, '', { wait: false });
      await ctx.dialog.waitForButton(endsAsking(texts.whatsYourName));
      ctx.dialog.close();
      await fade.to(BLACK, 1);
      // Nombre si se deja vacío: uno de los propuestos al azar, como el original
      // (NewGameBirchSpeech_SetDefaultPlayerName(Random() % NUM_PRESET_NAMES)).
      const presets = character.presetNames;
      const fallback = presets[Math.floor(Math.random() * presets.length)] ?? defaultProfile().name;
      // sPlayerNamingScreenTemplate: empieza vacía; si se deja vacía, el nombre por defecto.
      const typed = (await ctx.dialog.askText('', '', nameLength, { kind: 'player', playerGender: character.gender })).trim().slice(0, nameLength);
      name = typed || fallback;
      await fade.to(BLACK, 0);
      ctx.sound('select');
      if (await say(texts.soItsPlayer, name, { ask: 'yesno' })) break;
      ctx.sound('select');
    }
    // Vuelven el profesor y el Pokémon.
    ctx.sound('select');
    await Promise.all([fadeSprites([current], 0, 2), platform(false, 1)]);
    await slidePlatform(0);
    current.setVisible(false);
    professor.setPosition(136, 60).setVisible(true);
    demo?.setPosition(100, 75).setVisible(true);
    await Promise.all([fadeSprites([professor, demo], 1, 2), platform(true, 1), say(texts.yourePlayer, name)]);
    await Promise.all([fadeSprites([professor, demo], 0, 2), platform(false, 1)]);
    professor.setVisible(false);
    demo?.setVisible(false);
    await wait(scene, 64);
    current = (characters[chosen] as Phaser.GameObjects.Image).setPosition(120, 60).setVisible(true).setAlpha(0);
    await Promise.all([fadeSprites([current], 1, 2), platform(true, 1), say(texts.areYouReady, name)]);
    ctx.dialog.close();
    // El personaje encoge (−2/256 por fotograma, 48 fotogramas) mientras el fondo se funde a negro.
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
    return { gender: (data.characters[chosen] ?? first).gender, name };
  } finally {
    ctx.dialog.close();
    destroyAll(objects);
  }
};

/**
 * Menú de la pregunta (ventana 3,5 de 6 casillas de ancho y 2 de alto por opción, como
 * sNewGameBirchSpeechTextWindows[1]); `onChange` cambia el sprite. B no hace nada.
 */
const chooseCharacter = async (ctx: MenuContext, labels: readonly string[], initial: number, onChange: (i: number) => Promise<void>): Promise<number> => {
  const { scene } = ctx;
  const depth = MENU_DEPTH + 300;
  const rowY = (i: number): number => 41 + i * 16;
  const objects: { destroy(): void }[] = [
    new GbaWindow(scene, { left: 3, top: 5, width: 6, height: labels.length * 2 }, { depth }),
    ...labels.map((label, i) => new GbaText(scene, 32, rowY(i), label).setDepth(depth + 1).setScrollFactor(0)),
  ];
  const arrow = new GbaText(scene, 24, rowY(initial), tr('gText_SelectorArrow3')).setDepth(depth + 2).setScrollFactor(0);
  objects.push(arrow);
  let index = initial;
  ctx.dialog.setPassThrough(true);
  try {
    for (;;) {
      arrow.setY(rowY(index));
      const button = await ctx.input.next(['up', 'down', 'a']);
      if (button === 'a') return index;
      // Sin dar la vuelta, como el original.
      const next = button === 'up' ? Math.max(0, index - 1) : Math.min(labels.length - 1, index + 1);
      if (next !== index) {
        index = next;
        arrow.setY(rowY(index));
        await onChange(index);
      }
    }
  } finally {
    ctx.dialog.setPassThrough(false);
    destroyAll(objects);
  }
};

/** Dibuja la bola que lanza el profesor. */
const drawBall = (scene: Phaser.Scene): Phaser.GameObjects.Graphics => {
  const ball = scene.add.graphics().setScrollFactor(0).setDepth(MENU_DEPTH + 11);
  ball.fillStyle(0x202020).fillCircle(0, 0, 6).fillStyle(0xe83030).slice(0, 0, 5, Math.PI, 0, false).fillPath();
  ball.fillStyle(0xf8f8f8).slice(0, 0, 5, 0, Math.PI, false).fillPath();
  ball.fillStyle(0x202020).fillRect(-5, -0.5, 10, 1).fillStyle(0xf8f8f8).fillCircle(0, 0, 1.5);
  return ball;
};

/** Dónde se abre la bola y dónde sale el Pokémon. */
interface ReleaseSpot { readonly ball: readonly [number, number]; readonly mon: readonly [number, number] }

/** Poké Ball que se abre y suelta al Pokémon (CreatePokeballSpriteToReleaseMon): destello y crece. */
export const releaseFromBall = async (ctx: MenuContext, mon: Phaser.GameObjects.Sprite, speciesId: string, at: ReleaseSpot = { ball: [112, 58], mon: [100, 75] }): Promise<void> => {
  const { scene } = ctx;
  const ball = drawBall(scene).setPosition(...at.ball);
  await tween(scene, { targets: ball, angle: 360, duration: 20 * FRAME_MS });
  ctx.audio?.playSound('se_ball_open');
  ball.destroy();
  const flash = scene.add.circle(...at.mon, 4, 0xffffff).setScrollFactor(0).setDepth(MENU_DEPTH + 12);
  void tween(scene, { targets: flash, scale: 6, alpha: 0, duration: 20 * FRAME_MS }).then(() => flash.destroy());
  mon.setPosition(...at.mon).setVisible(true).setAlpha(1).setScale(0).setTintFill(0xffffff);
  await tween(scene, { targets: mon, scale: 1, duration: 20 * FRAME_MS });
  mon.clearTint();
  void ctx.audio?.playCry(speciesId);
  animateFront(scene, mon, speciesId);
};

/** Y vuelve a la bola (CreateTradePokeballSprite): se tiñe de blanco, encoge hacia ella y la bola se va hacia arriba. */
export const returnToBall = async (ctx: MenuContext, mon: Phaser.GameObjects.Sprite, at: readonly [number, number]): Promise<void> => {
  const { scene } = ctx;
  const ball = drawBall(scene).setPosition(...at);
  ctx.audio?.playSound('se_ball_trade');
  mon.setTintFill(0xffffff);
  await tween(scene, { targets: mon, scale: 0, x: at[0], y: at[1], duration: 24 * FRAME_MS });
  mon.setVisible(false);
  await tween(scene, { targets: ball, y: at[1] - 24, alpha: 0, duration: 24 * FRAME_MS });
  ball.destroy();
};
