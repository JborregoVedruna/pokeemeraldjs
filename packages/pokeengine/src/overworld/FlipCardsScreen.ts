import type Phaser from 'phaser';
import { FLIP_CARDS_SIDE, text as tr, textPages, type FlipCardsGame, type FlipCardsLine, type FlipCardsOutcome, type GameCornerView } from '@pokejs/core';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { GbaText, TEXT_COLORS, type GbaTextStyle } from '../gba/GbaText';
import { GbaWindow } from '../gba/GbaWindow';
import { enterHelp } from '../help/enterHelp';
import type { PadButton } from '../input/VirtualPad';
import { Layer } from '../menus/frameScreen';
import { everyFrame } from '../menus/screenFx';
import { DialogMenu } from './DialogMenu';
import type { GameCornerHost } from './GameCorner';

/** Las capas, de atrás adelante: el tapete, las cartas, sus marcas, los cursores, lo que estalla, lo que oscurece, los avisos y el telón. */
const BACK = DEPTH.ui - 20;
const [CARDS, MARKS, PANEL, CURSOR, EFFECT, DIM, MESSAGE, CURTAIN] = [BACK + 1, BACK + 2, BACK + 3, BACK + 5, BACK + 6, BACK + 7, BACK + 8, BACK + 14] as const;

/** El tablero: la esquina de la primera carta, lo que mide y cuánto hay de una a otra. Las cuentas van en la sexta fila y la sexta columna. */
const BOARD = { at: 3, card: 24, pitch: 26 } as const;
/** Dónde van las marcas dentro de una carta: la bomba, el 1, el 2 y el 3, cada una en una esquina. */
const CORNERS = [[0, 0], [16, 0], [0, 16], [16, 16]] as const;
/** Dentro de una cuenta: las dos cifras de los puntos y la de las bombas. */
const COUNT = { points: [8, 0], bombs: [16, 8] } as const;
/** El panel de la derecha: su centro, el título, los dos marcadores, los dos botones y las marcas. */
const SIDE = { x: 199, title: 2, level: 11, boxes: [25, 47], box: [76, 20], buttons: [84, 112], memo: 71, hint: 150 } as const;
/** Los botones del panel, detrás de las 25 cartas. */
const [MEMO, QUIT] = [25, 26] as const;
const BACK_BUTTON = 4;
/** Los fotogramas de cada dibujo y lo que dura cada uno: el brillo y la explosión con su mecha. */
const SHINE = [[0, 6], [1, 6], [2, 6], [3, 6]] as const;
const BLAST = [[4, 8], [5, 8], [6, 8], [7, 4], [8, 4], [9, 6], [10, 6], [11, 6], [12, 4]] as const;
/** Fotogramas: cada paso de una carta que gira, y el telón. */
const TIME = { turn: 2, curtain: 16 } as const;
const NOTICE = { left: 1, top: 15, width: 28, height: 4 } as const;
const COLORS = { box: 0xffffff, edge: 0x414141 } as const;

const IMAGES = ['table', 'memo', 'frame'];
const SHEETS = { cards: [24, 24], marks: [8, 8], points: [8, 8], bombs: [8, 16], effects: [72, 72], cursors: [28, 28], buttons: [58, 24], toggles: [24, 24] } as const;
const ANY: readonly PadButton[] = ['a', 'b', 'start', 'select'];
const ARROWS: readonly PadButton[] = ['up', 'down', 'left', 'right'];

/** Adónde va el cursor desde una carta o un botón. `panel`: si se puede ir a los botones de la derecha; si no, se da la vuelta. */
export const moveOnBoard = (at: number, button: PadButton, panel: boolean, lastRow: number): number => {
  const last = FLIP_CARDS_SIDE - 1;
  // En los botones: arriba y abajo se pasa de uno a otro, y a los lados se vuelve a la fila de la que se venía.
  if (at >= MEMO) return button === 'left' ? lastRow * FLIP_CARDS_SIDE + last : button === 'right' ? lastRow * FLIP_CARDS_SIDE : at === MEMO ? QUIT : MEMO;
  const [row, column] = [Math.floor(at / FLIP_CARDS_SIDE), at % FLIP_CARDS_SIDE];
  // Arriba y abajo se da la vuelta en la misma columna.
  if (button === 'up') return ((row + last) % FLIP_CARDS_SIDE) * FLIP_CARDS_SIDE + column;
  if (button === 'down') return ((row + 1) % FLIP_CARDS_SIDE) * FLIP_CARDS_SIDE + column;
  const next = column + (button === 'left' ? -1 : 1);
  if (next >= 0 && next <= last) return row * FLIP_CARDS_SIDE + next;
  // Por los lados se sale al panel: al botón que queda más cerca.
  return panel ? (row < 3 ? MEMO : QUIT) : row * FLIP_CARDS_SIDE + (next < 0 ? last : 0);
};

