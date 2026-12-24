import Phaser from 'phaser';
import { ARROW_FALL_ROTATION, BerryBlenderGame, MAX_PROGRESS_BAR, arrowSpeedToRpm, pokeblockFeel, pokeblockLevel, text as tr, textPages, type BerryBlenderController, type BlenderBerry, type BlenderScore } from '@pokejs/core';
import { measureText, wrapText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { chooseBlenderBerry } from './BagScreen';
import { runYesNo } from './GbaMenu';
import { BLACK, ScreenFade, everyFrame, wait, waitOrPress } from './screenFx';
import { framesPerChar } from './settings';
import { MENU_DEPTH, destroyAll, textureKey, type MenuContext } from './ui';

const DIR = 'berry_blender';
/** sPlayerArrowPos y sPlayerArrowQuadrant (flechas 0 arriba izquierda … 3 abajo derecha). */
const ARROW_POS = [[72, 32], [168, 32], [72, 128], [168, 128]] as const;
const QUADRANT = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const;
/** sWindowTemplates: los nombres junto a cada flecha. */
const NAME_WINDOWS = [[1, 6], [22, 6], [1, 12], [22, 12]] as const;
const WIN_MSG = { left: 2, top: 15, width: 27, height: 4 } as const;
const WIN_RESULTS = { left: 5, top: 3, width: 21, height: 14 } as const;
/** sBerrySpriteData: de dónde sale la baya de cada flecha (x, y, rebote, velocidad x, velocidad y). */
const BERRY_SPRITE_DATA = [[-10, 20, 10, 2, 1], [250, 20, 10, -2, 1], [-10, 140, 10, 2, -1], [250, 140, 10, -2, -1]] as const;

/** El número con signo que cabe en 8 bits, como un `s8` de C. */
const toS8 = (v: number): number => ((v & 0xff) ^ 0x80) - 0x80;

/**
 * La licuadora de bayas (berry_blender.c), contra los rivales del ordenador: el aviso de arranque, la baya de la
 * mochila, las bayas que caen, la licuadora que cae girando, la cuenta atrás, el juego (A cuando la flecha pasa por
 * la tuya), la clasificación, los resultados, el Pokécubo y "¿Otra baya?".
 */
export const runBerryBlenderScreen = async (ctx: MenuContext, controller: BerryBlenderController): Promise<void> => {
  const { scene } = ctx;
  const depth = MENU_DEPTH + 20;
  await ctx.load(() => {
    for (const name of ['outer', 'center']) if (!scene.textures.exists(textureKey(`${DIR}/${name}.png`))) scene.load.image(textureKey(`${DIR}/${name}.png`), ctx.asset(`${DIR}/${name}.png`));
    const sheet = (name: string, w: number, h: number): void => {
      if (!scene.textures.exists(`blender:${name}`)) scene.load.spritesheet(`blender:${name}`, ctx.asset(`${DIR}/${name}.png`), { frameWidth: w, frameHeight: h });
    };
    sheet('arrow', 32, 32);
    sheet('score_symbols', 16, 16);
    sheet('particles', 8, 8);
    sheet('countdown_numbers', 32, 32);
    sheet('start', 64, 32);
    sheet('progress', 8, 8);
    sheet('rpm_digits', 8, 8);
  });
  const fade = new ScreenFade(scene, BLACK, 1);
  try {
    for (;;) {
      const again = await playOnce(ctx, controller, depth, fade);
      if (!again) break;
    }
  } finally {
    fade.destroy();
  }
};

/** Una partida (DoBerryBlending … CB2_CheckPlayAgainLocal). true si se juega otra. */
const playOnce = async (ctx: MenuContext, controller: BerryBlenderController, depth: number, fade: ScreenFade): Promise<boolean> => {
  const { scene } = ctx;
  const objects: { destroy(): void }[] = [];
  const add = <T extends { destroy(): void }>(o: T): T => {
    objects.push(o);
    return o;
  };
  const sound = (id: string): void => ctx.audio?.playSound(id);
  // Fondo: el centro (BG2, afín) y el exterior (BG1), con la sacudida (bg_X, bg_Y).
  add(scene.add.rectangle(0, 0, 240, 160, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(depth - 2));
  const center = add(scene.add.image(120, 80, textureKey(`${DIR}/center.png`)).setOrigin(120 / 256, 80 / 256).setScrollFactor(0).setDepth(depth).setVisible(false));
  const outer = add(scene.add.image(0, 0, textureKey(`${DIR}/outer.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth + 1));
  // Barra de progreso (filas 0 y 1, columnas 11–18) y RPM (fila 17, columnas 12, 13, 14, 16 y 17).
  const bar = Array.from({ length: 8 }, (_, i) => [0, 1].map((row) => add(scene.add.image((11 + i) * 8, row * 8, 'blender:progress', row * 9).setOrigin(0).setScrollFactor(0).setDepth(depth + 2))));
  const rpmCols = [12, 13, 14, 16, 17];
  const rpm = rpmCols.map((c) => add(scene.add.image(c * 8, 17 * 8, 'blender:rpm_digits', 0).setOrigin(0).setScrollFactor(0).setDepth(depth + 2)));
  // Flechas (todas apagadas al principio: anim i + 8).
  const arrows = ARROW_POS.map(([x, y], i) =>
    add(scene.add.sprite(x, y, 'blender:arrow', 0).setFlipX((QUADRANT[i]![0]) < 0).setFlipY((QUADRANT[i]![1]) < 0).setScrollFactor(0).setDepth(depth + 3)),
  );
  const names: GbaText[] = [];
  let bgX = 0;
  let bgY = 0;
  let scale = 80;
  let arrowPos = 0;
  const draw = (): void => {
    center.setPosition(120 - bgX, 80 - bgY).setScale(256 / scale).setRotation((-arrowPos / 0x10000) * Math.PI * 2);
    outer.setPosition(-bgX, -bgY);
    for (const [k, a] of arrows.entries()) a.setPosition((ARROW_POS[k]?.[0] ?? 0) - bgX, (ARROW_POS[k]?.[1] ?? 0) - bgY);
    for (const n of names) n.setVisible(true);
  };
  const drawProgress = (value: number): void => {
    const filled = Math.floor((value * 64) / MAX_PROGRESS_BAR);
    for (let i = 0; i < 8; i++) {
      const sub = i < Math.floor(filled / 8) ? 8 : i === Math.floor(filled / 8) ? filled % 8 : 0;
      bar[i]![0]!.setFrame(sub);
      bar[i]![1]!.setFrame(9 + sub);
    }
  };
  const drawRpm = (speed: number): void => {
    let value = arrowSpeedToRpm(speed);
    const digits: number[] = [];
    for (let i = 0; i < 5; i++) {
      digits.push(value % 10);
      value = Math.floor(value / 10);
    }
    rpm.forEach((img, k) => img.setFrame(digits[4 - k] ?? 0));
  };

  // Ventana de mensajes (PrintMessage: el marco de diálogo y el texto a la velocidad de OPCIONES).
  let msgWindow: GbaWindow | null = null;
  const msgText = add(new GbaText(scene, WIN_MSG.left * 8, WIN_MSG.top * 8 + 1, '', { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 12));
  /** Escribe las páginas; espera A al final de cada una salvo la última si `waitLast` es false (sí/no detrás). */
  const message = async (pages: readonly string[], waitLast = true): Promise<void> => {
    msgWindow ??= add(new GbaWindow(scene, WIN_MSG, { frame: 'dialog', depth: depth + 11 }));
    msgWindow.setVisible(true);
    msgText.setVisible(true);
    for (let i = 0; i < pages.length; i++) {
      const shown = wrapText('normal', pages[i] ?? '', WIN_MSG.width * 8);
      const perChar = framesPerChar();
      let n = 0;
      msgText.setText('');
      while (n < shown.length) {
        if (await waitOrPress(ctx, perChar, ['a', 'b'])) n = shown.length;
        else n++;
        msgText.setText(shown.slice(0, n));
      }
      if (i < pages.length - 1 || waitLast) await ctx.input.next(['a', 'b']);
    }
  };
  const hideMessage = (): void => {
    msgWindow?.setVisible(false);
    msgText.setText('').setVisible(false);
  };

  try {
    // CB2_LoadBerryBlender: el exterior y las flechas, el aviso y a la mochila.
    drawProgress(0);
    drawRpm(0);
    draw();
    await fade.to(BLACK, 0);
    await message(textPages('berry_blender.sText_BerryBlenderStart'));
    await fade.to(BLACK, 1);
    hideMessage();
    // ChooseBerryForMachine: la mochila tiene su propio fundido.
    fade.set(BLACK, 0);
    for (const o of objects) (o as unknown as { setVisible?: (v: boolean) => void }).setVisible?.(false);
    const item = await chooseBlenderBerry(ctx);
    fade.set(BLACK, 1);
    for (const o of objects) (o as unknown as { setVisible?: (v: boolean) => void }).setVisible?.(true);
    center.setVisible(false);
    hideMessage();
    const started = item ? await controller.start(item) : null;
    if (!started) return false;
    const { berries, game } = started;

    // CB2_StartBlenderLocal: las bayas caen una a una (60 imágenes cada una) en la licuadora.
    await fade.to(BLACK, 0);
    const order = [0, 1, 2, 3].filter((arrow) => game.arrowToPlayer[arrow] !== null).sort((a, b) => (game.arrowToPlayer[a] ?? 0) - (game.arrowToPlayer[b] ?? 0));
    for (const arrow of order) {
      const player = game.arrowToPlayer[arrow] ?? 0;
      await throwBerry(ctx, berries[player], arrow, depth + 4);
    }
    // La licuadora cae girando (SE_FALL) y aterriza (SE_TRUCK_DOOR) con los nombres y las flechas encendidas.
    sound('se_fall');
    center.setVisible(true).setDepth(depth + 1.5);
    arrowPos = (BerryBlenderGame.startArrowPos(controller.numPlayers) - ARROW_FALL_ROTATION) & 0xffff;
    await new Promise<void>((resolve) => {
      everyFrame(scene, () => {
        arrowPos = (arrowPos + 0x200) & 0xffff;
        scale += 4;
        if (scale > 255) {
          scale = 256;
          arrowPos = BerryBlenderGame.startArrowPos(controller.numPlayers);
          draw();
          resolve();
          return true;
        }
        draw();
        return false;
      });
    });
    center.setDepth(depth);
    sound('se_truck_door');
    for (let arrow = 0; arrow < 4; arrow++) {
      const player = game.arrowToPlayer[arrow];
      if (player === null || player === undefined) continue;
      arrows[arrow]!.setFrame(1);
      const name = controller.names[player] ?? '';
      const [l, t] = NAME_WINDOWS[arrow]!;
      names.push(add(new GbaText(scene, l * 8 + Math.floor((0x38 - measureText('normal', name)) / 2), t * 8 + 1, name, { colors: player === 0 ? TEXT_COLORS.red : TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 3)));
    }
    // UpdateBlenderLandScreenShake: 20 imágenes de sacudida.
    for (let f = 1; f <= 20; f++) {
      const strength = f < 10 ? 16 : 8;
      const shakeAxis = (v: number): number => (v === 0 ? Math.floor(Math.random() * strength) - strength / 2 : v - Math.sign(v));
      bgX = shakeAxis(bgX);
      bgY = shakeAxis(bgY);
      draw();
      await wait(scene, 1);
    }
    bgX = 0;
    bgY = 0;
    draw();
    await countdown(ctx, depth + 6);

    // CB2_PlayBlender: la música del ciclismo, el motor y el juego.
    ctx.audio?.playMusic('mus_cycling');
    sound('se_berry_blender');
    let pressed = false;
    let listening = true;
    const listen = async (): Promise<void> => {
      while (listening) {
        const b = await ctx.input.next(['a']);
        if (!listening) break;
        if (b === 'a') pressed = true;
      }
    };
    void listen();
    await new Promise<void>((resolve) => {
      everyFrame(scene, () => {
        const a = pressed;
        pressed = false;
        if (a) {
          // El jugador pulsó: su flecha parpadea (anim arrowId + 4).
          const arrow = game.playerToArrow[0] ?? 0;
          flashArrow(scene, arrows[arrow]!);
        }
        const events = game.step(a);
        for (const e of events) scoreSymbol(ctx, e.arrow, e.score, game, depth + 5);
        arrowPos = game.arrowPos;
        bgX = game.bgX;
        bgY = game.bgY;
        drawProgress(game.shownProgress);
        drawRpm(game.speed);
        draw();
        if (game.finished) {
          resolve();
          return true;
        }
        return false;
      });
    });
    listening = false;
    ctx.input.cancel();
    // CB2_EndBlenderGame: la flecha frena hasta pararse.
    await new Promise<void>((resolve) => {
      everyFrame(scene, () => {
        const stopped = game.slowDown();
        arrowPos = game.arrowPos;
        bgX = game.bgX;
        bgY = game.bgY;
        drawRpm(game.speed);
        draw();
        if (stopped) {
          resolve();
          return true;
        }
        return false;
      });
    });
    ctx.audio?.stopSound?.('se_berry_blender');
    ctx.audio?.stopMusic();
    // PrintBlendingRanking, PrintBlendingResults y el Pokécubo.
    const result = controller.finish(game, berries);
    await ranking(ctx, controller, result.places, result.scores, depth + 10);
    await results(ctx, controller, berries, result.places, result.maxRpm, result.frames, depth + 10);
    const made = `${tr(`gPokeblockNames_${result.pokeblock.color}`)}${tr('berry_blender.sText_WasMade')}\n${tr('berry_blender.sText_TheLevelIs')}${pokeblockLevel(result.pokeblock)}${tr('berry_blender.sText_TheFeelIs')}${pokeblockFeel(result.pokeblock)}${tr('berry_blender.sText_Dot2')}`;
    const fanfare = ctx.audio?.playFanfare('mus_level_up');
    await message([made]);
    await fanfare;
    // "¿Otra baya?" (sí/no en 21,9).
    await message(textPages('berry_blender.sText_WouldLikeToBlendAnotherBerry'), false);
    const yes = await runYesNo(ctx, 21, 9, depth + 20);
    let again = false;
    if (yes) {
      const state = controller.playAgain();
      if (state === 'yes') again = true;
      else await message(textPages(state === 'no_berries' ? 'berry_blender.sText_RunOutOfBerriesForBlending' : 'berry_blender.sText_YourPokeblockCaseIsFull'));
    }
    await fade.to(BLACK, 1, 8);
    return again;
  } finally {
    destroyAll(objects);
  }
};

/** CreateBerrySprite + SpriteCB_Berry: la baya sale por el lado de su flecha, rebota 3 veces y desaparece. */
const throwBerry = async (ctx: MenuContext, berry: BlenderBerry | undefined, arrow: number, depth: number): Promise<void> => {
  const { scene } = ctx;
  const key = `berry_pic:${berry?.item ?? ''}`;
  const file = (berry?.item ?? '').replace(/_berry$/, '');
  if (berry && !scene.textures.exists(key)) {
    await ctx.load(() => scene.load.image(key, ctx.asset(`berries/${file}.png`)));
  }
  const [x0, y0, bounce0, xSpeed, ySpeed] = BERRY_SPRITE_DATA[arrow] ?? BERRY_SPRITE_DATA[0]!;
  let targetY = y0;
  let x = x0;
  let y = y0;
  let bounceSpeed = bounce0;
  let upSpeed = 10;
  let bounces = 0;
  const sprite = scene.textures.exists(key) ? scene.add.image(x, y, key).setScrollFactor(0).setDepth(depth) : null;
  // sSpriteAffineAnim_BerryPicRotation1/2: se encoge y gira (a un lado o al otro según la flecha).
  const turn = arrow & 1 ? 3 : -3;
  let angle = 0;
  let size = 256;
  await new Promise<void>((resolve) => {
    everyFrame(scene, () => {
      x += xSpeed;
      y -= toS8(upSpeed);
      y += ySpeed;
      targetY += ySpeed;
      upSpeed--;
      if (targetY < y) {
        bounceSpeed--;
        upSpeed = bounceSpeed;
        if (++bounces > 3) {
          sprite?.destroy();
          resolve();
          return true;
        }
        ctx.audio?.playSound('se_ball_tray_exit');
      }
      angle += turn;
      size = Math.max(64, size - 1);
      sprite?.setPosition(x, y).setRotation((-angle / 256) * Math.PI * 2).setScale(size / 256);
      return false;
    });
  });
  await wait(scene, 60);
};

/** La cuenta atrás (3, 2, 1: caen, rebotan y se van) y "START" (SpriteCB_CountdownNumber, SpriteCB_Start). */
const countdown = async (ctx: MenuContext, depth: number): Promise<void> => {
  const { scene } = ctx;
  const number = scene.add.sprite(120, -16, 'blender:countdown_numbers', 2).setScrollFactor(0).setDepth(depth);
  for (const frame of [2, 1, 0]) {
    number.setFrame(frame);
    let y = -16;
    await new Promise<void>((resolve) => {
      let state = 0;
      let delay = 0;
      everyFrame(scene, () => {
        if (state === 0) {
          y += 8;
          if (y > 88) {
            y = 88;
            state = 1;
            ctx.audio?.playSound('se_ball_bounce_1');
          }
        } else if (state === 1) {
          if (++delay > 20) state = 2;
        } else {
          y += 4;
          if (y > 176) {
            resolve();
            return true;
          }
        }
        number.setY(y);
        return false;
      });
    });
  }
  number.destroy();
  const start = scene.add.image(120, -20, 'blender:start', 0).setScrollFactor(0).setDepth(depth);
  let y = -20;
  let state = 0;
  let delay = 0;
  await new Promise<void>((resolve) => {
    everyFrame(scene, () => {
      if (state === 0) {
        y += 8;
        if (y > 72) {
          y = 72;
          state = 1;
          ctx.audio?.playSound('se_pin');
        }
      } else if (state === 1) {
        if (++delay > 20) state = 2;
      } else {
        y += 4;
        if (y > 156) {
          start.destroy();
          resolve();
          return true;
        }
      }
      start.setY(y);
      return false;
    });
  });
};

/** sAnim_PlayerArrow_*_Flash: 48 (2 imágenes), 32 (5), 48 (3) y encendida (16). */
const flashArrow = (scene: Phaser.Scene, arrow: Phaser.GameObjects.Sprite): void => {
  const steps: [number, number][] = [[3, 2], [2, 5], [3, 3], [1, 5]];
  let k = 0;
  let left = 0;
  everyFrame(scene, () => {
    if (left <= 0) {
      const step = steps[k++];
      if (!step) return true;
      arrow.setFrame(step[0]);
      left = step[1];
    }
    left--;
    return false;
  });
};

/** CreateScoreSymbolSprite: el símbolo junto a la flecha, su sonido y las chispas del centro. */
const scoreSymbol = (ctx: MenuContext, arrow: number, score: BlenderScore, game: BerryBlenderGame, depth: number): void => {
  const { scene } = ctx;
  const [ax, ay] = ARROW_POS[arrow] ?? ARROW_POS[0]!;
  const [qx, qy] = QUADRANT[arrow] ?? QUADRANT[0]!;
  const sprite = scene.add.sprite(ax - 10 * qx, ay - 10 * qy, 'blender:score_symbols', score === 'good' ? 0 : score === 'miss' ? 1 : 2).setScrollFactor(0).setDepth(depth);
  if (score === 'miss') sprite.setFlipX(true);
  ctx.audio?.playSound(score === 'best' ? 'se_ice_stairs' : score === 'good' ? 'se_success' : 'se_failure');
  const baseY = sprite.y;
  let f = 0;
  // BIEN y fallo: 20 imágenes subiendo 1 px cada 3; MUY BIEN: parpadea (8/12 cada 4) y sube hasta 12 px.
  everyFrame(scene, () => {
    f++;
    if (score === 'best') {
      sprite.setFrame(Math.floor((f - 1) / 4) % 2 === 0 ? 2 : 3).setY(baseY - Math.min(12, f * 2));
      if (f >= 20) {
        sprite.destroy();
        return true;
      }
    } else {
      sprite.setY(baseY - Math.floor(f / 3));
      if (f >= 20) {
        sprite.destroy();
        return true;
      }
    }
    return false;
  });
  // CreateParticleSprites: 1 o 2 chispas cerca del borde del centro, que se alejan.
  const limit = Math.floor(Math.random() * 2) + 1;
  for (let i = 0; i < limit; i++) {
    const r = (game.arrowPos + Math.floor(Math.random() * 20)) & 0xff;
    const px = Math.trunc((Math.sin(((r + 64) / 256) * Math.PI * 2) * 256) / 4) + 120;
    const py = Math.trunc((Math.sin((r / 256) * Math.PI * 2) * 256) / 4) + 80;
    const dx = 16 - Math.floor(Math.random() * 32);
    const dy = 16 - Math.floor(Math.random() * 32);
    const p = scene.add.sprite(px, py, 'blender:particles', 0).setScrollFactor(0).setDepth(depth);
    const frames: [number, number][] = [[0, 2], [1, 2], [2, 2], [4, 4], [3, 3], [2, 2], [1, 2], [0, 2]];
    let k = 0;
    let left = 0;
    let ox = 0;
    let oy = 0;
    everyFrame(scene, () => {
      ox += dx;
      oy += dy;
      p.setPosition(px + Math.trunc(ox / 8), py + Math.trunc(oy / 8));
      if (left <= 0) {
        const step = frames[k++];
        if (!step) {
          p.destroy();
          return true;
        }
        p.setFrame(step[0]);
        left = step[1];
      }
      left--;
      return false;
    });
  }
};

/** PrintBlendingRanking: puestos, MUY BIEN / BIEN / fallos de cada uno. */
const ranking = async (ctx: MenuContext, controller: BerryBlenderController, places: readonly number[], scores: readonly (readonly number[])[], depth: number): Promise<void> => {
  const { scene } = ctx;
  await wait(scene, 46);
  const objects: { destroy(): void }[] = [new GbaWindow(scene, WIN_RESULTS, { depth })];
  const x0 = WIN_RESULTS.left * 8;
  const y0 = WIN_RESULTS.top * 8;
  const txt = (x: number, y: number, value: string): void => void objects.push(new GbaText(scene, x0 + x, y0 + y, value, { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 1));
  const title = tr('berry_blender.sText_Ranking');
  txt(Math.floor((168 - measureText('normal', title)) / 2), 1, title);
  objects.push(scene.add.image(128, 52, 'blender:score_symbols', 2).setScrollFactor(0).setDepth(depth + 1));
  objects.push(scene.add.image(160, 52, 'blender:score_symbols', 0).setScrollFactor(0).setDepth(depth + 1));
  objects.push(scene.add.image(192, 52, 'blender:score_symbols', 1).setFlipX(true).setScrollFactor(0).setDepth(depth + 1));
  places.forEach((place, i) => {
    const y = 41 + i * 16;
    txt(0, y, `${i + 1}${tr('berry_blender.sText_Dot')} ${controller.names[place] ?? ''}`);
    const right = (x: number, v: number): void => {
      const s = String(v);
      txt(x + measureText('normal', '000') - measureText('normal', s), y, s);
    };
    right(78, scores[place]?.[0] ?? 0);
    right(78 + 32, scores[place]?.[1] ?? 0);
    right(78 + 64, scores[place]?.[2] ?? 0);
  });
  try {
    await wait(scene, 20);
    await ctx.input.next(['a']);
    ctx.sound('select');
  } finally {
    destroyAll(objects);
  }
};

/** PrintBlendingResults: las bayas de cada uno, la velocidad máxima y el tiempo. */
const results = async (
  ctx: MenuContext,
  controller: BerryBlenderController,
  berries: readonly BlenderBerry[],
  places: readonly number[],
  maxRpm: number,
  frames: number,
  depth: number,
): Promise<void> => {
  const { scene } = ctx;
  await wait(scene, 22);
  const objects: { destroy(): void }[] = [new GbaWindow(scene, WIN_RESULTS, { depth })];
  const x0 = WIN_RESULTS.left * 8;
  const y0 = WIN_RESULTS.top * 8;
  const txt = (x: number, y: number, value: string): void => void objects.push(new GbaText(scene, x0 + x, y0 + y, value, { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 1));
  const right = (end: number, y: number, value: string): void => txt(end - measureText('normal', value), y, value);
  const title = tr('berry_blender.sText_BlendingResults');
  txt(Math.floor((0xa8 - measureText('normal', title)) / 2), 1, title);
  let y = controller.numPlayers === 4 ? 17 : 21;
  for (let i = 0; i < controller.numPlayers; i++, y += 16) {
    const place = places[i] ?? 0;
    txt(8, y, `${i + 1}${tr('berry_blender.sText_Dot')} ${controller.names[place] ?? ''}`);
    const name = berries[place]?.name ?? '';
    txt(0x54, y, `${name.charAt(0)}${name.slice(1).toLowerCase()}${tr('berry_blender.sText_SpaceBerry')}`);
  }
  txt(0, 0x51, tr('berry_blender.sText_MaximumSpeed'));
  right(0xa8, 0x51, `${String(Math.floor(maxRpm / 100)).padStart(3, ' ')}${tr('berry_blender.sText_Dot')}${String(maxRpm % 100).padStart(2, '0')}${tr('berry_blender.sText_RPM')}`);
  txt(0, 0x61, tr('berry_blender.sText_Time'));
  const seconds = Math.floor(frames / 60) % 60;
  const minutes = Math.floor(frames / 3600);
  right(0xa8, 0x61, `${String(minutes).padStart(2, '0')}${tr('berry_blender.sText_Min')}${String(seconds).padStart(2, '0')}${tr('berry_blender.sText_Sec')}`);
  try {
    await ctx.input.next(['a']);
  } finally {
    destroyAll(objects);
  }
};
