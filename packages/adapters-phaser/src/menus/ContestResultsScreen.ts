import Phaser from 'phaser';
import { CONTEST_RANKS, text as tr, textPages, type ContestController } from '@pokejs/core';
import { measureText, type GbaFontId } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import { BLACK, ScreenFade, everyFrame, wait } from './screenFx';
import { MENU_DEPTH, destroyAll, textureKey, type MenuContext } from './ui';

const DIR = 'contest';
/**
 * Task_CreateConfetti: un papelito cada 5 fotogramas (hasta 40) que cae balanceándose y se va a la derecha.
 */
const dropConfetti = (ctx: MenuContext, depth: number): { destroy(): void } => {
  const { scene } = ctx;
  const random = (n: number): number => Math.floor(Math.random() * n);
  interface Bit { readonly image: Phaser.GameObjects.Image; x: number; y: number; readonly spin: number; readonly width: number; readonly speed: number; phase: number; rest: number }
  let bits: Bit[] = [];
  const run = everyFrame(scene, (n) => {
    if (n % 5 === 4 && bits.length < 40) {
      const x = random(240) - 20;
      bits.push({ image: scene.add.image(x, 44, 'contest:confetti', random(17)).setScrollFactor(0).setDepth(depth), x, y: 44, spin: random(512), width: random(24) + 16, speed: random(256) + 48, phase: 0, rest: 0 });
    }
    bits = bits.filter((b) => {
      b.phase += b.spin;
      const delta = b.rest + b.speed;
      b.x += delta >> 8;
      b.rest = delta & 0xff;
      b.y++;
      b.image.setPosition(b.x + Math.trunc(Math.sin(((b.phase >> 8) * Math.PI) / 128) * b.width), b.y);
      if (b.x <= 248 && b.y <= 116) return true;
      b.image.destroy();
      return false;
    });
  });
  return {
    destroy: () => {
      run.stop();
      for (const b of bits) b.image.destroy();
      bits = [];
    },
  };
};

/** NUM_BAR_SEGMENTS × BAR_SEGMENT_LENGTH. */
const MAX_BAR_LENGTH = 88;
/** El recuadro que entra deslizándose (TEXT_BOX_Y y la velocidad 1088/256 píxeles por fotograma). */
const TEXT_BOX_Y = 144;
const SLIDE = 1088;

/** CalculateContestantsResultData: longitudes de las barras y estrellas/corazones de cada participante. */
const resultData = (round1: readonly number[], round2: readonly number[], total: readonly number[], place: readonly number[]) => {
  let highest = Math.max(...total);
  if (highest < 0) highest = Math.min(...total);
  const div = Math.abs(highest) || 1;
  const relative = (points: number): number => {
    let r = Math.trunc((points * 1000) / div);
    if (r % 10 > 4) r += 10;
    return Math.trunc(r / 10);
  };
  const bar = (rel: number): number => {
    let b = Math.trunc((rel * 0x5800) / 100);
    if ((b & 0xff) > 0x7f) b += 0x100;
    return b >> 8;
  };
  return round1.map((r1, i) => {
    const r2 = round2[i] ?? 0;
    // GetNumPreliminaryPoints / GetNumRound2Points (con tope de 10).
    const ceilDiv = (n: number, d: number): number => {
      const v = Math.trunc((n * 65536) / d);
      let out = v >> 16;
      if (v & 0xffff) out++;
      return out === 0 && n ? 1 : out;
    };
    const stars = Math.min(10, ceilDiv(Math.max(0, r1), 0x3f));
    const hearts = Math.min(10, ceilDiv(Math.abs(r2), 80));
    let barPre = bar(relative(r1));
    let barR2 = bar(relative(Math.abs(r2)));
    const lost = r2 < 0;
    if (place[i]) {
      if (barPre + (lost ? -barR2 : barR2) === MAX_BAR_LENGTH) {
        if (!lost && barR2 > 0) barR2--;
        else if (barPre > 0) barPre--;
      }
    }
    return { stars, hearts, lost, barPre, barR2 };
  });
};