/** Adónde va el cursor entre las cuatro marcas y el botón de volver (VoltorbFlipInputHandler_HandleDpad). `before`: de dónde se llegó al de volver. */
export const moveOnMarks = (at: number, button: PadButton, before: number): number => {
  if (button === 'up' && at === BACK_BUTTON && before >= 2) return before;
  const step = button === 'down' ? 2 : button === 'up' ? -2 : button === 'right' ? 1 : -1;
  return Math.max(0, Math.min(BACK_BUTTON, at + step));
};

/** El juego de levantar cartas (voltorb_flip.c): el tablero y el panel, en una sola pantalla. */
class FlipCards {
  private readonly layer: Layer;
  private readonly cards: Phaser.GameObjects.Image[];
  private readonly marks: Phaser.GameObjects.Image[][];
  private readonly counts: { readonly points: Phaser.GameObjects.Image[]; readonly bombs: Phaser.GameObjects.Image }[];
  private readonly level: GbaText;
  private readonly amounts: { readonly total: GbaText; readonly current: GbaText };
  private readonly cursor: Phaser.GameObjects.Image;
  private readonly frame: Phaser.GameObjects.Image;
  private readonly effect: Phaser.GameObjects.Image;
  private readonly buttons: Phaser.GameObjects.Image[];
  private readonly buttonTexts: GbaText[];
  /** Lo que se ve con las marcas abiertas: el cuaderno, sus cinco botones y cómo se cierra. */
  private readonly memo: { readonly pad: Phaser.GameObjects.Image; readonly toggles: Phaser.GameObjects.Image[]; readonly cursor: Phaser.GameObjects.Image; readonly hint: GbaText };
  private readonly dim: Phaser.GameObjects.Rectangle;
  private readonly curtain: Phaser.GameObjects.Rectangle;
  private readonly queue: PadButton[] = [];
  /** Dónde está el cursor (una carta, o MEMO o QUIT) y la fila de la que salió hacia el panel. */
  private at = 0;
  private row = 0;
  /** Lo que marca ahora lo ganado en la mano: sube de una en una. */
  private shown = 0;
  /** ¿Se ha dicho ya que en el nivel siguiente se gana más? */
  private toldMore = false;

