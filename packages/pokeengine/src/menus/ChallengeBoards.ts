/** Las dos pantallas propias de los retos: la tabla de tipos de la Mansión (battle_hall_app.c) y la ruleta del salón recreativo (battle_arcade_game_board.c). */
import { textPages, type ArcadeBoard, type HallBoard } from '@pokejs/core';
import type Phaser from 'phaser';
import { fontToFit, measureText } from '../gba/GbaFonts';
import { GbaText, TEXT_COLORS } from '../gba/GbaText';
import type { PadButton } from '../input/VirtualPad';
import { BLACK, ScreenFade, disposables, everyFrame, image, loadImages, tween, wait, FRAME_MS } from './screenFx';
import { runSummary } from './SummaryScreen';
import { MENU_DEPTH, monName, textureKey, type MenuContext } from './ui';

/** La ruta de un dibujo de estas pantallas. */
const F = (name: string): string => `challenge/${name}.png`;
/** Las capas: el fondo, lo que va encima y el cursor. */
const [BACK, ITEMS, CURSOR] = [MENU_DEPTH, MENU_DEPTH + 1, MENU_DEPTH + 3] as const;

/** La tabla: 4 × 5 casillas de 60 × 32; las dos de en medio de la última fila son una sola, la del equipo. */
const GRID = { columns: 4, rows: 5, width: 60, height: 32, name: [8, 13, 48], rank: [25, 1] } as const;
const [LEFT_OF_WIDE, WIDE, WIDE_END, LAST] = [16, 17, 18, 19] as const;
/** El rango más alto: ya no se puede elegir. */
const TOP_RANK = 10;
/** Fotogramas: cuánto dura cada dibujo de un cursor. */
const BLINK = 8;

/** ¿Es la casilla ancha del equipo? */
const isWide = (at: number): boolean => at === WIDE || at === WIDE_END;

/** Adónde va el cursor de la tabla: da la vuelta por los cuatro lados y pasa la casilla ancha de una vez. `before`: la última casilla estrecha (BattleHallApp_HandleDpad). */
export const moveHallCursor = (at: number, button: PadButton, before: number): number => {
  const { columns, rows } = GRID;
  if (button === 'left') return isWide(at) ? LEFT_OF_WIDE : at % columns === 0 ? at + columns - 1 : at - 1;
  if (button === 'right') return isWide(at) ? LAST : at % columns === columns - 1 ? at - columns + 1 : at + 1;
  if (button === 'up') {
    // De la ancha se sube a la columna de la que se venía; si no, a la de la izquierda.
    if (isWide(at)) return before === LAST || before % columns === 2 ? 14 : 13;
    return at < columns ? at + columns * (rows - 1) : at - columns;
  }
  return at >= columns * (rows - 1) ? at - columns * (rows - 1) : at + columns;
};

/** El sitio en la tabla de cada casilla del reto: las diecisiete con tipo van seguidas, y la que no tiene, en la esquina. */
const spotOf = (cell: number, count: number): number => (cell === count - 1 ? LAST : cell);

/** La tabla abierta: el fondo y, encima, las casillas que van en otro color. */
class HallScreen {
  private readonly kept = disposables();
  private readonly looks = disposables();
  private readonly cursor: Phaser.GameObjects.Image;
  private readonly wide: Phaser.GameObjects.Image;
  private readonly blink: { stop(): void };
  private at = 0;

  /** Escribe los nombres y los rangos, y el del Pokémon con el que se juega en la casilla ancha. */
  constructor(private readonly ctx: MenuContext, private readonly board: HallBoard) {
    const { scene } = ctx;
    this.kept.add(image(ctx, F('hall'), 0, 0, BACK));
    /** Un texto pequeño de la tabla. */
    const write = (value: string, x: number, y: number, width: number): void => {
      this.kept.add(new GbaText(scene, x, y, value, { colors: TEXT_COLORS.dark, font: fontToFit(value, 'small', width) }).setDepth(ITEMS + 1).setScrollFactor(0));
    };
    board.cells.forEach((cell, i) => {
      const spot = spotOf(i, board.cells.length);
      const [x, y] = this.corner(spot);
      const [left, top, width] = GRID.name;
      write(cell.name, x + left, y + top, width);
      // El rango que toca ahora: uno más que las veces que se ha ganado. La que no tiene tipo no lleva.
      if (spot !== LAST) write(String(Math.min(TOP_RANK, cell.rank + 1)), x + GRID.rank[0], y + GRID.rank[1], width);
    });
    const [mon] = board.party;
    const name = mon ? monName(ctx.catalog, mon) : '';
    write(name, 120 - Math.floor(measureText('small', name) / 2), 128 + 8, 100);
    // Los cursores: el de una casilla parpadea entre sus dos dibujos.
    this.cursor = this.kept.add(scene.add.image(0, 0, textureKey(F('hall_cursor')), 0).setOrigin(0).setScrollFactor(0).setDepth(CURSOR));
    this.wide = this.kept.add(image(ctx, F('hall_wide'), GRID.width, 131, CURSOR));
    this.blink = everyFrame(scene, (frame) => { this.cursor.setFrame(Math.floor(frame / BLINK) % 2); });
  }

