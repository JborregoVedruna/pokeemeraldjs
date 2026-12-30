import type Phaser from 'phaser';
import { SCRATCH_CELLS, text as tr, type ScratchCard, type ScratchCardsRules } from '@pokejs/core';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { enterHelp } from '../help/enterHelp';
import { TEXT_COLORS } from '../gba/GbaText';
import type { PadButton } from '../input/VirtualPad';
import { Layer } from '../menus/frameScreen';
import { everyFrame } from '../menus/screenFx';
import type { GameCornerHost } from './GameCorner';

/** Las capas, de atrás adelante: el fondo, las tarjetas, los dibujos, la capa que se rasca, el cursor y el telón. */
const BACK = DEPTH.ui - 20;
const [CARD, ICONS, COVER, CURSOR, CURTAIN] = [BACK + 1, BACK + 2, BACK + 3, BACK + 4, BACK + 6] as const;
/** La rejilla: dónde empieza, lo que mide cada casilla y lo que se separan; tres por fila. */
const GRID = { x: 14, y: 20, width: 36, height: 34, gap: 5, columns: 3 } as const;
/** La tabla de premios: dónde empieza, su ancho y el alto de cada renglón. */
const TABLE = { x: 142, y: 8, width: 90, row: 36 } as const;
/** El color de cada tarjeta (los de sus cuatro dibujos), el del fondo y los de la rejilla. */
const COLORS = [0x086af8, 0xd83890, 0xe88018, 0x28a838] as const;
const [SKY, WHITE, FILM, INK] = [0xb0b0ff, 0xf8f8f8, 0xb8b8c8, 0x202020] as const;
/** Las tarjetas entre las que se elige: dónde está la primera y lo que se separan. */
const CHOICES = { x: 33, y: 80, step: 58, lift: 6 } as const;
/** Las tiras en las que se va la capa de una casilla y los fotogramas que tarda cada una. */
const [STRIPS, STRIP_TIME] = [6, 3] as const;
/** Fotogramas: el telón, la espera con el resultado a la vista y cada parpadeo de las que van iguales. */
const TIME = { curtain: 16, result: 50, blink: 16 } as const;

/** Lo que necesita la pantalla: las tarjetas ya hechas, los sonidos y cómo se llama cada objeto. */
export interface ScratchCardsView {
  readonly sounds: ScratchCardsRules['sounds'];
  readonly nameOf: (item: string) => string;
}

/** El centro de una casilla de la rejilla. */
const cellAt = (cell: number): readonly [number, number] => [
  GRID.x + (cell % GRID.columns) * (GRID.width + GRID.gap) + GRID.width / 2, GRID.y + Math.floor(cell / GRID.columns) * (GRID.height + GRID.gap) + GRID.height / 2,
];

/** La pantalla de las tarjetas de rascar: se elige una de las que quedan, se rascan tres casillas y se ve si ha tocado algo. */
class ScratchCards {
  /** Lo que está siempre (el fondo y el telón) y lo de la tarjeta de ahora. */
  private readonly base: Layer;
  private layer: Layer;
  private readonly curtain: Phaser.GameObjects.Rectangle;
  private readonly queue: PadButton[] = [];
  /** Los colores que ya se han cogido. */
  private readonly taken = new Set<number>();

  /** Monta la pantalla, tapada en negro, y se queda con los botones. */
  constructor(private readonly host: GameCornerHost, private readonly cards: readonly ScratchCard[], private readonly view: ScratchCardsView) {
    this.base = new Layer(host.scene, 'scratch_cards', CURTAIN);
    this.layer = new Layer(host.scene, 'scratch_cards', COVER);
    this.box(this.base, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, SKY, BACK);
    this.curtain = this.box(this.base, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 0, CURTAIN);
    host.setCapture((button) => {
      this.queue.push(button);
      return true;
    });
  }

  /** Quita la pantalla y devuelve los botones. */
  destroy(): void {
    this.host.setCapture(null);
    this.layer.destroy();
    this.base.destroy();
  }