  /** Monta la pantalla entera, tapada en negro, y se queda con los botones. */
  constructor(private readonly host: GameCornerHost, private readonly game: FlipCardsGame, private readonly view: GameCornerView) {
    const { scene } = host;
    this.layer = new Layer(scene, 'flip_cards', PANEL + 1);
    // El tapete y las cartas, boca abajo y sin marcas.
    this.layer.image('table', 0, 0, BACK, 0);
    const spots = Array.from({ length: FLIP_CARDS_SIDE * FLIP_CARDS_SIDE }, (_, i) => this.corner(i));
    this.cards = spots.map(([x, y]) => this.layer.image('cards', x, y, CARDS, 0));
    this.marks = spots.map(([x, y]) => CORNERS.map(([dx, dy], value) => this.layer.image('marks', x + dx, y + dy, MARKS, 0).setFrame(value).setVisible(false)));
    // Las cuentas: primero las de las filas, al final de cada una, y luego las de las columnas, debajo.
    const place = (n: number): number => BOARD.at + n * BOARD.pitch;
    const ends = [...Array(FLIP_CARDS_SIDE).keys()].map((n): [number, number] => [place(FLIP_CARDS_SIDE), place(n)]);
    this.counts = [...ends, ...ends.map(([x, y]): [number, number] => [y, x])].map(([x, y]) => ({
      points: [0, 1].map((n) => this.layer.image('points', x + COUNT.points[0] + n * 8, y + COUNT.points[1], CARDS, 0)),
      bombs: this.layer.image('bombs', x + COUNT.bombs[0], y + COUNT.bombs[1], CARDS, 0),
    }));
    // El panel: el título, el nivel y los marcadores de las fichas.
    this.centered(tr('flipCards.title'), SIDE.title, { font: 'small', colors: TEXT_COLORS.white });
    this.level = this.centered('', SIDE.level, { colors: TEXT_COLORS.white });
    const [total, current] = SIDE.boxes.map((y, i) => this.box(y, tr(i === 0 ? 'flipCards.total' : 'flipCards.current'))) as [GbaText, GbaText];
    this.amounts = { total, current };
    // Los botones, con su texto, y el cuaderno de las marcas, que se abre encima de ellos.
    this.buttons = SIDE.buttons.map((y) => this.layer.image('buttons', SIDE.x, y, PANEL));
    this.buttonTexts = SIDE.buttons.map((y, i) => this.centered(tr(i === 0 ? 'flipCards.openMemo' : 'flipCards.quitGame'), y - 7, { font: 'small', colors: TEXT_COLORS.white }));
    const [left, top] = [SIDE.x - 24, SIDE.memo + 3];
    const spot = (n: number): [number, number] => (n === BACK_BUTTON ? [left + 24, top + 48] : [left + (n % 2) * 24, top + Math.floor(n / 2) * 24]);
    this.memo = {
      pad: this.layer.image('memo', SIDE.x - 27, SIDE.memo, PANEL + 1, 0),
      toggles: [0, 1, 2, 3, BACK_BUTTON].map((n) => this.layer.image('toggles', ...spot(n), PANEL + 1.5, 0)),
      cursor: this.layer.image('cursors', 0, 0, CURSOR, 0),
      hint: this.centered(tr('flipCards.closeMemo'), SIDE.hint - 2, { font: 'small', colors: TEXT_COLORS.white }),
    };
    this.cursor = this.layer.image('cursors', 0, 0, CURSOR, 0).setVisible(false);
    this.frame = this.layer.image('frame', SIDE.x, 0, CURSOR).setVisible(false);
    this.effect = this.layer.image('effects', 0, 0, EFFECT).setVisible(false);
    // Lo que oscurece todo mientras se habla, y el telón de entrar y salir.
    const cover = (depth: number, alpha: number): Phaser.GameObjects.Rectangle =>
      this.layer.keep(scene.add.rectangle(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0, alpha).setOrigin(0).setScrollFactor(0).setDepth(depth));
    this.dim = cover(DIM, 0.5).setVisible(false);
    this.curtain = cover(CURTAIN, 1);
    host.setCapture((button) => {
      this.queue.push(button);
      return true;
    });
    this.openMemo(false);
    this.drawCounts(false);
    this.drawAmounts();
    this.drawLevel();
  }

  /** Quita la pantalla y devuelve los botones. */
  destroy(): void {
    this.host.setCapture(null);
    this.layer.destroy();
  }

  /** Mano tras mano, hasta que se deja de jugar o ya no caben más fichas. */
  async play(): Promise<void> {
    const { game } = this;
    await this.fade(true);
    for (;;) {
      // Con el monedero lleno no se reparte.
      if (game.full) {
        await this.say('flipCards.full');
        break;
      }
      const change = game.deal();
      this.drawLevel();
      await this.tellLevel(change);
      if (!(await this.mainMenu())) break;
      // Se enseñan las cuentas y se juega la mano; al acabar se ve lo que había y se recoge.
      this.drawCounts(true);
      const outcome = await this.hand();
      await this.reveal();
      game.finish(outcome);
      this.drawCounts(false);
      this.drawAmounts();
    }
    await this.fade(false);
  }

  /** Si se ha cambiado de nivel, se dice; la primera vez que se sube, también que se gana más. */
  private async tellLevel(change: number): Promise<void> {
    if (change === 0) return;
    this.sound(change > 0 ? 'up' : 'down');
    await this.say(change > 0 ? 'flipCards.up' : 'flipCards.down', { STR_VAR_1: this.game.level });
    if (change < 0 || this.toldMore) return;
    this.toldMore = true;
    await this.say('flipCards.more');
  }

  /** Jugar, leer cómo se juega o dejarlo. Devuelve si se juega. */
  private async mainMenu(): Promise<boolean> {
    for (;;) {
      const choice = await this.choose(tr('flipCards.play', { STR_VAR_1: this.game.level }), ['start', 'info', 'quit']);
      if (choice === 0) return true;
      // Con B, o con la última, se levanta.
      if (choice !== 1) return false;
      await this.help();
    }
  }