  /** La esquina de una casilla. */
  private corner(spot: number): readonly [number, number] {
    return [(spot % GRID.columns) * GRID.width, Math.floor(spot / GRID.columns) * GRID.height];
  }

  /** Lleva el cursor a una casilla. */
  move(to: number): void {
    this.at = to;
    const [x, y] = this.corner(to);
    this.cursor.setPosition(x, y).setVisible(!isWide(to));
    this.wide.setVisible(isWide(to));
  }

  /** Pinta unas casillas apagadas y, si se dice, la elegida. */
  paint(off: readonly number[], chosen?: number): void {
    for (const o of this.looks.all.splice(0)) o.destroy();
    /** Un trozo del fondo en otro color, encima del de siempre. */
    const patch = (name: string, spot: number): void => {
      const [x, y] = this.corner(spot);
      this.looks.add(image(this.ctx, F(name), 0, 0, ITEMS).setCrop(x, y, GRID.width, GRID.height));
    };
    off.forEach((spot) => patch('hall_off', spot));
    if (chosen !== undefined) patch('hall_on', chosen);
  }

  /** Dónde está el cursor. */
  get spot(): number {
    return this.at;
  }

  /** Las que no se pueden elegir: las que ya están al máximo y la que no tiene tipo; contra el jefe, todas menos esa. */
  closed(boss: boolean): number[] {
    const { cells } = this.board;
    return cells.flatMap((cell, i) => {
      const last = i === cells.length - 1;
      return (boss ? !last : last || cell.rank >= TOP_RANK) ? [spotOf(i, cells.length)] : [];
    });
  }

  /** Quita la pantalla. */
  destroy(): void {
    this.blink.stop();
    for (const o of [...this.looks.all, ...this.kept.all]) o.destroy();
  }
}

/** BattleHallApp: elegir en la tabla el tipo contra el que se lucha. Devuelve el número de la casilla. */
export const runHallBoard = async (ctx: MenuContext, board: HallBoard): Promise<number> => {
  await loadImages(ctx, ['hall', 'hall_on', 'hall_off', 'hall_wide'].map(F));
  await ctx.load(() => {
    if (!ctx.scene.textures.exists(textureKey(F('hall_cursor')))) ctx.scene.load.spritesheet(textureKey(F('hall_cursor')), ctx.asset(F('hall_cursor')), { frameWidth: GRID.width, frameHeight: GRID.height });
  });
  const fade = new ScreenFade(ctx.scene, BLACK, 1);
  let screen = new HallScreen(ctx, board);
  // Se empieza por la última que se eligió.
  let before = spotOf(board.initial, board.cells.length);
  let boss = false;
  let picked = 0;
  screen.move(before);
  screen.paint(screen.closed(boss));
  try {
    await fade.to(BLACK, 0);
    for (;;) {
      const button = await ctx.input.next(['a', 'up', 'down', 'left', 'right']);
      const at = screen.spot;
      if (button !== 'a') {
        ctx.sound('select');
        if (!isWide(at)) before = at;
        screen.move(moveHallCursor(at, button, before));
        continue;
      }
      // La ancha enseña la ficha del Pokémon con el que se juega.
      if (isWide(at)) {
        ctx.sound('select');
        await fade.to(BLACK, 1);
        screen.destroy();
        await runSummary(ctx, board.party, 0);
        screen = new HallScreen(ctx, board);
        screen.move(at);
        screen.paint(screen.closed(boss));
        await fade.to(BLACK, 0);
        continue;
      }
      if (screen.closed(boss).includes(at)) {
        ctx.sound('error');
        continue;
      }
      ctx.sound('select');
      const cell = at === LAST ? board.cells.length - 1 : at;
      const { name, rank } = board.cells[cell] as HallBoard['cells'][number];
      screen.paint(screen.closed(boss), at);
      const sure = await ctx.say(textPages(boss ? 'hallBoard.confirmBoss' : 'hallBoard.confirm', { STR_VAR_1: name, STR_VAR_2: String(rank + 1) }).join('\n\n'), true);
      ctx.dialog.close();
      screen.paint(screen.closed(boss));
      if (!sure) continue;
      if (boss) return picked;
      picked = cell;
      if (!board.boss) return picked;
      // La jefa se mete en medio: solo se la puede elegir a ella, pero cuenta la casilla de antes.
      await ctx.say(textPages('hallBoard.boss').join('\n\n'));
      ctx.dialog.close();
      boss = true;
      screen.move(LAST);
      screen.paint(screen.closed(boss));
    }
  } finally {
    await fade.to(BLACK, 1);
    screen.destroy();
    fade.destroy();
  }
};