/**
 * ShowContestResults (contest_util.c): la cabecera con el rango y la categoría, una fila por participante (icono,
 * nombre/entrenador, estrellas de la primera ronda y corazones de las actuaciones), "Announcing the results!", las
 * barras que crecen ronda a ronda, el puesto de cada uno, "{entrenador}'s {Pokémon} won!" con el estandarte y el
 * ganador; A para salir.
 */
export const runContestResults = async (ctx: MenuContext, controller: ContestController): Promise<void> => {
  const { scene } = ctx;
  const depth = MENU_DEPTH + 20;
  const { entry, game } = controller;
  const standings = entry.standings ?? game.finalStandings();
  const header = `results_header_${CONTEST_RANKS[entry.rank] ?? 'normal'}_${entry.category}`;
  const icons = entry.contestants.map((c) => ctx.catalog.species.get(c.species as never)?.sprites.icon ?? null);
  const winner = standings.place.indexOf(0);
  const front = ctx.catalog.species.get(entry.contestants[winner]?.species as never)?.sprites.front ?? null;
  await ctx.load(() => {
    for (const f of ['results_bg', 'results_interface', 'results_winner_banner', 'results_winner_box', 'results_winner_glow', header]) {
      if (!scene.textures.exists(textureKey(`${DIR}/${f}.png`))) scene.load.image(textureKey(`${DIR}/${f}.png`), ctx.asset(`${DIR}/${f}.png`));
    }
    const sheet = (name: string, w: number, h: number): void => {
      if (!scene.textures.exists(`contest:${name}`)) scene.load.spritesheet(`contest:${name}`, ctx.asset(`${DIR}/${name}.png`), { frameWidth: w, frameHeight: h });
    };
    sheet('results_bar', 8, 8);
    sheet('results_place', 8, 8);
    sheet('results_marks', 8, 8);
    sheet('results_marks_lit', 8, 8);
    sheet('confetti', 8, 8);
    sheet('results_text_window', 8, 8);
    for (const k of icons) if (k && !scene.textures.exists(textureKey(k))) scene.load.spritesheet(textureKey(k), ctx.asset(k), { frameWidth: 32, frameHeight: 32 });
    if (front && !scene.textures.exists(textureKey(front))) scene.load.spritesheet(textureKey(front), ctx.asset(front), { frameWidth: 64, frameHeight: 64 });
  });
  const objects: { destroy(): void }[] = [];
  const add = <T extends { destroy(): void }>(o: T): T => {
    objects.push(o);
    return o;
  };
  const image = (key: string, d: number): Phaser.GameObjects.Image =>
    add(scene.add.image(0, 0, textureKey(`${DIR}/${key}.png`)).setOrigin(0).setScrollFactor(0).setDepth(d));
  add(scene.add.rectangle(0, 0, 240, 160, 0x000000).setOrigin(0).setScrollFactor(0).setDepth(depth - 1));
  // Task_SlideContestResultsBg: el fondo se desliza sin parar.
  const bg = add(scene.add.tileSprite(0, 0, 240, 160, textureKey(`${DIR}/results_bg.png`)).setOrigin(0).setScrollFactor(0).setDepth(depth));
  const sliding = everyFrame(scene, () => {
    bg.setTilePosition((bg.tilePositionX + 2) % 256, (bg.tilePositionY + 1) % 256);
  });
  objects.push({ destroy: () => sliding.stop() });
  image('results_interface', depth + 1);
  if (scene.textures.exists(textureKey(`${DIR}/${header}.png`))) image(header, depth + 1);
  const data = resultData(game.round1, standings.round2, standings.total, standings.place);

  // Cada fila: icono (3, i*3+4), nombre y entrenador (ventana en 7, i*3+4), estrellas y corazones (19+j, i*3+5/6).
  const marks: Phaser.GameObjects.Image[][] = [];
  const hearts: Phaser.GameObjects.Image[][] = [];
  const iconSprites: (Phaser.GameObjects.Image | null)[] = [];
  entry.contestants.forEach((c, i) => {
    const rowY = (i * 3 + 4) * 8;
    const icon = icons[i];
    // LoadContestMonIcon: el icono sin sus 4 primeras filas (32×24).
    iconSprites.push(icon ? add(scene.add.image(24, rowY - 4, textureKey(icon), 0).setOrigin(0).setScrollFactor(0).setDepth(depth + 2).setCrop(0, 4, 32, 24)) : null);
    // GetFontIdToFit: el estrecho o, si no cabe en 49 píxeles, el pequeño estrecho.
    const font: GbaFontId = measureText('narrow', c.nickname) <= 49 ? 'narrow' : 'small_narrow';
    add(new GbaText(scene, 56, rowY + 2, c.nickname, { font, colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 2));
    add(new GbaText(scene, 56 + 50, rowY + 2, `${tr('gText_Slash')}${c.trainerName}`, { font: 'narrow', colors: TEXT_COLORS.dark }).setScrollFactor(0).setDepth(depth + 2));
    const d = data[i]!;
    marks.push(Array.from({ length: 10 }, (_, j) => add(scene.add.image(152 + j * 8, rowY + 8, 'contest:results_marks', j < d.stars ? 2 : 0).setOrigin(0).setScrollFactor(0).setDepth(depth + 2))));
    hearts.push(Array.from({ length: 10 }, (_, j) => add(scene.add.image(152 + j * 8, rowY + 16, 'contest:results_marks', j < d.hearts ? (d.lost ? 7 : 5) : 3).setOrigin(0).setScrollFactor(0).setDepth(depth + 2))));
  });
  // La barra de cada fila (BG2: 11 casillas desde x = 7 en la fila i*3+6).
  // Task_FlashStarsAndHearts: mientras se cuentan, las estrellas y los corazones brillan.
  const lit = [...marks, ...hearts].flat().map((m) => [m, add(scene.add.image(m.x, m.y, 'contest:results_marks_lit', m.frame.name).setOrigin(0).setScrollFactor(0).setDepth(m.depth + 0.1).setAlpha(0))] as const);
  let flashing: { stop(): void } | null = null;
  const flash = (): void => {
    let coeff = 0;
    let step = 1;
    flashing = everyFrame(scene, (n) => {
      if (n % 2 === 0) return;
      coeff += step;
      if (coeff === 16) step = -1;
      else if (coeff === 0) step = 1;
      for (const [mark, glow] of lit) glow.setFrame(mark.frame.name).setAlpha(coeff / 16);
    });
  };
  objects.push({ destroy: () => flashing?.stop() });
  const barLength = [0, 0, 0, 0];
  const barTiles = entry.contestants.map((_c, i) =>
    Array.from({ length: 11 }, (_, s) => add(scene.add.image((s + 7) * 8, (i * 3 + 6) * 8, 'contest:results_bar', 0).setOrigin(0).setScrollFactor(0).setDepth(depth + 2).setVisible(false))));
  const drawBar = (i: number): void => {
    const len = barLength[i]!;
    barTiles[i]!.forEach((t, s) => {
      const offset = len >= (s + 1) * 8 ? 8 : len >= s * 8 ? len % 8 : 0;
      t.setFrame(offset).setVisible(true);
    });
  };

  // El recuadro de texto que entra por la derecha (DrawResultsTextWindow + StartTextBoxSlideIn).
  const textBox = add(scene.add.container(0, TEXT_BOX_Y - 16).setScrollFactor(0).setDepth(depth + 6).setVisible(false));
  const showTextBox = (text: string): number => {
    textBox.removeAll(true);
    const tileWidth = Math.min(30, Math.trunc((measureText('normal', text) + 9) / 8));
    const tile = (frame: number, x: number, y: number): void => {
      textBox.add(scene.add.image(x, y, 'contest:results_text_window', frame).setOrigin(0));
    };
    tile(0, 0, 0);
    tile(4, 0, 8);
    tile(4, 0, 16);
    tile(2, 0, 24);
    for (let i = 0; i < tileWidth; i++) {
      tile(6, (i + 1) * 8, 0);
      textBox.add(scene.add.rectangle((i + 1) * 8, 8, 8, 16, 0xffffff).setOrigin(0));
      tile(7, (i + 1) * 8, 24);
    }
    tile(1, (tileWidth + 1) * 8, 0);
    tile(5, (tileWidth + 1) * 8, 8);
    tile(5, (tileWidth + 1) * 8, 16);
    tile(3, (tileWidth + 1) * 8, 24);
    textBox.add(new GbaText(scene, 8, 8, text, { colors: TEXT_COLORS.dark }));
    return (240 - (tileWidth + 2) * 8) / 2;
  };
  const slide = async (fromX: number, toX: number): Promise<void> => {
    textBox.setVisible(true).setX(fromX);
    let distance = 0;
    await new Promise<void>((resolve) => everyFrame(scene, () => {
      const delta = distance + SLIDE;
      const step = delta >> 8;
      distance = (distance + SLIDE) & 0xff;
      textBox.x = fromX > toX ? Math.max(toX, textBox.x - step) : Math.min(toX, textBox.x + step);
      if (textBox.x === toX) {
        resolve();
        return true;
      }
      return false;
    }));
  };
  const textIn = async (key: string, vars: Record<string, string> = {}): Promise<void> => {
    const x = showTextBox(textPages(key, vars).join(' '));
    await slide(272, x);
  };
  const textOut = async (): Promise<void> => {
    await slide(textBox.x, -260);
    textBox.setVisible(false);
  };

  /** UpdateContestResultBars: una casilla (estrella o corazón) por paso, de derecha a izquierda, y la barra crece. */
  const grow = async (round2: boolean): Promise<void> => {
    for (let step = 0; ; step++) {
      const moving: Promise<void>[] = [];
      let up = 0;
      let down = 0;
      data.forEach((d, i) => {
        const count = round2 ? d.hearts : d.stars;
        if (step >= count) return;
        const row = round2 ? hearts[i]! : marks[i]!;
        row[count - step - 1]?.setFrame(round2 ? (d.lost ? 6 : 4) : 1);
        const per = ((round2 ? d.barR2 : d.barPre) * 65536) / count;
        let target = Math.trunc(per * (step + 1));
        if ((target & 0xffff) > 0x7fff) target += 0x10000;
        const amount = target >> 16;
        const goal = round2 ? (d.lost ? -amount + d.barPre : amount + d.barPre) : amount;
        if (round2 && d.lost) down++;
        else up++;
        // Task_UpdateContestResultBar: un píxel por fotograma hasta el objetivo (o el tope).
        moving.push(new Promise<void>((resolve) => everyFrame(scene, () => {
          const len = barLength[i]!;
          const atLimit = goal < len ? len <= 0 : len >= MAX_BAR_LENGTH;
          if (len !== goal) barLength[i] = atLimit ? goal : len + (goal < len ? -1 : 1);
          drawBar(i);
          if (barLength[i] === goal) {
            resolve();
            return true;
          }
          return false;
        })));
      });
      if (moving.length === 0) return;
      if (down) ctx.audio?.playSound('se_boo');
      if (up) ctx.audio?.playSound('se_pin');
      await Promise.all(moving);
    }
  };

  const fade = new ScreenFade(scene, BLACK, 1);
  try {
    ctx.audio?.playMusic('mus_contest_results');
    await fade.to(BLACK, 0);
    // Task_AnnouncePreliminaryResults.
    await textIn('gText_AnnouncingResults');
    await wait(scene, 120);
    await textOut();
    await wait(scene, 21);
    flash();
    await textIn('gText_PreliminaryResults');
    await grow(false);
    await textOut();
    await wait(scene, 21);
    await textIn('gText_Round2Results');
    await grow(true);
    await textOut();
    await wait(scene, 31);
    // Task_DrawFinalStandingNumber: el puesto de cada uno, del cuarto al primero (40 fotogramas entre ellos).
    const order = [...standings.place.keys()].sort((a, b) => (standings.place[b] ?? 0) - (standings.place[a] ?? 0));
    let last = 3;
    for (const i of order) {
      const place = standings.place[i] ?? 3;
      await wait(scene, (last - place) * 40);
      last = place;
      const rowY = (i * 3 + 5) * 8;
      [0, 1].forEach((dx) => {
        add(scene.add.image(8 + dx * 8, rowY, 'contest:results_place', place * 2 + dx).setOrigin(0).setScrollFactor(0).setDepth(depth + 3));
        add(scene.add.image(8 + dx * 8, rowY + 8, 'contest:results_place', 8 + place * 2 + dx).setOrigin(0).setScrollFactor(0).setDepth(depth + 3));
      });
      ctx.audio?.playSound('se_contest_place');
    }
    await wait(scene, 31);
    // Task_HighlightWinnersBox: su recuadro, con otra paleta que late.
    const boxY = (winner * 3 + 4) * 8;
    image('results_winner_box', depth + 1.5).setCrop(0, boxY, 256, 24);
    const glow = image('results_winner_glow', depth + 1.6).setCrop(0, boxY, 256, 24).setTintFill(0x6be7de).setAlpha(1 / 16);
    let coeff = 1;
    let step = 1;
    const beating = everyFrame(scene, () => {
      glow.setAlpha(coeff / 16);
      coeff += step;
      if (coeff === 16) step = -1;
      else if (coeff === 0) step = 1;
    });
    objects.push({ destroy: () => beating.stop() });
    // El icono del ganador salta (BounceMonIconInBox) y sale el texto.
    const winnerIcon = iconSprites[winner];
    if (winnerIcon) {
      let frame = 0;
      for (let k = 0; k < 14; k++) {
        frame ^= 1;
        winnerIcon.setFrame(frame);
        await wait(scene, 4);
      }
      winnerIcon.setFrame(0);
    }
    await wait(scene, 21);
    const w = entry.contestants[winner];
    await textIn('gText_ContestantsMonWon', { STR_VAR_1: w?.trainerName ?? '', STR_VAR_2: w?.nickname ?? '' });
    // Task_ShowWinnerMonBanner: la franja se abre desde el centro (±32) y el ganador entra por la derecha.
    const banner = image('results_winner_banner', depth + 4);
    const mask = scene.make.graphics({}, false);
    const drawMask = (h: number): void => {
      mask.clear();
      mask.fillStyle(0xffffff).fillRect(0, 80 - h, 240, h * 2);
    };
    drawMask(0);
    banner.setMask(mask.createGeometryMask());
    const mon = front ? add(scene.add.image(240 + 32, 80, textureKey(front), 0).setScrollFactor(0).setDepth(depth + 5)) : null;
    const confetti = dropConfetti(ctx, depth + 4.5);
    objects.push(confetti);
    for (let h = 2; h <= 32; h += 2) {
      drawMask(h);
      await wait(scene, 1);
    }
    if (mon) {
      await wait(scene, 10);
      const species = entry.contestants[winner]?.species;
      if (species) ctx.audio?.playCry?.(species);
      let distance = 0;
      await new Promise<void>((resolve) => everyFrame(scene, () => {
        const delta = distance + 0x600;
        mon.x = Math.max(120, mon.x - (delta >> 8));
        distance = (distance + 0x600) & 0xff;
        if (mon.x === 120) {
          resolve();
          return true;
        }
        return false;
      }));
    }
    await wait(scene, 121);
    if (mon) {
      let distance = 0;
      await new Promise<void>((resolve) => everyFrame(scene, () => {
        const delta = distance + 0x600;
        mon.x -= delta >> 8;
        distance = (distance + 0x600) & 0xff;
        if (mon.x < -32) {
          resolve();
          return true;
        }
        return false;
      }));
    }
    for (let h = 32; h >= 0; h -= 2) {
      drawMask(h);
      await wait(scene, 1);
    }
    mask.destroy();
    confetti.destroy();
    // Task_SetSeenWinnerMon: A para seguir.
    await ctx.input.next(['a']);
    await controller.markSeen();
    await fade.to(BLACK, 1);
  } finally {
    fade.destroy();
    destroyAll(objects);
  }
};