  /** Las tres explicaciones, hasta que se vuelve. */
  private async help(): Promise<void> {
    for (;;) {
      const topic = (['howToText', 'hintText', 'memosText'] as const)[await this.choose(tr('flipCards.whichInfo'), ['howTo', 'hint', 'aboutMemos', 'back'])];
      if (!topic) return;
      await this.say(`flipCards.${topic}`);
    }
  }

  /** Una mano: se levantan cartas hasta encontrarlo todo, dar con una bomba o dejarlo. */
  private async hand(): Promise<FlipCardsOutcome> {
    const { game } = this;
    this.moveTo(0);
    for (;;) {
      const button = await this.nextButton(['a', 'b', 'select', ...ARROWS]);
      if (ARROWS.includes(button)) this.step(button, true);
      // SELECT, o su botón, abre las marcas.
      else if (button === 'select' || (button === 'a' && this.at === MEMO)) {
        if (this.at >= MEMO) this.moveTo(0);
        await this.takeNotes();
      }
      // B, o su botón, pregunta si dejarlo; lo ganado se cobra.
      else if (button === 'b' || this.at === QUIT) {
        this.sound('choose');
        if (!(await this.askQuit())) continue;
        if (game.payout > 0) await this.award();
        return 'quit';
      }
      // Una carta que ya está levantada no hace nada.
      else if (game.cards[this.at]?.flipped) this.sound('deny');
      else {
        const value = await this.flip(this.at);
        if (value === 0) return 'lost';
        if (!game.cleared) continue;
        // Encontradas todas las que multiplican.
        void this.fanfare('won');
        await this.say('flipCards.cleared');
        await this.award();
        return 'won';
      }
    }
  }

  /** Levanta una carta, con su emoción si hay muchas bombas cerca. Devuelve lo que valía. */
  private async flip(index: number): Promise<number> {
    const { game } = this;
    // «¿Será lo que esperas?», y la sintonía entera antes de girarla.
    if (game.risky(index)) {
      const close = this.notice(tr('flipCards.risky'));
      await this.fanfare('risky');
      close();
    }
    const before = game.payout;
    const value = game.flip(index) ?? 0;
    this.drawMarks(index);
    await this.turn([index], true);
    if (value === 0) {
      // La bomba: estalla, y se pierde lo ganado.
      this.sound('bomb');
      await this.burst(index, BLAST);
      const close = this.notice(tr('flipCards.lost'));
      this.drawAmounts();
      await this.fanfare('lost');
      close();
      return 0;
    }
    // Un uno, si ya se llevaba algo, no cambia nada y no se dice.
    if (before > 0 && value === 1) {
      await this.burst(index, SHINE);
      return 1;
    }
    const close = this.notice(tr(before === 0 ? 'flipCards.first' : 'flipCards.times', { STR_VAR_1: value, STR_VAR_2: game.payout }));
    await this.burst(index, SHINE);
    await this.countUp();
    await this.nextButton([...ANY, ...ARROWS]);
    close();
    return value;
  }

  /** Lo ganado sube de una en una hasta lo que se lleva; con cualquier botón, de golpe. */
  private async countUp(): Promise<void> {
    this.queue.length = 0;
    await this.frames(() => {
      if (this.queue.shift()) this.shown = this.game.payout;
      else if (this.shown < this.game.payout) this.shown++;
      if (this.shown % 4 === 0) this.sound('count');
      this.amounts.current.setText(String(this.shown));
      return this.shown >= this.game.payout;
    });
  }

  /** Se cobra lo ganado: las fichas pasan de una en una, o de golpe con cualquier botón. */
  private async award(): Promise<void> {
    const { game } = this;
    const close = this.notice(tr('flipCards.received', { STR_VAR_1: game.payout, PLAYER: this.view.playerName ?? '' }));
    this.queue.length = 0;
    await this.frames(() => {
      if (this.queue.shift()) game.collect();
      else game.collect(1);
      if (game.payout % 4 === 0) this.sound('pay');
      this.drawAmounts();
      return game.payout === 0;
    });
    this.sound('paid');
    await this.nextButton(ANY);
    close();
  }

  /** «Si lo dejas ahora…»: lo que se llevaría, o que no se ha encontrado nada. */
  private async askQuit(): Promise<boolean> {
    const { payout } = this.game;
    return this.say(payout > 0 ? 'flipCards.askQuit' : 'flipCards.askEmpty', { STR_VAR_1: payout }, true);
  }