/** La ruleta: dónde va la primera casilla, cuánto hay de una a otra y lo que mide cada una. */
const BOARD = { side: 4, x: 50, y: 13, right: 36, down: 34, size: 32, cursor: 36 } as const;
/** Los dibujos de la cuenta atrás, detrás de los 32 efectos, y cuántas casillas tiene la tira. */
const [COUNTDOWN, PANELS] = [[32, 33, 34], 35] as const;
/** Fotogramas: antes de destapar, cada número, lo que se espera parado y cuándo se para sola. */
const TIME = { closed: 10, count: 24, stopped: 30, limit: 900 } as const;

/** Dónde cae el cursor de la ruleta en el salto siguiente: el de al lado o, a su aire, cualquiera. */
export const nextPanel = (at: number, random: boolean, count: number, dice: () => number = Math.random): number => (random ? Math.floor(dice() * count) : (at + 1) % count);

/** BattleArcadeGameBoard: las casillas se destapan, el cursor salta de una a otra y A lo para. Devuelve la casilla. */
export const runArcadeBoard = async (ctx: MenuContext, board: ArcadeBoard): Promise<number> => {
  const { scene } = ctx;
  await loadImages(ctx, ['arcade', 'arcade_closed'].map(F));
  await ctx.load(() => {
    for (const [name, size] of [['arcade_panels', BOARD.size], ['arcade_cursor', BOARD.cursor]] as const) {
      if (!scene.textures.exists(textureKey(F(name)))) scene.load.spritesheet(textureKey(F(name)), ctx.asset(F(name)), { frameWidth: size, frameHeight: size });
    }
  });
  const kept = disposables();
  const fade = new ScreenFade(scene, BLACK, 1);
  const cover = kept.add(image(ctx, F('arcade_closed'), 0, 0, BACK));
  /** La esquina de una casilla. */
  const corner = (i: number): readonly [number, number] => [BOARD.x + (i % BOARD.side) * BOARD.right, BOARD.y + Math.floor(i / BOARD.side) * BOARD.down];
  const panels = board.panels.map((_, i) => kept.add(scene.add.image(...corner(i), textureKey(F('arcade_panels')), 0).setOrigin(0).setScrollFactor(0).setDepth(ITEMS).setVisible(false)));
  const cursor = kept.add(scene.add.image(0, 0, textureKey(F('arcade_cursor')), 0).setOrigin(0).setScrollFactor(0).setDepth(CURSOR).setVisible(false));
  let at = nextPanel(0, true, panels.length);
  /** Lleva el cursor a su casilla. */
  const place = (): void => { const [x, y] = corner(at); cursor.setPosition(x - 2, y - 2); };
  // Lo que enseña cada casilla; las dos hileras de la tira se alternan solas.
  let shown = panels.map(() => COUNTDOWN[0] as number);
  const blink = everyFrame(scene, (frame) => {
    const step = Math.floor(frame / BLINK) % 2;
    panels.forEach((panel, i) => panel.setFrame((shown[i] ?? 0) + step * PANELS));
    cursor.setFrame(step);
  });
  try {
    place();
    await fade.to(BLACK, 0);
    await wait(scene, TIME.closed);
    // Se destapa y todas cuentan: tres, dos, uno.
    cover.setTexture(textureKey(F('arcade')));
    panels.forEach((panel) => panel.setVisible(true));
    for (const number of COUNTDOWN) {
      shown = panels.map(() => number);
      ctx.sound('open');
      await wait(scene, TIME.count);
    }
    shown = [...board.panels];
    cursor.setVisible(true);
    // El cursor salta cada `delay` fotogramas hasta que se pulsa A; si no se pulsa, se para solo.
    let stopped = false;
    void ctx.input.next(['a']).then(() => { stopped = true; }, () => { stopped = true; });
    await everyFrame(scene, (frame) => {
      if (stopped || frame >= TIME.limit) return true;
      if ((frame + 1) % board.delay === 0) {
        at = nextPanel(at, board.random, panels.length);
        place();
        ctx.sound('select');
      }
      return false;
    }).done;
    // Al parar, todas enseñan la que ha salido.
    const event = board.panels[at] ?? 0;
    shown = panels.map(() => event);
    ctx.sound('save');
    await wait(scene, TIME.stopped);
    return at;
  } finally {
    await tween(scene, { targets: cursor, alpha: 0, duration: FRAME_MS });
    await fade.to(BLACK, 1);
    blink.stop();
    for (const o of kept.all) o.destroy();
    fade.destroy();
  }
};
