import Phaser from 'phaser';
import { CONTESTANT_COUNT, text as tr, textPages, type AppealEvent, type ContestController, type ContestGame } from '@pokejs/core';
import { pictureOf, playAnimation, type AnimBattler } from '../battle/anims/AnimPlayer';
import { measureText, wrapText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { BLACK, ScreenFade, everyFrame, wait, waitOrPress } from './screenFx';
import { FRAMES_PER_CHAR, getOptions } from './settings';
import { MENU_DEPTH, destroyAll, textureKey, type MenuContext } from './ui';

const DIR = 'contest';
/** Recuadro de cada participante (a la derecha, 40 px por turno). */
const BOX_X = 148;
const BOX_H = 40;
/** Ventana de mensajes (abajo a la izquierda). */
const MSG_X = 8;
const MSG_Y = 120;
const MSG_W = 136;
/** Símbolos del juez (judge_symbols.png: remolino, !, !!, 1, 4, ?, estrella). */
const JUDGE_FRAME: Readonly<Record<string, number>> = { repeat: 0, expectant: 1, combo1: 2, combo2: 2, combo3: 2, first: 3, last: 4, question: 5, star: 6 };
const CATEGORY_CONDITION: Readonly<Record<string, string>> = { cool: 'coolness', beauty: 'beauty', cute: 'cuteness', smart: 'smartness', tough: 'toughness' };

/**
 * El concurso (contest.c): el público y la interfaz, el juez, los recuadros de los participantes con sus corazones y
 * estrellas, el medidor de aplausos, elegir movimiento en cada ronda y las actuaciones en el orden del motor
 * (ContestGame.doAppeal), con sus mensajes del original.
 */
export const runContestScreen = async (ctx: MenuContext, controller: ContestController): Promise<void> => {
  const { scene } = ctx;
  const depth = MENU_DEPTH + 20;
  const { game, entry } = controller;
  await ctx.load(() => {
    for (const f of ['interface', 'audience', 'audience2', 'audience_glow', 'judge_eye', 'curtain']) if (!scene.textures.exists(textureKey(`${DIR}/${f}.png`))) scene.load.image(textureKey(`${DIR}/${f}.png`), ctx.asset(`${DIR}/${f}.png`));
    const sheet = (name: string, w: number, h: number): void => {
      if (!scene.textures.exists(`contest:${name}`)) scene.load.spritesheet(`contest:${name}`, ctx.asset(`${DIR}/${name}.png`), { frameWidth: w, frameHeight: h });
    };
    sheet('judge', 64, 64);
    sheet('judge_symbols', 16, 16);
    sheet('hearts', 8, 8);
    sheet('slider_heart', 8, 8);
    sheet('symbols', 8, 8);
    sheet('applause_meter', 8, 16);
    sheet('applause', 64, 32);
    sheet('nextturn', 64, 8);
    sheet('nextturn_numbers', 8, 8);
    sheet('nextturn_random', 8, 8);
  });
  const backKeys = entry.contestants.map((c) => {
    const species = ctx.catalog.species.get(c.species as never);
    return species?.sprites.back ?? null;
  });
  await ctx.load(() => {
    for (const k of backKeys) if (k && !scene.textures.exists(textureKey(k))) scene.load.spritesheet(textureKey(k), ctx.asset(k), { frameWidth: 64, frameHeight: 64 });
  });
  const objects: { destroy(): void }[] = [];
  const add = <T extends { destroy(): void }>(o: T): T => {
    objects.push(o);
    return o;
  };
  add(scene.add.rectangle(0, 0, 240, 160, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(depth - 1));
  const layer = (name: string, d: number): Phaser.GameObjects.Image => add(scene.add.image(0, 0, textureKey(`${DIR}/${name}.png`)).setOrigin(0).setScrollFactor(0).setDepth(d));
  layer('audience', depth);
  // Task_AnimateAudience: el público salta (dos dibujos, 9 veces, 7 fotogramas cada uno).
  const cheering = layer('audience2', depth + 0.1).setVisible(false);
  const animateAudience = (): Promise<void> => everyFrame(scene, (n) => {
    if (n % 7 === 6) cheering.setVisible(!cheering.visible);
    return n >= 9 * 14 - 1;
  }).done.then(() => void cheering.setVisible(false));
  // BlendAudienceBackground: el fondo se pone amarillo con los aplausos (3 pasos por nivel) o negro si no gusta (12).
  const audienceGlow = layer('audience_glow', depth + 0.2).setAlpha(0);
  const blendAudience = (excited: boolean, on: boolean, level: number): void => {
    const target = excited ? level * 3 : 12;
    audienceGlow.setTintFill(excited ? 0xf7de42 : 0x000000);
    everyFrame(scene, (n) => {
      const k = Math.min(target, n + 1);
      audienceGlow.setAlpha((on ? k : target - k) / 16);
      return k >= target;
    });
  };
  const ui = add(scene.add.image(0, 0, textureKey(`${DIR}/interface.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth + 2).setCrop(0, 0, 240, 160));
  // El juez (CreateJudgeSprite en 112,36) y su bocadillo (96,10).
  add(scene.add.image(112, 36, 'contest:judge', 0).setScrollFactor(0).setDepth(depth + 1));
  const bubble = add(scene.add.image(96, 10, 'contest:judge_symbols', 0).setScrollFactor(0).setDepth(depth + 3).setVisible(false));
  // Medidor de aplausos (CreateApplauseMeterSprite en 30,44; 64×32): entra desde la izquierda (x2 = -70) al
  // empezar la ronda y cuando cambia el público; sus 5 casillas son las 17+i y 25+i del sprite.
  const applause = add(scene.add.container(-2, 28).setScrollFactor(0).setDepth(depth + 3).setVisible(false));
  applause.add(scene.add.image(0, 0, 'contest:applause', 0).setOrigin(0));
  const cells = Array.from({ length: 5 }, (_, i) => scene.add.image(8 + i * 8, 16, 'contest:applause_meter', 0).setOrigin(0));
  applause.add(cells);
  const drawMeter = (level: number): void => cells.forEach((c, i) => c.setFrame(i < level ? 1 : 0));
  const slideMeter = async (show: boolean): Promise<void> => {
    if (show === applause.visible) return;
    applause.setVisible(true).setX(show ? -72 : -2);
    await new Promise<void>((resolve) => everyFrame(scene, () => {
      applause.x += show ? 5 : -5;
      const done = show ? applause.x >= -2 : applause.x <= -72;
      if (done) {
        applause.setX(show ? -2 : -72).setVisible(show);
        resolve();
      }
      return done;
    }));
  };

  // Recuadros de los participantes.
  const boxes = entry.contestants.map((c) => {
    const name = add(new GbaText(scene, BOX_X + 5, 0, c.nickname, { font: 'narrow', colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 3));
    const trainerText = `${tr('gText_Slash')}${c.trainerName}`;
    const trainer = add(new GbaText(scene, 240 - 2 - measureText('narrow', trainerText), 0, trainerText, { font: 'narrow', colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 3));
    const hearts = add(scene.add.container(0, 0).setScrollFactor(0).setDepth(depth + 3));
    // UpdateConditionStars: hasta 3 estrellas en la columna 19, una debajo de otra; DrawStatusSymbol: el símbolo
    // (2×2 casillas) en la columna 20.
    const stars = add(scene.add.container(0, 0).setScrollFactor(0).setDepth(depth + 3));
    const symbol = add(scene.add.container(0, 0).setScrollFactor(0).setDepth(depth + 3));
    return { name, trainer, hearts, stars, symbol, value: 0 };
  });
  // El recuadro del jugador va en verde (el 4.º de interface.bin) y los demás en amarillo (el 1.º): se copian
  // encima cuando el orden cambia.
  const playerBox = add(scene.add.image(0, 0, textureKey(`${DIR}/interface.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth + 2).setCrop(BOX_X, 3 * BOX_H, 240 - BOX_X, BOX_H));
  const yellowBox = add(scene.add.image(0, 0, textureKey(`${DIR}/interface.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth + 2).setCrop(BOX_X, 0, 240 - BOX_X, BOX_H));
  const playerIndex = entry.contestants.findIndex((c) => c.isPlayer);
  // StartFlashJudgeAttentionEye: el ojo del recuadro de quien tiene la atención del juez late (de 0 a 16 y vuelta).
  const eyes = entry.contestants.map(() => ({ glow: layer('judge_eye', depth + 2.5).setTintFill(0xffff94).setAlpha(0), on: false, k: 0, step: 1 }));
  const flashing = everyFrame(scene, () => {
    for (const e of eyes) {
      if (!e.on && e.k === 0) continue;
      e.k += e.step;
      if (e.k === 16 || e.k === 0) e.step = -e.step;
      e.glow.setAlpha(e.k / 16);
    }
  });
  objects.push({ destroy: () => flashing.stop() });
  const updateEyes = (): void => eyes.forEach((e, i) => {
    e.on = game.status[i]?.hasJudgesAttention === true;
  });
  // CreateNextTurnSprites: "NEXT" y el número (o "?") de quien ya tiene decidido su turno.
  const nextTurns = entry.contestants.map(() => {
    const box = add(scene.add.container(204, 0).setScrollFactor(0).setDepth(depth + 3.5).setVisible(false));
    box.add(scene.add.image(-28, -4, 'contest:nextturn', 0).setOrigin(0));
    const number = scene.add.image(20, -4, 'contest:nextturn_numbers', 0).setOrigin(0);
    box.add(number);
    return { box, number };
  });
  const showNextTurns = (show: boolean): void => nextTurns.forEach(({ box, number }, i) => {
    const st = game.status[i];
    const visible = show && !!st && st.turnOrderMod !== 0;
    box.setVisible(visible).setY(SLIDER_Y[game.turnOrder[i] ?? i] ?? 36);
    if (visible && st) number.setTexture(st.turnOrderMod === 1 ? 'contest:nextturn_numbers' : 'contest:nextturn_random', st.turnOrderMod === 1 ? st.nextTurnOrder : 0);
  });
  /** BlinkContestantBox: el recuadro de quien actúa crece y vuelve dos veces, medio transparente (7/16). */
  const blinkBox = async (i: number): Promise<void> => {
    const row = game.turnOrder[i] ?? i;
    const source = i === playerIndex ? 3 : 0;
    const texture = scene.textures.get(textureKey(`${DIR}/interface.png`));
    const parts = [0, 1].map((k) => {
      const frame = `box:${source}:${k}`;
      if (!texture.has(frame)) texture.add(frame, 0, 152 + k * 64, source * BOX_H, k === 0 ? 64 : 40, BOX_H);
      const image = scene.add.image(184 + k * 64, row * BOX_H + 32, texture.key, frame).setScrollFactor(0).setDepth(depth + 4.5).setAlpha(7 / 16);
      return image.setDisplayOrigin(32, 32);
    });
    await everyFrame(scene, (n) => {
      const k = Math.floor(n / 15);
      const t = (n % 15) + 1;
      const scale = 256 + 3 * (k % 2 === 0 ? t : 15 - t);
      for (const p of parts) p.setScale(scale / 256);
      return n >= 59;
    }).done;
    destroyAll(parts);
  };
  const placeBoxes = (): void => {
    const order = game.turnOrder[playerIndex] ?? 3;
    playerBox.setY((order - 3) * BOX_H);
    yellowBox.setY(3 * BOX_H).setVisible(order !== 3);
    boxes.forEach((b, i) => {
      const y = (game.turnOrder[i] ?? i) * BOX_H;
      b.name.setY(y + 2);
      b.trainer.setY(y + 2);
      b.hearts.setY(y + 16);
      b.stars.setY(y + 16);
      b.symbol.setY(y + 16);
      eyes[i]?.glow.setCrop(BOX_X, y, 240 - BOX_X, BOX_H);
      sliders[i]?.setY(SLIDER_Y[game.turnOrder[i] ?? i] ?? 36);
    });
  };
  /** UpdateAppealHearts: un corazón cada 10 puntos (rojos; negros si es negativo), hasta 16. */
  const drawHearts = (i: number, value: number): void => {
    const box = boxes[i];
    if (!box) return;
    box.value = value;
    box.hearts.removeAll(true);
    // Casillas en x = 22 + n de la fila turno*5 + 2 (8 por línea, la segunda debajo); rojo o negro con la paleta
    // del participante (hearts.png: una fila por participante).
    const n = Math.max(-16, Math.min(16, Math.trunc(value / 10)));
    for (let k = 0; k < Math.abs(n); k++) {
      box.hearts.add(scene.add.image(176 + (k % 8) * 8, k >= 8 ? 8 : 0, 'contest:hearts', i * 2 + (n < 0 ? 1 : 0)).setOrigin(0));
    }
  };
  const starCount = [0, 0, 0, 0];
  const drawStars = (i: number, n: number): void => {
    const box = boxes[i];
    if (!box) return;
    starCount[i] = n;
    box.stars.removeAll(true);
    for (let k = 0; k < Math.min(3, Math.max(0, n)); k++) box.stars.add(scene.add.image(152, k * 8, 'contest:symbols', 0).setOrigin(0));
  };
  /** DrawStatusSymbol: círculo (resiste), onda (nervioso), X (pierde turnos) o nada. */
  const shownSymbols: number[] = [];
  const drawSymbols = (): void => {
    boxes.forEach((box, i) => {
      box.symbol.removeAll(true);
      const st = game.status[i];
      if (!st) return;
      const col = st.resistant || st.immune || st.jamSafetyCount !== 0 || st.jamReduction !== 0 ? 2 : st.nervous ? 4 : st.numTurnsSkipped !== 0 || st.noMoreTurns ? 6 : -1;
      shownSymbols[i] = col;
      if (col < 0) return;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        box.symbol.add(scene.add.image(160 + dx * 8, dy * 8, 'contest:symbols', dy * 10 + col + dx).setOrigin(0));
      }
    });
  };
  // Los corazones deslizantes (CreateSliderHeartSprites en x 180, y según el turno): x2 = puntos/10*2 (0 a 56).
  const SLIDER_Y = [36, 76, 116, 156];
  const sliders = entry.contestants.map(() => add(scene.add.image(180, 0, 'contest:slider_heart', 0).setScrollFactor(0).setDepth(depth + 3).setVisible(false)));
  /** sAffineAnim_SliderHeart_SpinAppear / _SpinDisappear: salen y se van girando, en 20 fotogramas. */
  const spinSliders = async (appear: boolean): Promise<void> => {
    if (!appear && !sliders.some((h) => h.visible)) return;
    for (const h of sliders) h.setVisible(true);
    await everyFrame(scene, (n) => {
      const t = Math.min(20, n + 1);
      for (const h of sliders) h.setScale((appear ? 56 + 10 * t : 256 - 10 * t) / 256).setAngle(((appear ? -1 : 1) * 20 * t * 360) / 256);
      return t >= 20;
    }).done;
    for (const h of sliders) h.setVisible(appear).setScale(1).setAngle(0);
  };
  const updateSliders = (): Promise<void> => Promise.all(sliders.map((h, i) => new Promise<void>((resolve) => {
    const target = 180 + Math.max(0, Math.min(56, Math.trunc((game.status[i]?.pointTotal ?? 0) / 10) * 2));
    everyFrame(scene, () => {
      if (h.x === target) {
        resolve();
        return true;
      }
      h.x += h.x < target ? 1 : -1;
      return false;
    });
  }))).then(() => undefined);
  // El telón (BG1: curtain.bin) cubre la columna de los recuadros.
  const curtain = add(scene.add.image(0, -160, textureKey(`${DIR}/curtain.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth + 5).setCrop(BOX_X, 0, 240 - BOX_X, 160));
  const moveCurtain = (from: number, to: number): Promise<void> => new Promise<void>((resolve) => {
    curtain.setY(from);
    everyFrame(scene, () => {
      curtain.y = from < to ? Math.min(to, curtain.y + 7) : Math.max(to, curtain.y - 7);
      if (curtain.y === to) {
        resolve();
        return true;
      }
      return false;
    });
  });
  placeBoxes();
  drawMeter(0);

  // Mensajes (Contest_StartTextPrinter) a la velocidad de OPCIONES.
  const msg = add(new GbaText(scene, MSG_X, MSG_Y, '', { colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 4));
  const say = async (pages: readonly string[]): Promise<void> => {
    for (const page of pages) {
      const shown = wrapText('normal', page, MSG_W);
      const perChar = FRAMES_PER_CHAR[getOptions().textSpeed] ?? 1;
      let n = 0;
      msg.setText('');
      while (n < shown.length) {
        if (await waitOrPress(ctx, perChar, ['a', 'b'])) n = shown.length;
        else n++;
        msg.setText(shown.slice(0, n));
      }
      await wait(scene, 30);
    }
  };
  const nick = (i: number): string => entry.contestants[i]?.nickname ?? '';
  const moveName = (move: string | null): string => (move ? ctx.catalog.moves.get(move as never)?.name ?? move : '');

  // El Pokémon que actúa, de espaldas y mirando a la izquierda (CreateContestantSprite): entra por la derecha a 2 píxeles
  // por fotograma y espera 31 (SpriteCB_MonSlideIn).
  let mon: Phaser.GameObjects.Sprite | null = null;
  let acting = 0;
  const picOf = (i: number): { readonly backY: number; readonly size: readonly [number, number] } => {
    const pic = ctx.catalog.species.get(entry.contestants[i]?.species as never)?.battlePic;
    return { backY: pic?.backY ?? 0, size: pic?.backSize ?? [64, 64] };
  };
  const slideIn = async (i: number): Promise<void> => {
    const key = backKeys[i];
    acting = i;
    if (!key) return;
    const sprite = scene.add.sprite(112 + 120, Math.min(104, 80 + picOf(i).backY), textureKey(key), 0).setFlipX(true).setScrollFactor(0).setDepth(depth + 0.8);
    mon = sprite;
    await everyFrame(scene, () => {
      sprite.x -= 2;
      return sprite.x <= 112;
    }).done;
    await wait(scene, 31);
  };
  const slideOut = async (): Promise<void> => {
    const m = mon;
    if (!m) return;
    await new Promise<void>((resolve) => everyFrame(scene, () => {
      m.x -= 6;
      if (m.x < -40) {
        m.destroy();
        resolve();
        return true;
      }
      return false;
    }));
    mon = null;
  };
  const contestant = (i: number, id: number): AnimBattler | null => {
    const key = backKeys[i];
    const c = entry.contestants[i];
    const picture = key ? pictureOf(scene, textureKey(key)) : null;
    return picture && c ? { id, species: String(c.species), picture, size: picOf(i).size, offsetY: picOf(i).backY, elevation: 0, personality: 0, hp: 1, maxHp: 1, visible: true } : null;
  };
  /** La animación del movimiento al actuar, con el concurso de fondo (DoMoveAnim; SetMoveSpecificAnimData). */
  const animateMove = async (moveId: string): Promise<void> => {
    const sprite = mon;
    const battler = contestant(acting, 2);
    if (!battler || !sprite) return;
    const move = ctx.catalog.moves.get(moveId as never);
    // Transformación e Imitación: el participante al que se dirige.
    const target = ['transform', 'role_play'].includes(moveId) ? contestant((acting + 1) % CONTESTANT_COUNT, 0) : null;
    const types: readonly string[] = ctx.catalog.species.get(entry.contestants[acting]?.species as never)?.types ?? [];
    // Rayo Solar, Viento Cortante, Cabezazo y Ataque Aéreo hacen sus dos turnos seguidos.
    const turns = ['solar_beam', 'razor_wind', 'skull_bash', 'sky_attack'].includes(moveId) ? [0, 1] : [moveId === 'curse' && !types.includes('ghost') ? 1 : 0];
    for (const turn of turns) {
      if (turn > 0 && turns.length > 1) await wait(scene, 31);
      await playAnimation(scene, {
        setup: { environment: 'plain', double: false, contest: true, battlers: [battler], contestTarget: target ?? undefined, seed: Math.floor(Math.random() * 0x7fffffff), hour: new Date().getHours() },
        launch: { kind: 'move', id: moveId, attacker: 2, target: 3, turn, friendship: moveId === 'return' ? 255 : 0, ...(move ? { type: move.type, category: move.category } : {}) },
        audio: ctx.audio ?? null, depth: depth + 0.9, hide: [sprite],
      });
    }
  };
  const judge = async (symbol: string): Promise<void> => {
    bubble.setFrame(JUDGE_FRAME[symbol] ?? 0).setVisible(true);
    await wait(scene, 40);
    bubble.setVisible(false);
  };

  /** Lo que pasa en cada actuación (Task_DoAppeals). */
  const play = async (events: readonly AppealEvent[], g: ContestGame): Promise<void> => {
    for (const e of events) {
      switch (e.kind) {
        case 'watching':
          await say(textPages('gText_MonWasWatchingOthers', { STR_VAR_1: nick(e.contestant) }));
          break;
        case 'too_nervous':
          await say(textPages('gText_MonWasTooNervousToMove', { STR_VAR_1: nick(e.contestant), STR_VAR_2: moveName(g.status[e.contestant]?.currMove ?? null) }));
          break;
        case 'appealed':
          ctx.audio?.playSound('se_contest_mons_turn');
          await Promise.all([slideIn(e.contestant), blinkBox(e.contestant)]);
          await say(textPages('gText_MonAppealedWithMove', { STR_VAR_1: nick(e.contestant), STR_VAR_2: moveName(e.move) }));
          await animateMove(e.move);
          break;
        case 'result_text': {
          const appealer = events.find((x) => x.kind === 'appealed');
          const cat = appealer && appealer.kind === 'appealed' ? g.moveInfo(appealer.move)?.category : undefined;
          await say(textPages(`contest_text_tables.${e.stringId}`, {
            STR_VAR_1: nick(e.contestant),
            STR_VAR_2: moveName(g.status[e.contestant]?.currMove ?? null),
            STR_VAR_3: cat ? tr(`contest.category.${cat}.negativeTrait`) : '',
          }));
          break;
        }
        case 'judge':
          await judge(e.symbol);
          showNextTurns(true);
          break;
        case 'hearts':
          drawHearts(e.contestant, e.from + e.delta);
          ctx.audio?.playSound(e.delta >= 0 ? 'se_contest_heart' : 'se_failure');
          await wait(scene, 20);
          break;
        case 'stars': {
          // UpdateConditionStars: SE_EXP_MAX si sube la condición y SE_CONTEST_CONDITION_LOSE si baja.
          const before = starCount[e.contestant] ?? 0;
          if (e.stars > before) ctx.audio?.playSound('se_exp_max');
          else if (e.stars < before) ctx.audio?.playSound('se_contest_condition_lose');
          drawStars(e.contestant, e.stars);
          // DrawStatusSymbols: si el símbolo del participante aparece o desaparece.
          const icon = shownSymbols[e.contestant] ?? -1;
          drawSymbols();
          const now = shownSymbols[e.contestant] ?? -1;
          if (icon !== now) ctx.audio?.playSound(now >= 0 ? 'se_contest_icon_change' : 'se_contest_icon_clear');
          break;
        }
        case 'cant_appeal_next':
          await say(textPages('gText_MonCantAppealNextTurn', { STR_VAR_1: nick(e.contestant) }));
          break;
        case 'combo':
          updateEyes();
          await say(e.completed ? textPages('gText_AppealComboWentOverWell') : textPages('gText_JudgeLookedAtMonExpectantly', { STR_VAR_1: nick(e.contestant) }));
          break;
        case 'repeated':
          await say(textPages('gText_RepeatedAppeal', { STR_VAR_1: nick(e.contestant) }));
          break;
        case 'crowd': {
          const move = g.status[e.contestant]?.currMove ?? null;
          const vars = { STR_VAR_1: nick(e.contestant), STR_VAR_3: e.overrideMove ? moveName(move) : CATEGORY_CONDITION[g.moveInfo(move)?.category ?? 'cool'] ?? '' };
          const key = e.change < 0 ? 'gText_MonsXDidntGoOverWell' : e.applause <= 4 ? 'gText_MonsXWentOverGreat' : 'gText_MonsXGotTheCrowdGoing';
          const excited = e.change >= 0;
          if (!excited) {
            blendAudience(false, true, e.applause);
            ctx.audio?.playFanfare('mus_too_bad');
          }
          await say(textPages(key, vars));
          let cheers: Promise<void> | null = null;
          if (excited) {
            blendAudience(true, true, e.applause);
            cheers = animateAudience();
            ctx.audio?.playSound('se_m_encore2');
          }
          // ShowAndUpdateApplauseMeter: entra, espera 20 fotogramas y se actualiza.
          await slideMeter(true);
          await wait(scene, 20);
          drawMeter(Math.min(5, e.applause));
          await wait(scene, 30);
          await cheers;
          blendAudience(excited, false, e.applause);
          break;
        }
        case 'crowd_frozen':
          await say(textPages('gText_CrowdContinuesToWatchMon', { STR_VAR_1: nick(e.contestant), STR_VAR_2: moveName(g.status[e.contestant]?.currMove ?? null), STR_VAR_3: nick(e.freezer) }));
          await say(textPages('gText_MonsMoveIsIgnored', { STR_VAR_1: nick(e.contestant), STR_VAR_2: moveName(g.status[e.contestant]?.currMove ?? null) }));
          break;
      }
    }
    if (g.applauseLevel === 0) drawMeter(0);
    updateEyes();
    showNextTurns(true);
    await slideOut();
  };

  /** Task_ShowMoveSelectScreen: los cuatro movimientos y la descripción del efecto (A elige). */
  const chooseMove = async (): Promise<number> => {
    const player = entry.contestants.findIndex((c) => c.isPlayer);
    const moves = entry.contestants[player]?.moves ?? [];
    // BG0 y BG2 bajan 160 píxeles a la vez: los recuadros y los mensajes de la pantalla del concurso no se ven.
    ui.setCrop(0, 160, 240, 160).setY(-160);
    const hidden = [msg, playerBox, yellowBox, ...eyes.map((e) => e.glow), ...sliders, ...boxes.flatMap((b) => [b.name, b.trainer, b.hearts, b.stars, b.symbol])];
    for (const o of hidden) o.setVisible(false);
    const list = moves.map((m, i) => add(new GbaText(scene, 10, 88 + i * 16, moveName(m), { colors: TEXT_COLORS.white }).setScrollFactor(0).setDepth(depth + 4)));
    const cursor = add(new GbaText(scene, 2, 88, tr('gText_SelectorArrow3'), { colors: TEXT_COLORS.white }).setScrollFactor(0).setDepth(depth + 4));
    const desc = add(new GbaText(scene, 88, 120, '', { colors: TEXT_COLORS.white }).setScrollFactor(0).setDepth(depth + 4));
    // Los corazones de APPEAL (rojos) y JAM (negros) del efecto: uno cada 10 puntos.
    const meterHearts = add(scene.add.container(0, 0).setScrollFactor(0).setDepth(depth + 4));
    let index = 0;
    const show = (): void => {
      cursor.setY(88 + index * 16);
      const move = moves[index] ?? null;
      const effect = game.moveInfo(move)?.effect;
      desc.setText(effect ? tr(`contest_effect.${effect}`) : '');
      meterHearts.removeAll(true);
      const fx = game.moveEffect(move);
      const row = (count: number, y: number, black: boolean): void => {
        for (let k = 0; k < Math.min(8, Math.trunc(count / 10)); k++) {
          meterHearts.add(scene.add.image(176 + k * 8, y, 'contest:hearts', black ? 7 : 6).setOrigin(0));
        }
      };
      if (fx) {
        row(fx.appeal, 88, false);
        row(fx.jam, 96, true);
      }
    };
    show();
    try {
      for (;;) {
        const b = await ctx.input.next();
        if (b === 'up' && index > 0) index--;
        else if (b === 'down' && index < moves.length - 1) index++;
        else if (b === 'a') {
          ctx.sound('select');
          return index;
        } else continue;
        ctx.sound('select');
        show();
      }
    } finally {
      for (const o of [...list, cursor, desc, meterHearts]) o.destroy();
      for (const o of hidden) o.setVisible(true);
      placeBoxes();
      ui.setCrop(0, 0, 240, 160).setY(0);
    }
  };

  const fade = new ScreenFade(scene, BLACK, 1);
  try {
    ctx.audio?.playMusic('mus_contest');
    curtain.setY(0);
    await fade.to(BLACK, 0);
    // Task_RaiseCurtainAtStart: 60 fotogramas y el telón sube.
    await wait(scene, 61);
    ctx.audio?.playSound('se_contest_curtain_rise');
    await moveCurtain(0, -160);
    const player = entry.contestants.findIndex((c) => c.isPlayer);
    do {
      // "Appeal no. X! Which move will be played?" o, si no puede, "But it can't participate!".
      const canAppeal = game.canUseTurn(player);
      await slideMeter(true);
      await say(textPages(canAppeal ? 'gText_AppealNumWhichMoveWillBePlayed' : 'gText_AppealNumButItCantParticipate', { STR_VAR_1: String(game.appealNumber + 1) }));
      const moves = await controller.aiMoves();
      if (canAppeal) moves[player] = entry.contestants[player]?.moves[await chooseMove()] ?? null;
      game.setChosenMoves(moves);
      // Task_HideApplauseMeterForAppealStart: el medidor sale antes de las actuaciones y los corazones deslizantes
      // desaparecen.
      await slideMeter(false);
      await spinSliders(false);
      for (let turn = 0; turn < CONTESTANT_COUNT; turn++) await play(game.doAppeal(turn), game);
      showNextTurns(false);
      game.finishRound();
      // Task_UpdateHeartSliders: aparecen los corazones deslizantes y van a los puntos totales.
      await wait(scene, 20);
      await spinSliders(true);
      await updateSliders();
      // Task_PrintRoundResultText: cómo le fue al Pokémon del jugador.
      await say(textPages(`contest.sRoundResultTexts_${game.status[player]?.attentionLevel ?? 0}`, { STR_VAR_1: nick(player) }));
      // Task_DropCurtainAtRoundEnd: el telón baja sobre los recuadros (7 píxeles por fotograma), se colocan en el
      // nuevo orden (sin corazones, con las estrellas y los símbolos de la ronda siguiente) y vuelve a subir.
      ctx.audio?.playSound('se_contest_curtain_fall');
      await moveCurtain(-160, 0);
      const more = game.nextRound();
      placeBoxes();
      boxes.forEach((_b, i) => {
        drawHearts(i, 0);
        drawStars(i, Math.trunc((game.status[i]?.condition ?? 0) / 10));
      });
      drawSymbols();
      await wait(scene, 10 + 16 * 2);
      ctx.audio?.playSound('se_contest_curtain_rise');
      await moveCurtain(0, -160);
      if (!more) break;
    } while (true);
    await say(textPages('gText_AllOutOfAppealTime'));
    controller.finish();
    await fade.to(BLACK, 1);
  } finally {
    fade.destroy();
    destroyAll(objects);
    (mon as Phaser.GameObjects.Sprite | null)?.destroy();
  }
};