  /** Enseña lo que había en las demás cartas; al pulsar algo se recogen por columnas. */
  private async reveal(): Promise<void> {
    this.cursor.setVisible(false);
    this.frame.setVisible(false);
    // Fuera las marcas, y todas las tapadas a la vez.
    for (const marks of this.marks) for (const mark of marks) mark.setVisible(false);
    await this.turn(this.game.cards.flatMap((card, i) => (card.flipped ? [] : [i])), true);
    await this.nextButton([...ANY, ...ARROWS]);
    for (let column = 0; column < FLIP_CARDS_SIDE; column++) await this.turn(this.game.cards.flatMap((_, i) => (i % FLIP_CARDS_SIDE === column ? [i] : [])), false);
  }

  /** Las marcas: se va de carta en carta y con A se elige cuál se pone o se quita, hasta que se cierran. */
  private async takeNotes(): Promise<void> {
    this.sound('memo');
    this.openMemo(true);
    this.moveTo(this.at);
    for (;;) {
      const button = await this.nextButton(['a', 'b', 'select', ...ARROWS]);
      if (ARROWS.includes(button)) this.step(button, false);
      else if (button !== 'a') break;
      // En una levantada no se apunta nada.
      else if (this.game.cards[this.at]?.flipped) this.sound('deny');
      else if (await this.chooseMark()) break;
      this.drawToggles();
    }
    this.sound('memo');
    this.openMemo(false);
    this.moveTo(this.at);
  }

  /** Con el cursor en el cuaderno: A pone o quita una marca, y con volver o con B se sigue por el tablero. Devuelve si se cierra del todo. */
  private async chooseMark(): Promise<boolean> {
    let [mark, before] = [0, 0];
    const { cursor, toggles } = this.memo;
    // El del tablero se queda apagado mientras tanto.
    this.cursor.setFrame(2);
    /** Pone el cursor en su botón. */
    const show = (): unknown => cursor.setPosition((toggles[mark]?.x ?? 0) - 2, (toggles[mark]?.y ?? 0) - 2).setVisible(true);
    show();
    this.sound('move');
    for (;;) {
      const button = await this.nextButton(['a', 'b', 'select', ...ARROWS]);
      if (ARROWS.includes(button)) {
        const next = moveOnMarks(mark, button, before);
        if (next !== mark) {
          [before, mark] = [mark, next];
          this.sound('move');
          show();
        }
        continue;
      }
      if (button !== 'a' || mark === BACK_BUTTON) {
        // Se vuelve al tablero, o se cierra con SELECT.
        cursor.setVisible(false);
        this.cursor.setFrame(1);
        this.sound('move');
        return button === 'select';
      }
      this.sound('mark');
      this.game.mark(this.at, mark);
      this.drawMarks(this.at);
      this.drawToggles();
    }
  }

  /** Abre o cierra el cuaderno, que tapa los dos botones. */
  private openMemo(open: boolean): void {
    for (const part of [this.memo.pad, this.memo.hint, ...this.memo.toggles]) part.setVisible(open);
    for (const part of [...this.buttons, ...this.buttonTexts]) part.setVisible(!open);
    this.memo.cursor.setVisible(false);
    this.cursor.setFrame(open ? 1 : 0);
    this.drawToggles();
  }

  /** Mueve el cursor con una dirección. */
  private step(button: PadButton, panel: boolean): void {
    this.sound('move');
    this.moveTo(moveOnBoard(this.at, button, panel, this.row));
  }

  /** Pone el cursor en una carta o el marco en un botón. */
  private moveTo(at: number): void {
    this.at = at;
    const onBoard = at < MEMO;
    if (onBoard) this.row = Math.floor(at / FLIP_CARDS_SIDE);
    const [x, y] = this.corner(onBoard ? at : 0);
    this.cursor.setPosition(x - 2, y - 2).setVisible(onBoard);
    this.frame.setY(SIDE.buttons[at - MEMO] ?? 0).setVisible(!onBoard);
    this.drawToggles();
  }

