import { text as tr } from '@pokejs/core';
import Phaser from 'phaser';
import type { GameCornerView, IAudioPort, RouletteGame, RouletteSelection, SlotMachineGame } from '@pokejs/core';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import type { PadButton } from '../input/VirtualPad';

/** Lo que el Casino necesita de la escena que lo aloja. */
export interface GameCornerHost {
  readonly scene: Phaser.Scene;
  wait(ms: number): Promise<void>;
  /** Captura los botones (null = los devuelve al diálogo). */
  setCapture(fn: ((button: PadButton) => boolean) | null): void;
  /** Mensaje del cuadro de diálogo (con `yesno` devuelve la respuesta). */
  ask(text: string, yesno: boolean): Promise<boolean>;
  closeMessage(): Promise<void>;
  audio(): IAudioPort | null;
  loadOnce(enqueue: () => void): Promise<void>;
  assetsBase: string;
  /** ¿Se mantiene pulsado ese botón? */
  held?(button: PadButton): boolean;
}

const FRAME_MS = 1000 / 60;
const TEXT_STYLE = { fontFamily: 'monospace', fontSize: '10px', color: '#f8f8f8' } as const;
const SYMBOLS_KEY = 'gamecorner:symbols';

/** Espera a que se pulse un botón de la lista. */
const nextButton = (host: GameCornerHost, accept: readonly PadButton[]): Promise<PadButton> =>
  new Promise((resolve) => {
    host.setCapture((button) => {
      if (accept.includes(button)) {
        host.setCapture(() => true);
        resolve(button);
      }
      return true;
    });
  });

/**
 * Tragaperras: tres rodillos de 21 símbolos que giran a `speed` píxeles por fotograma
 * (24 px por símbolo, como el original). ABAJO mete una ficha, ARRIBA apuesta el máximo,
 * A empieza la tirada y para cada rodillo, B pregunta si salir.
 */