  /** Se juegan todas, una detrás de otra. */
  async play(): Promise<void> {
    await this.fade(true, () => this.showChoices(0));
    for (const [i, card] of this.cards.entries()) {
      if (i > 0) this.showChoices(i);
      const color = await this.choose();
      await this.playCard(card, color, i);
    }
    await this.fade(false);
  }

  /** Un rectángulo liso. */
  private box(layer: Layer, x: number, y: number, width: number, height: number, color: number, depth: number): Phaser.GameObjects.Rectangle {
    return layer.keep(this.host.scene.add.rectangle(x, y, width, height, color).setOrigin(0).setScrollFactor(0).setDepth(depth));
  }

  /** Una capa limpia para lo siguiente. */
  private clear(): void {
    this.layer.destroy();
    this.layer = new Layer(this.host.scene, 'scratch_cards', COVER);
  }

  private choices: Phaser.GameObjects.Image[] = [];

  /** Las cuatro tarjetas, sin las que ya se han cogido, y cuál toca elegir. */
  private showChoices(card: number): void {
    this.clear();
    this.choices = COLORS.map((_, i) => this.layer.image('choices', CHOICES.x + i * CHOICES.step, CHOICES.y, CARD).setFrame(i).setVisible(!this.taken.has(i)));
    this.layer.text(tr('scratchCards.select', { STR_VAR_1: card + 1 }), 12, 12, { colors: TEXT_COLORS.dark });
  }

  /** Se elige una de las tarjetas que quedan: la señalada sube un poco. Devuelve su color. */
  private async choose(): Promise<number> {
    const left = COLORS.map((_, i) => i).filter((i) => !this.taken.has(i));
    let at = 0;
    for (;;) {
      this.choices.forEach((image, i) => image.setY(CHOICES.y - (i === left[at] ? CHOICES.lift : 0)));
      const button = await this.nextButton();
      if (button === 'left' || button === 'right') at = (at + (button === 'left' ? left.length - 1 : 1)) % left.length;
      if (button !== 'a') continue;
      const color = left[at] ?? 0;
      this.taken.add(color);
      return color;
    }
  }

  /** Una tarjeta entera: se enseña, se rascan tres casillas y se dice lo que ha tocado. */
  private async playCard(card: ScratchCard, color: number, index: number): Promise<void> {
    this.sound('card');
    const covers = this.showCard(card, color);
    this.sound('start');
    const cursor = this.layer.keep(this.host.scene.add.rectangle(0, 0, GRID.width + 2, GRID.height + 2).setScrollFactor(0).setDepth(CURSOR).setStrokeStyle(2, INK));
    // El cursor empieza en el centro.
    let cell = Math.floor(SCRATCH_CELLS / 2);
    while (!card.over) {
      cursor.setPosition(...cellAt(cell));
      const button = await this.nextButton();
      const [x, y] = [cell % GRID.columns, Math.floor(cell / GRID.columns)];
      if (button === 'left' && x > 0) cell--;
      else if (button === 'right' && x < GRID.columns - 1) cell++;
      else if (button === 'up' && y > 0) cell -= GRID.columns;
      else if (button === 'down' && cell + GRID.columns < SCRATCH_CELLS) cell += GRID.columns;
      else if (button === 'b') {
        if (await this.leaves()) return;
      } else if (button === 'a' && card.scratch(cell)) await this.uncover(covers[cell] ?? []);
    }
    cursor.setVisible(false);
    await this.tellResult(card, index);
  }

  /** ¿Se deja esta tarjeta sin acabar? */
  private async leaves(): Promise<boolean> {
    const leave = await this.host.ask(tr('scratchCards.stop'), true);
    await this.host.closeMessage();
    return leave;
  }