  /** Gira unas cartas a la vez: de canto a canto y a la otra cara. */
  private async turn(indexes: readonly number[], up: boolean): Promise<void> {
    if (indexes.length === 0) return;
    this.sound('flip');
    for (let step = 0; step < 4; step++) {
      for (const i of indexes) {
        // Los dibujos: el reverso (0), a medio girar (1), el canto (2) y, de cada valor, la cara (3 + 2v) y su medio giro (4 + 2v).
        const face = 3 + 2 * (this.game.cards[i]?.value ?? 0);
        this.cards[i]?.setFrame((up ? [1, 2, face + 1, face] : [face + 1, 2, 1, 0])[step] ?? 0);
      }
      await this.frames((age) => age >= TIME.turn);
    }
  }

  /** Un dibujo animado encima de una carta. */
  private async burst(index: number, frames: readonly (readonly [frame: number, time: number])[]): Promise<void> {
    const [x, y] = this.corner(index);
    this.effect.setPosition(x + BOARD.card / 2, y + BOARD.card / 2).setVisible(true);
    for (const [frame, time] of frames) {
      this.effect.setFrame(frame);
      await this.frames((age) => age >= time);
    }
    this.effect.setVisible(false);
  }

  /** La esquina de una carta. */
  private corner(index: number): [number, number] {
    return [BOARD.at + (index % FLIP_CARDS_SIDE) * BOARD.pitch, BOARD.at + Math.floor(index / FLIP_CARDS_SIDE) * BOARD.pitch];
  }

  /** Un marcador del panel: su nombre arriba y las fichas debajo, a la derecha. */
  private box(y: number, label: string): GbaText {
    const [width, height] = SIDE.box;
    const left = SIDE.x - width / 2;
    this.layer.keep(this.host.scene.add.rectangle(left, y, width, height, COLORS.box).setOrigin(0).setStrokeStyle(1, COLORS.edge).setScrollFactor(0).setDepth(PANEL));
    this.layer.text(label, left + 3, y - 2, { font: 'small', colors: TEXT_COLORS.dark });
    return this.layer.text('0', left + width - 3, y + 7, { colors: TEXT_COLORS.dark, align: 'right' }).setOrigin(1, 0);
  }

  /** Un texto centrado en el panel. */
  private centered(value: string, y: number, style: GbaTextStyle): GbaText {
    const text = this.layer.text(value, 0, y, style);
    return text.setX(Math.round(SIDE.x - text.width / 2));
  }

  /** El nivel de la mano. */
  private drawLevel(): void {
    this.level.setText(tr('flipCards.level', { STR_VAR_1: this.game.level }));
    this.level.setX(Math.round(SIDE.x - this.level.width / 2));
  }

  /** Las fichas que se tienen y lo ganado en la mano. */
  private drawAmounts(): void {
    this.shown = this.game.payout;
    this.amounts.total.setText(String(this.game.coins));
    this.amounts.current.setText(String(this.shown));
  }

  /** Las cuentas de cada fila y de cada columna; tapadas, todo ceros. */
  private drawCounts(known: boolean): void {
    const none: FlipCardsLine = { points: 0, bombs: 0 };
    [...this.game.rows, ...this.game.columns].forEach((line, i) => {
      const { points, bombs } = known ? line : none;
      const count = this.counts[i];
      count?.points.forEach((image, n) => image.setFrame(n === 0 ? Math.floor(points / 10) : points % 10));
      count?.bombs.setFrame(bombs);
    });
  }

  /** Las marcas que lleva una carta. */
  private drawMarks(index: number): void {
    this.marks[index]?.forEach((image, value) => image.setVisible(this.game.cards[index]?.marks[value] ?? false));
  }

  /** Los botones de las marcas, encendidos los que lleva la carta del cursor. */
  private drawToggles(): void {
    const marks = this.game.cards[this.at]?.marks ?? [];
    // El de volver es siempre el mismo dibujo, el último de la tira.
    this.memo.toggles.forEach((image, i) => image.setFrame(i === BACK_BUTTON ? 8 : i + (marks[i] ? 4 : 0)));
  }

  /** Un aviso en su ventana, abajo; devuelve cómo quitarlo. */
  private notice(value: string): () => void {
    const { scene } = this.host;
    const parts = [new GbaWindow(scene, NOTICE, { depth: MESSAGE }), new GbaText(scene, NOTICE.left * 8, NOTICE.top * 8 + 1, value, { colors: TEXT_COLORS.dark }).setDepth(MESSAGE + 1).setScrollFactor(0)];
    return () => { for (const part of parts) part.destroy(); };
  }

