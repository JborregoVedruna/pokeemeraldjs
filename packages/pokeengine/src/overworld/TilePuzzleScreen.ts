import type Phaser from 'phaser';
import { text as tr, type TilePuzzleGame, type TilePuzzleRules } from '@pokejs/core';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { enterHelp } from '../help/enterHelp';
import type { PadButton } from '../input/VirtualPad';
import { Layer } from '../menus/frameScreen';
import { everyFrame } from '../menus/screenFx';
import type { GameCornerHost } from './GameCorner';

/** Las capas, de atrás adelante: el tablero, los marcos de las casillas, las piezas, la cogida, el cursor, el destello y el telón. */
const BACK = DEPTH.ui - 20;
const [MARKS, PIECES, HELD, CURSOR, FLASH, CURTAIN] = [BACK + 1, BACK + 2, BACK + 3, BACK + 4, BACK + 5, BACK + 6] as const;
/** Lo que mide una casilla, dónde empieza la primera y lo que mide el tablero entero, que no cabe de alto. */
const [CELL, LEFT, TALL] = [32, 24, 192] as const;
/** Lo que se levanta la pieza que se tiene cogida. */
const LIFT = 2;
/** Fotogramas: un cuarto de vuelta, el telón y el destello de resolverlo. Y los puntos por fotograma que corre la vista. */
const TIME = { turn: 8, curtain: 16, flash: 16 } as const;
const SCROLL = 4;
/** Los tres marcos del dibujo: donde se dejaría, el sitio de donde viene y los dos a la vez. */
const FRAMES = { here: 0, from: 1, both: 2 } as const;
const STEPS: Readonly<Partial<Record<PadButton, readonly [number, number]>>> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** El centro de una casilla en el tablero. */
const center = (cell: number): number => cell * CELL + CELL / 2;

/** La pantalla del puzle: el tablero, más alto que la pantalla, sube y baja con el cursor. */
class TilePuzzle {
  private readonly layer: Layer;
  private readonly back: Phaser.GameObjects.Image;
  private readonly pieces: Phaser.GameObjects.Image[];
  private readonly cursor: Phaser.GameObjects.Image;
  private readonly origin: Phaser.GameObjects.Image;
  private readonly flash: Phaser.GameObjects.Rectangle;
  private readonly curtain: Phaser.GameObjects.Rectangle;
  private readonly queue: PadButton[] = [];
  /** La casilla del cursor, la pieza cogida (-1, ninguna) y lo que ha corrido la vista. */
  private x = 1;
  private y = 1;
  private held = -1;
  private scroll = 0;