export const playSlotMachine = async (host: GameCornerHost, game: SlotMachineGame, view: GameCornerView): Promise<void> => {
  const { scene } = host;
  const rules = game.rules;
  await host.loadOnce(() => {
    if (!scene.textures.exists(SYMBOLS_KEY)) scene.load.spritesheet(SYMBOLS_KEY, `${host.assetsBase}gamecorner/symbols.png`, { frameWidth: 32, frameHeight: 32 });
  }).catch(() => undefined);
  const hasSprites = scene.textures.exists(SYMBOLS_KEY);
  const sound = (id: keyof GameCornerView['sounds'] & string): void => {
    const s = view.sounds[id];
    if (s) host.audio()?.playSound(s);
  };
  const fanfare = async (id: string): Promise<void> => {
    const s = view.sounds[id];
    if (s) await host.audio()?.playFanfare(s);
  };

  const CELL = 24;
  const REEL_X = [76, 120, 164];
  const TOP = 36; // fila 1 (arriba) en y = TOP + CELL/2
  const root = scene.add.container(0, 0).setScrollFactor(0).setDepth(DEPTH.ui - 1);
  root.add(scene.add.rectangle(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2, SCREEN_WIDTH, SCREEN_HEIGHT, 0x1b1b3a));
  root.add(scene.add.rectangle(SCREEN_WIDTH / 2, TOP + CELL * 1.5, 140, CELL * 3 + 8, 0x0b0b18).setStrokeStyle(2, 0xe0b040));
  // Líneas de premio según la apuesta (centro, arriba/abajo, diagonales).
  const lines = scene.add.graphics();
  root.add(lines);
  const drawLines = (bet: number, lit: readonly (readonly [number, number, number])[] = []): void => {
    lines.clear();
    const rowY = (r: number) => TOP + (r - 1) * CELL + CELL / 2;
    const all: [number, number, number][] = [[2, 2, 2]];
    if (bet > 1) all.push([1, 1, 1], [3, 3, 3]);
    if (bet > 2) all.push([1, 2, 3], [3, 2, 1]);
    for (const rows of all) {
      const on = lit.some((l) => l[0] === rows[0] && l[1] === rows[1] && l[2] === rows[2]);
      lines.lineStyle(on ? 2 : 1, on ? 0xffe066 : 0x5a5a8a, on ? 1 : 0.6);
      lines.beginPath();
      lines.moveTo(REEL_X[0]! - 22, rowY(rows[0]));
      rows.forEach((r, i) => lines.lineTo(REEL_X[i]!, rowY(r)));
      lines.lineTo(REEL_X[2]! + 22, rowY(rows[2]));
      lines.strokePath();
    }
  };
  // Rodillos: cada uno, 5 imágenes que se desplazan (una de margen arriba y otra abajo).
  const reelImages: Phaser.GameObjects.GameObject[][] = [];
  const offsets = [0, 0, 0]; // desplazamiento en píxeles dentro del símbolo actual (0..CELL-1)
  const maskShape = scene.make.graphics({}, false).fillRect(REEL_X[0]! - 18, TOP, REEL_X[2]! - REEL_X[0]! + 36, CELL * 3);
  const mask = maskShape.createGeometryMask();
  const makeSymbol = (sym: number): Phaser.GameObjects.GameObject => {
    if (hasSprites) return scene.add.image(0, 0, SYMBOLS_KEY, sym).setScale(0.75).setMask(mask);
    return scene.add.text(0, 0, rules.symbols[sym] ?? '?', { ...TEXT_STYLE, fontSize: '8px' }).setOrigin(0.5).setMask(mask);
  };
  for (let r = 0; r < 3; r++) {
    const imgs: Phaser.GameObjects.GameObject[] = [];
    for (let k = 0; k < 5; k++) {
      const img = makeSymbol(0);
      imgs.push(img);
      root.add(img);
    }
    reelImages.push(imgs);
  }
  const drawReel = (reel: number): void => {
    // Fila k-1 (0 = la que queda oculta arriba) con el desplazamiento actual hacia abajo.
    reelImages[reel]!.forEach((obj, k) => {
      const sym = game.symbolAt(reel, k - 1);
      const y = TOP + (k - 1) * CELL + CELL / 2 + offsets[reel]!;
      if (obj instanceof Phaser.GameObjects.Image) obj.setFrame(sym).setPosition(REEL_X[reel]!, y);
      else (obj as Phaser.GameObjects.Text).setText(rules.symbols[sym] ?? '?').setPosition(REEL_X[reel]!, y);
    });
  };
  const n = game.symbolsPerReel;
  /** Avanza un rodillo `px` píxeles hacia abajo (la posición baja una casilla cada CELL). */
  const advance = (reel: number, px: number): void => {
    offsets[reel]! += px;
    while (offsets[reel]! >= CELL) {
      offsets[reel]! -= CELL;
      game.positions[reel] = ((game.positions[reel]! - 1) % n + n) % n;
    }
    drawReel(reel);
  };
  for (let r = 0; r < 3; r++) drawReel(r);

  const coinsText = scene.add.text(8, 6, '', TEXT_STYLE);
  const betText = scene.add.text(8, 18, '', TEXT_STYLE);
  const boltText = scene.add.text(SCREEN_WIDTH - 8, 6, '', { ...TEXT_STYLE, color: '#ffe066' }).setOrigin(1, 0);
  const reelTimeText = scene.add.text(SCREEN_WIDTH - 8, 18, '', { ...TEXT_STYLE, color: '#ff9f43' }).setOrigin(1, 0);
  const info = scene.add.text(SCREEN_WIDTH / 2, TOP + CELL * 3 + 14, '', { ...TEXT_STYLE, align: 'center' }).setOrigin(0.5, 0);
  const help = scene.add.text(SCREEN_WIDTH / 2, SCREEN_HEIGHT - 18, tr('slots.help'), { ...TEXT_STYLE, fontSize: '8px', color: '#9a9ac0' }).setOrigin(0.5, 0);
  root.add([coinsText, betText, boltText, reelTimeText, info, help]);
  const refresh = (): void => {
    coinsText.setText(`${tr('ui.coins')} ${String(game.coins).padStart(4, '0')}`);
    betText.setText(`${tr('slots.bet')} ${'●'.repeat(game.bet)}${'○'.repeat(rules.maxBet - game.bet)}`);
    boltText.setText(game.powerBolts > 0 ? `⚡×${game.powerBolts}` : '');
    reelTimeText.setText(game.reelTimeLeft > 0 ? `${tr('slots.reel_time_label')} ${game.reelTimeLeft}` : '');
    drawLines(Math.max(1, game.bet));
  };
  refresh();

  try {
    let replay = false;
    for (;;) {
      // ---- Apuesta (salvo repetición)
      if (!replay) {
        if (game.coins <= 0 && game.bet === 0) {
          await host.ask(rules.texts.noCoins, false);
          await host.closeMessage();
          break;
        }
        info.setText(game.reelTimeLeft > 0 ? tr('slots.reel_time_aim') : tr('slots.insert_coins'));
        let quit = false;
        while (game.bet === 0 || game.bet < rules.maxBet) {
          const button = await nextButton(host, ['down', 'up', 'a', 'b']);
          if (button === 'down') {
            if (game.addCoin()) sound('bet');
          } else if (button === 'up') {
            if (game.betMax()) sound('bet');
            else {
              await host.ask(rules.texts.needCoins, false);
              await host.closeMessage();
            }
          } else if (button === 'a' && game.bet > 0) break;
          else if (button === 'b') {
            const yes = await host.ask(rules.texts.quit, true);
            await host.closeMessage();
            if (yes) {
              game.quit();
              quit = true;
              break;
            }
          }
          refresh();
        }
        if (quit) break;
      }
      refresh();
      // ---- Tirada
      const start = game.startSpin();
      if (start.reelTime) {
        info.setText(tr('slots.reel_time'));
        await fanfare('reelTime').catch(() => undefined);
        if (start.reelTime.spins > 0) {
          info.setText(tr('slots.reel_time_spins', { spins: start.reelTime.spins }));
          await fanfare('win').catch(() => undefined);
        } else {
          if (start.reelTime.explodes) {
            sound('explosion');
            scene.cameras.main.shake(300, 0.01);
          }
          info.setText(tr('slots.nothing'));
          await fanfare('tooBad').catch(() => undefined);
        }
        refresh();
      }
      info.setText(tr('slots.press_stop'));
      let speed = start.speed;
      let pressed = false;
      host.setCapture((button) => {
        if (button === 'a') pressed = true;
        return true;
      });
      for (let reel = 0; reel < 3; reel++) {
        pressed = false;
        // Gira hasta que se pulse A.
        while (!pressed) {
          for (let r = reel; r < 3; r++) advance(r, speed);
          await host.wait(FRAME_MS);
        }
        sound('stop');
        // Encaja en la casilla siguiente y deja que la máquina decida cuántas más gira.
        while (offsets[reel] !== 0) {
          const step = Math.min(speed, CELL - offsets[reel]!);
          for (let r = reel; r < 3; r++) advance(r, r === reel ? step : speed);
          await host.wait(FRAME_MS);
        }
        const before = game.positions[reel]!;
        const stop = game.stopReel(reel, before);
        game.positions[reel] = before;
        for (let i = 0; i < stop.extraTurns * CELL; i += speed) {
          for (let r = reel; r < 3; r++) advance(r, r === reel ? Math.min(speed, stop.extraTurns * CELL - i) : speed);
          await host.wait(FRAME_MS);
        }
        game.positions[reel] = stop.position;
        offsets[reel] = 0;
        drawReel(reel);
        // Sacudida al parar.
        const shake = Math.min(4, 1 + stop.extraTurns);
        for (let k = 0; k < 6; k++) {
          for (const obj of reelImages[reel]!) (obj as Phaser.GameObjects.Image).y += k % 2 === 0 ? shake : -shake;
          await host.wait(FRAME_MS * 2);
        }
        drawReel(reel);
      }
      host.setCapture(() => true);
      // ---- Premio
      const result = game.settle();
      drawLines(Math.max(1, game.bet || 1), result.lines.map((l) => l.rows));
      if (result.matches.length > 0) {
        info.setText(result.bonus === 'big' ? tr('slots.big_bonus') : result.bonus === 'reg' ? tr('slots.reg_bonus') : result.payout > 0 ? tr('slots.payout', { coins: result.payout }) : tr('slots.replay'));
        await fanfare(result.bonus ? 'jackpot' : 'win').catch(() => undefined);
        // Las fichas suben de una en una (en el modelo ya están sumadas).
        const shown = { coins: game.coins - result.payout };
        for (let i = 0; i < result.payout; i++) {
          shown.coins++;
          coinsText.setText(`${tr('ui.coins')} ${String(Math.min(shown.coins, game.coins)).padStart(4, '0')}`);
          if (i % 2 === 0) sound('coin');
          await host.wait(result.payout > 30 ? FRAME_MS : FRAME_MS * 4);
        }
      } else {
        info.setText(tr('slots.nothing'));
        await host.wait(64 * FRAME_MS);
      }
      speed = rules.speeds.normal;
      replay = result.replay;
      refresh();
      if (!replay && game.coins >= 9999) {
        await host.ask(rules.texts.maxCoins, false);
        await host.closeMessage();
      }
    }
  } finally {
    host.setCapture(null);
    root.destroy();
    maskShape.destroy();
  }
};