  /** Lo que se dice en el cuadro de diálogo, página a página, con lo demás a oscuras. Con `yesno`, devuelve la respuesta. */
  private async say(key: string, vars: Readonly<Record<string, string | number>> = {}, yesno = false): Promise<boolean> {
    this.dim.setVisible(true);
    const answer = await this.host.ask(textPages(key, vars).join('\n\n'), yesno);
    await this.host.closeMessage();
    this.dim.setVisible(false);
    return answer;
  }

  /** Una pregunta con sus opciones encima, a la derecha. Devuelve cuál (con B, -1). */
  private async choose(question: string, options: readonly string[]): Promise<number> {
    this.dim.setVisible(true);
    const close = this.notice(question);
    const items = options.map((id) => tr(`flipCards.${id}`));
    const [width, height] = [DialogMenu.widthFor(items), items.length * 2];
    const menu = new DialogMenu(this.host.scene, items, { left: 29 - width, top: 13 - height, width, height }, MESSAGE + 2, true, 0, () => this.sound('move'));
    // La respuesta llega sola cuando se elige; hasta entonces, los botones son del menú.
    let answer: number | null = null;
    void menu.done.then((index) => { answer = index; });
    this.queue.length = 0;
    await this.frames(() => {
      const button = this.queue.shift();
      if (button && answer === null) menu.handle(button);
      return answer !== null;
    });
    close();
    this.dim.setVisible(false);
    return answer ?? -1;
  }

  /** Fotogramas hasta que se cumpla. */
  private frames(until: (age: number) => boolean): Promise<void> {
    return everyFrame(this.host.scene, (age) => until(age + 1)).done;
  }

  /** Espera a uno de esos botones. */
  private async nextButton(accept: readonly PadButton[]): Promise<PadButton> {
    // Lo pulsado antes no cuenta.
    this.queue.length = 0;
    let found: PadButton | undefined;
    await this.frames(() => {
      const button = this.queue.shift();
      if (button && accept.includes(button)) found = button;
      return found !== undefined;
    });
    return found as PadButton;
  }

  /** Desde negro, o hacia él. */
  private fade(open: boolean): Promise<void> {
    return this.frames((age) => {
      this.curtain.setAlpha(open ? 1 - age / TIME.curtain : age / TIME.curtain);
      return age >= TIME.curtain;
    });
  }

  /** Un sonido de la partida. */
  private sound(id: FlipCardsSound): void {
    const sound = this.view.sounds[id];
    if (sound) this.host.audio()?.playSound(sound);
  }

  /** Una sintonía, hasta que acaba. */
  private async fanfare(id: FlipCardsSound): Promise<void> {
    const sound = this.view.sounds[id];
    if (sound) await this.host.audio()?.playFanfare(sound)?.catch(() => undefined);
  }
}

/**
 * Los sonidos: girar una carta, la bomba, lo ganado que sube, cada ficha que se cobra y la última, subir y bajar de nivel, y las sintonías de la carta
 * peligrosa, de perder y de encontrarlo todo; abrir las marcas, poner una, lo que no se puede, mover el cursor y elegir.
 */
export type FlipCardsSound = 'flip' | 'bomb' | 'count' | 'pay' | 'paid' | 'up' | 'down' | 'risky' | 'lost' | 'won' | 'memo' | 'mark' | 'deny' | 'move' | 'choose';

/** Juega a levantar cartas hasta que el jugador se levanta. */
export const playFlipCards = async (host: GameCornerHost, game: FlipCardsGame, view: GameCornerView): Promise<void> => {
  const { scene } = host;
  // Los dibujos se cargan la primera vez que alguien se sienta.
  await host.loadOnce(() => {
    const path = (name: string): string => `${host.assetsBase}flip_cards/${name}.png`;
    for (const name of IMAGES) if (!scene.textures.exists(`flip_cards:${name}`)) scene.load.image(`flip_cards:${name}`, path(name));
    for (const [name, [frameWidth, frameHeight]] of Object.entries(SHEETS)) if (!scene.textures.exists(`flip_cards:${name}`)) scene.load.spritesheet(`flip_cards:${name}`, path(name), { frameWidth, frameHeight });
  });
  // Aquí no hay sitio del que pedir ayuda.
  const leaveHelp = enterHelp(scene, { place: () => null });
  const screen = new FlipCards(host, game, view);
  try {
    await screen.play();
  } finally {
    leaveHelp();
    screen.destroy();
  }
};