  /** Monta la pantalla, tapada en negro, y se queda con los botones. `index`: qué puzle es. */
  constructor(private readonly host: GameCornerHost, private readonly game: TilePuzzleGame, private readonly sounds: TilePuzzleRules['sounds'], index: number) {
    const { scene } = host;
    this.layer = new Layer(scene, 'tile_puzzle', CURTAIN);
    this.back = this.layer.image('board', 0, 0, BACK, 0);
    this.pieces = game.pieces.map((_, i) => this.layer.image(`pieces_${index}`, 0, 0, PIECES).setFrame(i));
    this.origin = this.layer.image('frames', 0, 0, MARKS).setFrame(FRAMES.from).setVisible(false);
    this.cursor = this.layer.image('frames', 0, 0, CURSOR).setFrame(FRAMES.here);
    // El destello blanco de cuando se resuelve y el telón de entrar y salir.
    const cover = (color: number, depth: number, alpha: number): Phaser.GameObjects.Rectangle =>
      this.layer.keep(scene.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, color, alpha).setOrigin(0).setScrollFactor(0).setDepth(depth));
    this.flash = cover(0xffffff, FLASH, 0);
    this.curtain = cover(0, CURTAIN, 1);
    host.setCapture((button) => {
      this.queue.push(button);
      return true;
    });
    this.draw();
  }

  /** Quita la pantalla y devuelve los botones. */
  destroy(): void {
    this.host.setCapture(null);
    this.layer.destroy();
  }

  /** Se juega hasta que sale el dibujo o se deja. Devuelve si se ha resuelto. */
  async play(): Promise<boolean> {
    await this.fade(true);
    await this.tellHint();
    let playing = true;
    while (playing && !this.game.solved) playing = await this.act(await this.nextButton());
    if (this.game.solved) await this.celebrate();
    await this.fade(false);
    return this.game.solved;
  }

  /** Lo que hace cada botón. Devuelve si se sigue jugando. */
  private async act(button: PadButton): Promise<boolean> {
    const step = STEPS[button];
    if (step) await this.step(step);
    else if (button === 'a') this.take();
    else if (button === 'l' || button === 'r') await this.turn(button === 'l');
    else if (button === 'start' || button === 'select') await this.tellHint();
    // Con una pieza en la mano, B la devuelve a su sitio; si no, pregunta si dejarlo.
    else if (this.held >= 0) this.release();
    else {
      const quit = await this.host.ask(tr('tilePuzzle.quit'), true);
      await this.host.closeMessage();
      return !quit;
    }
    return true;
  }

  /** La pista del dibujo y cómo se juega. */
  private async tellHint(): Promise<void> {
    await this.host.ask(`${tr(this.game.board.hint)}\n\n${tr('tilePuzzle.controls')}`, false);
    await this.host.closeMessage();
  }

  /** Mueve el cursor una casilla, si la hay, y corre la vista hasta que se vea. */
  private async step([dx, dy]: readonly [number, number]): Promise<void> {
    if (!this.game.inside(this.x + dx, this.y + dy)) return;
    this.x += dx;
    this.y += dy;
    // La vista deja siempre a la vista la casilla entera.
    const wanted = Math.min(TALL - SCREEN_HEIGHT, Math.max(0, center(this.y) - SCREEN_HEIGHT / 2));
    this.draw();
    if (wanted === this.scroll) return;
    await this.frames(() => {
      this.scroll += Math.max(-SCROLL, Math.min(SCROLL, wanted - this.scroll));
      this.draw();
      return this.scroll === wanted;
    });
  }

  /** Coge la pieza de debajo del cursor o deja la que se lleva. */
  private take(): void {
    if (this.held >= 0) {
      if (!this.game.move(this.held, this.x, this.y)) return this.sound('deny');
      return this.release();
    }
    const piece = this.game.at(this.x, this.y);
    if (!this.game.movable(piece)) return this.sound('deny');
    this.sound('pick');
    this.held = piece;
    this.draw();
  }

  /** Suelta la que se lleva donde esté apuntada. */
  private release(): void {
    this.sound('pick');
    this.held = -1;
    this.draw();
  }

  /** Gira un cuarto de vuelta la que se lleva o la de debajo del cursor. */
  private async turn(back: boolean): Promise<void> {
    const piece = this.held >= 0 ? this.held : this.game.at(this.x, this.y);
    const before = this.game.pieces[piece]?.turns ?? 0;
    if (!this.game.turn(piece, back)) return this.sound('deny');
    this.sound('turn');
    await this.frames((age) => {
      this.pieces[piece]?.setAngle((before + ((back ? -1 : 1) * age) / TIME.turn) * 90);
      return age >= TIME.turn;
    });
    this.draw();
  }

  /** Resuelto: suena y el dibujo destella. */
  private async celebrate(): Promise<void> {
    this.cursor.setVisible(false);
    this.sound('solved');
    // Sube a blanco y vuelve.
    await this.frames((age) => {
      this.flash.setAlpha(1 - Math.abs(age / TIME.flash - 1));
      return age >= TIME.flash * 2;
    });
  }

  /** Coloca todo según dónde está cada pieza, el cursor y la vista. */
  private draw(): void {
    const { scroll } = this;
    const spot = (image: Phaser.GameObjects.Image, x: number, y: number, lift = 0): void => void image.setPosition(LEFT + center(x) - lift, center(y) - scroll - lift);
    this.back.setY(-scroll);
    this.game.pieces.forEach(({ x, y, turns }, i) => {
      const image = this.pieces[i];
      if (!image) return;
      // La cogida va con el cursor, algo levantada y por encima.
      const held = i === this.held;
      spot(image, held ? this.x : x, held ? this.y : y, held ? LIFT : 0);
      image.setAngle(turns * 90).setDepth(held ? HELD : PIECES);
    });
    const from = this.game.pieces[this.held];
    this.origin.setVisible(!!from);
    if (from) spot(this.origin, from.x, from.y);
    this.cursor.setFrame(from && from.x === this.x && from.y === this.y ? FRAMES.both : FRAMES.here);
    spot(this.cursor, this.x, this.y);
  }

  /** Fotogramas hasta que se cumpla. */
  private frames(until: (age: number) => boolean): Promise<void> {
    return everyFrame(this.host.scene, (age) => until(age + 1)).done;
  }

  /** El siguiente botón que se pulse. */
  private async nextButton(): Promise<PadButton> {
    this.queue.length = 0;
    let button: PadButton | undefined;
    await this.frames(() => (button = this.queue.shift()) !== undefined);
    return button as PadButton;
  }

  /** Desde negro, o hacia él. */
  private fade(open: boolean): Promise<void> {
    return this.frames((age) => {
      this.curtain.setAlpha(open ? 1 - age / TIME.curtain : age / TIME.curtain);
      return age >= TIME.curtain;
    });
  }

  /** Uno de sus sonidos. */
  private sound(id: keyof TilePuzzleRules['sounds']): void {
    this.host.audio()?.playSound(this.sounds[id]);
  }
}

/** Enseña un puzle de piezas hasta que se resuelve o se deja. Devuelve si se ha resuelto. */
export const playTilePuzzle = async (host: GameCornerHost, game: TilePuzzleGame, view: { readonly index: number; readonly sounds: TilePuzzleRules['sounds'] }): Promise<boolean> => {
  const { scene } = host;
  const key = `tile_puzzle:pieces_${view.index}`;
  // El tablero y los marcos valen para todos; las piezas, cada uno las suyas.
  await host.loadOnce(() => {
    const path = (name: string): string => `${host.assetsBase}tile_puzzle/${name}.png`;
    if (!scene.textures.exists('tile_puzzle:board')) {
      scene.load.image('tile_puzzle:board', path('board'));
      scene.load.spritesheet('tile_puzzle:frames', path('frames'), { frameWidth: CELL, frameHeight: CELL });
    }
    if (!scene.textures.exists(key)) scene.load.spritesheet(key, path(`pieces_${view.index}`), { frameWidth: CELL, frameHeight: CELL });
  });
  // Aquí no hay sitio del que pedir ayuda.
  const leaveHelp = enterHelp(scene, { place: () => null });
  const screen = new TilePuzzle(host, game, view.sounds, view.index);
  try {
    return await screen.play();
  } finally {
    leaveHelp();
    screen.destroy();
  }
};