  /** Dibuja la tarjeta: la rejilla con sus dibujos tapados y la tabla de premios. Devuelve las tiras que tapan cada casilla. */
  private showCard(card: ScratchCard, color: number): Phaser.GameObjects.Rectangle[][] {
    this.clear();
    const { layer } = this;
    const tint = COLORS[color] ?? COLORS[0];
    // El cartón: un marco negro y el color de la tarjeta.
    this.box(layer, 4, 4, SCREEN_WIDTH - 8, SCREEN_HEIGHT - 8, INK, CARD);
    this.box(layer, 6, 6, SCREEN_WIDTH - 12, SCREEN_HEIGHT - 12, tint, CARD);
    // Los premios: el dibujo, el objeto y cuántos.
    card.prizes.forEach(({ item, count }, i) => {
      const y = TABLE.y + 2 + i * TABLE.row;
      this.box(layer, TABLE.x, y, TABLE.width, TABLE.row - 2, WHITE, CARD);
      layer.image('icons', TABLE.x + 17, y + 17, ICONS).setFrame(i);
      layer.text(`${this.view.nameOf(item).replace(' ', '\n')} ×${count}`, TABLE.x + 35, y + 4, { font: 'small', colors: TEXT_COLORS.dark });
    });
    return card.cells.map((symbol, cell) => {
      const [x, y] = cellAt(cell);
      const [left, top] = [x - GRID.width / 2, y - GRID.height / 2];
      this.box(layer, left, top, GRID.width, GRID.height, WHITE, CARD);
      layer.image('icons', x, y, ICONS).setFrame(symbol);
      // La capa que se rasca, en tiras.
      const width = GRID.width / STRIPS;
      return Array.from({ length: STRIPS }, (_, i) => this.box(layer, left + i * width, top, width, GRID.height, FILM, COVER));
    });
  }

  /** Rasca una casilla: la capa se va de lado a lado. */
  private async uncover(strips: readonly Phaser.GameObjects.Rectangle[]): Promise<void> {
    this.sound('scratch');
    await this.frames((age) => {
      strips.forEach((strip, i) => strip.setVisible(i * STRIP_TIME >= age));
      return age >= STRIPS * STRIP_TIME;
    });
    this.sound('found');
  }

  /** Lo que ha tocado: las tres casillas parpadean o se dice que no ha habido suerte. */
  private async tellResult(card: ScratchCard, index: number): Promise<void> {
    const { prize } = card;
    this.sound(prize ? 'win' : 'lose');
    if (prize) {
      const marks = card.revealed.map((cell) => this.layer.keep(this.host.scene.add.rectangle(...cellAt(cell), GRID.width, GRID.height).setScrollFactor(0).setDepth(CURSOR).setStrokeStyle(2, COLORS[2])));
      await this.frames((age) => {
        for (const mark of marks) mark.setVisible(Math.floor(age / (TIME.blink / 2)) % 2 === 0);
        return age >= TIME.result;
      });
      await this.host.ask(tr('scratchCards.won', { STR_VAR_1: index + 1, STR_VAR_2: this.view.nameOf(prize.item), STR_VAR_3: prize.count }), false);
    } else await this.host.ask(tr('scratchCards.lost'), false);
    await this.host.closeMessage();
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

  /** Desde negro (con `before` ya dibujado), o hacia él. */
  private fade(open: boolean, before?: () => void): Promise<void> {
    before?.();
    return this.frames((age) => {
      this.curtain.setAlpha(open ? 1 - age / TIME.curtain : age / TIME.curtain);
      return age >= TIME.curtain;
    });
  }

  /** Uno de sus sonidos. */
  private sound(id: keyof ScratchCardsRules['sounds']): void {
    this.host.audio()?.playSound(this.view.sounds[id]);
  }
}

/** Enseña las tarjetas de rascar y las juega una detrás de otra; lo que ha tocado queda en cada tarjeta. */
export const playScratchCards = async (host: GameCornerHost, cards: readonly ScratchCard[], view: ScratchCardsView): Promise<void> => {
  const { scene } = host;
  await host.loadOnce(() => {
    if (scene.textures.exists('scratch_cards:icons')) return;
    scene.load.spritesheet('scratch_cards:icons', `${host.assetsBase}scratch_cards/icons.png`, { frameWidth: 32, frameHeight: 32 });
    scene.load.spritesheet('scratch_cards:choices', `${host.assetsBase}scratch_cards/choices.png`, { frameWidth: 52, frameHeight: 52 });
  });
  // Aquí no hay sitio del que pedir ayuda.
  const leaveHelp = enterHelp(scene, { place: () => null });
  const screen = new ScratchCards(host, cards, view);
  try {
    await screen.play();
  } finally {
    leaveHelp();
    screen.destroy();
  }
};