/** Colores del tablero de la ruleta (naranja, verde, morado). */
const COLOR_FILL = [0xf08a24, 0x3fae49, 0x8e5cc4];

/**
 * Ruleta: la rueda a la izquierda (12 casillas que giran sin parar) y el tablero a la
 * derecha (columnas = Pokémon, filas = colores). Las flechas eligen, A apuesta y lanza.
 */
export const playRoulette = async (host: GameCornerHost, game: RouletteGame, view: GameCornerView): Promise<void> => {
  const { scene } = host;
  const rules = game.rules;
  const icons = rules.pokes.map((p) => p.name.toLowerCase());
  await host.loadOnce(() => {
    for (const name of [...icons, 'shroomish', 'taillow', 'ball']) {
      const key = `gamecorner:${name}`;
      if (!scene.textures.exists(key)) scene.load.image(key, `${host.assetsBase}gamecorner/${name}.png`);
    }
  }).catch(() => undefined);
  const has = (name: string) => scene.textures.exists(`gamecorner:${name}`);
  const sound = (id: string): void => {
    const s = view.sounds[id];
    if (s) host.audio()?.playSound(s);
  };
  const fanfare = async (id: string): Promise<void> => {
    const s = view.sounds[id];
    if (s) await host.audio()?.playFanfare(s);
  };

  const root = scene.add.container(0, 0).setScrollFactor(0).setDepth(DEPTH.ui - 1);
  root.add(scene.add.rectangle(SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2, SCREEN_WIDTH, SCREEN_HEIGHT, 0x0f3b2e));
  const CX = 62;
  const CY = 74;
  const R = 54;
  const per = game.degreesPerSlot;
  const wheelG = scene.add.graphics();
  root.add(wheelG);
  const slotIcons = rules.wheel.map((s) => {
    const name = icons[s.poke] ?? '';
    const obj = has(name) ? scene.add.image(0, 0, `gamecorner:${name}`) : scene.add.text(0, 0, name.slice(0, 2).toUpperCase(), { ...TEXT_STYLE, fontSize: '7px' }).setOrigin(0.5);
    root.add(obj);
    return obj;
  });
  const hitBalls = rules.wheel.map(() => {
    const obj = has('ball') ? scene.add.image(0, 0, 'gamecorner:ball').setScale(0.6) : scene.add.circle(0, 0, 3, 0xffffff);
    obj.setVisible(false);
    root.add(obj);
    return obj;
  });
  const ball = has('ball') ? scene.add.image(0, 0, 'gamecorner:ball').setScale(0.7) : scene.add.circle(0, 0, 3, 0xffffff);
  ball.setVisible(false);
  root.add(ball);
  const polar = (angle: number, radius: number) => {
    const a = Phaser.Math.DegToRad(angle);
    return { x: CX + Math.sin(a) * radius, y: CY - Math.cos(a) * radius };
  };
  let wheelAngle = 0;
  const drawWheel = (): void => {
    wheelG.clear();
    wheelG.fillStyle(0x3a2412).fillCircle(CX, CY, R + 4);
    rules.wheel.forEach((s, i) => {
      const a0 = Phaser.Math.DegToRad(wheelAngle + i * per - 90);
      const a1 = Phaser.Math.DegToRad(wheelAngle + (i + 1) * per - 90);
      wheelG.fillStyle(COLOR_FILL[s.color] ?? 0x888888, game.hitSlots.has(i) ? 0.45 : 1);
      wheelG.slice(CX, CY, R, a0, a1, false).fillPath();
      const c = polar(wheelAngle + i * per + per / 2, R - 12);
      slotIcons[i]!.setPosition(c.x, c.y);
      const b = polar(wheelAngle + i * per + per / 2, R - 26);
      hitBalls[i]!.setPosition(b.x, b.y).setVisible(game.hitSlots.has(i));
    });
    wheelG.fillStyle(0xe0c080).fillCircle(CX, CY, 14);
  };

  // Tablero: celda (fila, columna); fila 0 = cabeceras de Pokémon, columna 0 = colores.
  const GX = 132;
  const GY = 22;
  const CW = 21;
  const CH = 22;
  const grid = scene.add.graphics();
  root.add(grid);
  const cellLabels: Phaser.GameObjects.GameObject[] = [];
  icons.forEach((name, c) => {
    const x = GX + (c + 1) * CW + CW / 2;
    const obj = has(name) ? scene.add.image(x, GY + CH / 2, `gamecorner:${name}`) : scene.add.text(x, GY + CH / 2, name.slice(0, 2), { ...TEXT_STYLE, fontSize: '7px' }).setOrigin(0.5);
    cellLabels.push(obj);
  });
  root.add(cellLabels);
  const multText = scene.add.text(GX, GY + CH * 4 + 6, '', TEXT_STYLE);
  const coinsText = scene.add.text(8, 4, '', TEXT_STYLE);
  const ballsText = scene.add.text(GX, 6, '', { ...TEXT_STYLE, fontSize: '8px' });
  const info = scene.add.text(GX, GY + CH * 4 + 20, '', { ...TEXT_STYLE, fontSize: '8px', wordWrap: { width: SCREEN_WIDTH - GX - 4 } });
  const helperSprite = { obj: null as Phaser.GameObjects.Image | null };
  root.add([multText, coinsText, ballsText, info]);
  let cursor = { r: 1, c: 1 };
  const selectionAt = (r: number, c: number): RouletteSelection | null => {
    if (r === 0 && c === 0) return null;
    if (r === 0) return { kind: 'poke', poke: c - 1 };
    if (c === 0) return { kind: 'color', color: r - 1 };
    return { kind: 'square', color: r - 1, poke: c - 1 };
  };
  const drawGrid = (): void => {
    grid.clear();
    for (let r = 0; r <= rules.colors.length; r++) {
      for (let c = 0; c <= rules.pokes.length; c++) {
        const x = GX + c * CW;
        const y = GY + r * CH;
        if (r === 0 && c === 0) continue;
        const fill = r === 0 ? 0x24543f : COLOR_FILL[r - 1] ?? 0x888888;
        const sel = selectionAt(r, c);
        const spent = sel ? game.isSpent(sel) : true;
        grid.fillStyle(fill, spent ? 0.35 : c === 0 || r === 0 ? 0.8 : 0.55).fillRect(x + 1, y + 1, CW - 2, CH - 2);
        if (sel?.kind === 'square' && game.hitSlots.has(game.slotOf(sel.color, sel.poke))) grid.fillStyle(0xffffff).fillCircle(x + CW / 2, y + CH / 2, 3);
      }
    }
    grid.lineStyle(2, 0xffe066).strokeRect(GX + cursor.c * CW, GY + cursor.r * CH, CW, CH);
    const sel = selectionAt(cursor.r, cursor.c);
    const m = sel ? game.multiplier(sel) : 0;
    multText.setText(`×${m}`);
    coinsText.setText(`${tr('ui.coins')} ${String(game.coins).padStart(4, '0')}`);
    ballsText.setText(`${tr('roulette.balls')} ${'●'.repeat(rules.ballsPerRound - game.ballNum)}`);
  };
  let spinning = true;
  const spinTimer = scene.time.addEvent({
    delay: FRAME_MS,
    loop: true,
    callback: () => {
      if (!spinning) return;
      wheelAngle = (wheelAngle + 1) % 360;
      drawWheel();
    },
  });
  drawWheel();
  drawGrid();
  const say = async (text: string, yesno = false): Promise<boolean> => {
    const answer = await host.ask(text.replace('{STR_VAR_1}', String(game.minBet)), yesno);
    await host.closeMessage();
    return answer;
  };

  try {
    info.setText(rules.texts.controls.replace('\n', ' '));
    for (;;) {
      // ---- Elegir apuesta
      drawGrid();
      let chosen: RouletteSelection | null = null;
      while (!chosen) {
        const button = await nextButton(host, ['up', 'down', 'left', 'right', 'a', 'b']);
        const rows = rules.colors.length;
        const cols = rules.pokes.length;
        if (button === 'up') cursor = { ...cursor, r: (cursor.r + rows) % (rows + 1) };
        if (button === 'down') cursor = { ...cursor, r: (cursor.r + 1) % (rows + 1) };
        if (button === 'left') cursor = { ...cursor, c: (cursor.c + cols) % (cols + 1) };
        if (button === 'right') cursor = { ...cursor, c: (cursor.c + 1) % (cols + 1) };
        if (cursor.r === 0 && cursor.c === 0) cursor = button === 'up' || button === 'left' ? { r: 0, c: 1 } : { r: 1, c: 0 };
        if (button !== 'a' && button !== 'b') sound('select');
        drawGrid();
        if (button === 'a') {
          const sel = selectionAt(cursor.r, cursor.c);
          if (sel && !game.isSpent(sel)) {
            sound('bet');
            chosen = sel;
          } else sound('boo');
        }
        if (button === 'b' && (await say(rules.texts.keepPlaying, true)) === false) return;
      }
      // ---- Lanzar la bola
      const result = game.throwBall(chosen, wheelAngle, view.hour());
      drawGrid();
      sound('ball');
      const frames = Math.max(60, Math.round(result.travel / 3));
      const startWheel = wheelAngle;
      spinning = false;
      ball.setVisible(true);
      for (let f = 1; f <= frames; f++) {
        const t = f / frames;
        const ease = 1 - (1 - t) * (1 - t);
        wheelAngle = (startWheel + result.wheelTurn * t) % 360;
        drawWheel();
        const p = polar(result.startAngle + result.travel * ease, R + 2 - (R - 24) * Math.max(0, (t - 0.6) / 0.4));
        ball.setPosition(p.x, p.y);
        await host.wait(FRAME_MS);
      }
      // Rebota a la de al lado o la saca un Pokémon.
      if (result.landing !== 'direct') {
        sound('bounce');
        if (result.helper !== null) {
          const name = result.helper === 0 ? 'shroomish' : 'taillow';
          if (has(name)) {
            helperSprite.obj = scene.add.image(CX, CY - R - 8, `gamecorner:${name}`).setScrollFactor(0).setDepth(DEPTH.ui);
            root.add(helperSprite.obj);
          }
          void host.audio()?.playCry(rules.helpers[result.helper].replace(/^SPECIES_/, '').toLowerCase());
          await host.wait(500);
        }
        await host.wait(250);
      }
      ball.setVisible(false);
      helperSprite.obj?.destroy();
      helperSprite.obj = null;
      spinning = true;
      drawWheel();
      // ---- Resultado
      if (result.won) {
        sound('coin');
        await fanfare(result.multiplier >= (rules.multipliers[rules.multipliers.length - 1] ?? 12) ? 'jackpot' : 'win').catch(() => undefined);
        await say(result.multiplier >= (rules.multipliers[rules.multipliers.length - 1] ?? 12) ? rules.texts.jackpot : rules.texts.hit);
        await say(rules.texts.won.replace('{STR_VAR_1}', String(result.payout)));
      } else await say(rules.texts.miss);
      drawGrid();
      // ---- Fin de turno (Task_TryPrintEndTurnMsg)
      if (!game.canPlay()) {
        await say(rules.texts.noCoinsLeft);
        return;
      }
      if (game.roundOver) {
        await say(rules.texts.boardCleared);
        game.clearBoard();
        drawWheel();
        drawGrid();
      }
      if (game.coins >= game.maxCoins) await say(rules.texts.coinCaseFull);
      if (!(await say(rules.texts.keepPlaying, true))) return;
    }
  } finally {
    spinTimer.remove();
    host.setCapture(null);
    root.destroy();
  }
};
