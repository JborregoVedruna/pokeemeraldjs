import type { RandomSource } from '../services/RandomSource';

/** Lo que lleva un tablero: cuántas bombas, doses y treses, y cuántas cartas que multiplican pueden salir sin riesgo (en una línea y en total). */
export interface FlipCardsBoard {
  readonly bombs: number;
  readonly twos: number;
  readonly threes: number;
  /** Con tantas gratis en una misma fila o columna, o en todo el tablero, se reparte otra vez. */
  readonly maxFreePerLine: number;
  readonly maxFree: number;
}

/** Las reglas del juego de levantar cartas (voltorb_flip_game.c): los tableros de cada nivel, desde el 1. */
export interface FlipCardsRules {
  readonly levels: readonly (readonly FlipCardsBoard[])[];
}

/** Una carta: lo que vale (0, una bomba), si está levantada y qué marcas se le han puesto. */
export interface FlipCard {
  readonly value: number;
  readonly flipped: boolean;
  /** Las marcas que lleva: `marks[n]`, que se sospecha un `n` (0, una bomba). */
  readonly marks: readonly boolean[];
}

/** Lo que se sabe de una fila o de una columna: lo que suman sus números y cuántas bombas hay. */
export interface FlipCardsLine {
  readonly points: number;
  readonly bombs: number;
}

/** Cómo acaba una mano: se deja, se encuentra todo o sale una bomba. */
export type FlipCardsOutcome = 'quit' | 'won' | 'lost';
interface Round { readonly outcome: FlipCardsOutcome | null; readonly flipped: number; readonly level: number }

/** Las cartas por lado. */
export const FLIP_CARDS_SIDE = 5;
const CARDS = FLIP_CARDS_SIDE * FLIP_CARDS_SIDE;
/** Cuántas veces se vuelve a repartir y a buscar sitio para una carta antes de conformarse. */
const [DEALS, PLACINGS] = [1000, 100] as const;
/** Lo que pide el salto al nivel más alto: estar al menos en este nivel y cinco manos seguidas con ocho cartas y sin bombas. */
const STREAK = { from: 5, rounds: 5, flipped: 8 } as const;
/** Con esta parte de bombas entre las que quedan en la línea, la carta da miedo. */
const RISKY = 75;

/** Una partida de levantar cartas: cada carta multiplica lo ganado, y una bomba lo pierde todo. Las fichas de cada mano se cobran con `collect`. */
export class FlipCardsGame {
  /** El nivel de la mano, desde el 1. */
  level = 1;
  /** Lo ganado en la mano que aún no se ha cobrado. */
  payout = 0;
  cards: FlipCard[] = [];
  rows: FlipCardsLine[] = [];
  columns: FlipCardsLine[] = [];
  /** Las cartas levantadas en esta mano, sin contar una bomba. */
  private flipped = 0;
  /** Lo que se gana encontrándolo todo. */
  private best = 0;
  /** Las cinco últimas manos, la más reciente la primera. */
  private history: Round[] = [];

  constructor(readonly rules: FlipCardsRules, public coins: number, readonly maxCoins: number, private readonly random: RandomSource) {}

  /** ¿No caben más fichas? Entonces no se puede jugar. */
  get full(): boolean {
    return this.coins >= this.maxCoins;
  }

  /** ¿Se han encontrado ya todas las que multiplican? */
  get cleared(): boolean {
    return this.payout === this.best;
  }

  /** Reparte una mano nueva y dice cuántos niveles se sube o se baja (VoltorbFlipGameState_NewBoard). */
  deal(): number {
    const before = this.level;
    this.level = this.nextLevel();
    this.flipped = 0;
    this.payout = 0;
    // Uno cualquiera de los tableros del nivel.
    const boards = this.rules.levels[this.level - 1] ?? [];
    const board = boards[this.random.nextInt(boards.length)];
    if (!board) throw new Error(`El nivel ${this.level} no tiene tableros`);
    let values: number[] = [];
    for (let i = 0; i < DEALS; i++) {
      values = this.place(board);
      this.count(values);
      // Si regala demasiadas, se reparte otra vez.
      if (!this.tooEasy(board, values)) break;
    }
    this.cards = values.map((value) => ({ value, flipped: false, marks: [false, false, false, false] }));
    // Lo máximo es multiplicar todo lo que no son bombas.
    this.best = Math.min(this.maxCoins, values.reduce((total, value) => (value ? total * value : total), 1));
    return this.level - before;
  }

  /**
   * Levanta una carta y dice lo que vale (0, una bomba, que acaba con lo ganado); `null` si ya lo estaba. La primera da tantas fichas como su número y las
   * demás multiplican lo que se lleva.
   */
  flip(index: number): number | null {
    const card = this.cards[index];
    if (!card || card.flipped) return null;
    // Al levantarla se le quitan las marcas.
    this.cards[index] = { ...card, flipped: true, marks: [false, false, false, false] };
    if (card.value === 0) {
      this.payout = 0;
      return 0;
    }
    this.flipped++;
    this.payout = Math.min(this.maxCoins, Math.max(1, this.payout) * card.value);
    return card.value;
  }

  /** ¿Da miedo levantarla? Hay bombas en su fila y en su columna, y en alguna de las dos son casi todo lo que queda. */
  risky(index: number): boolean {
    const [row, column] = [Math.floor(index / FLIP_CARDS_SIDE), index % FLIP_CARDS_SIDE];
    const [bombsInRow, bombsInColumn] = [this.rows[row]?.bombs ?? 0, this.columns[column]?.bombs ?? 0];
    if (bombsInRow === 0 || bombsInColumn === 0) return false;
    /** Las que quedan sin levantar de una línea. */
    const left = (inLine: (i: number) => boolean): number => this.cards.filter((card, i) => inLine(i) && !card.flipped).length;
    return Math.floor((100 * bombsInColumn) / left((i) => i % FLIP_CARDS_SIDE === column)) >= RISKY
      || Math.floor((100 * bombsInRow) / left((i) => Math.floor(i / FLIP_CARDS_SIDE) === row)) >= RISKY;
  }

  /** Pone o quita una marca de una carta; no se puede en las levantadas. */
  mark(index: number, value: number): boolean {
    const card = this.cards[index];
    if (!card || card.flipped) return false;
    this.cards[index] = { ...card, marks: card.marks.map((on, i) => (i === value ? !on : on)) };
    return true;
  }

  /** Cobra lo ganado, todo o de poco en poco. Lo que no cabe se pierde. */
  collect(amount = this.payout): void {
    const paid = Math.min(amount, this.payout);
    this.payout -= paid;
    this.coins = Math.min(this.maxCoins, this.coins + paid);
  }

  /** Acaba la mano y la apunta: de cómo ha ido sale el nivel de la siguiente. */
  finish(outcome: FlipCardsOutcome): void {
    this.history = [{ outcome, flipped: this.flipped, level: this.level }, ...this.history].slice(0, STREAK.rounds);
  }

  /** El nivel de la mano que toca (VoltorbFlipGameState_CalcNextLevel). */
  private nextLevel(): number {
    const [last] = this.history;
    // La primera mano es siempre del nivel 1.
    if (!last) return 1;
    const top = this.rules.levels.length;
    const won = last.outcome === 'won';
    if (won && last.level >= top) return top;
    // Cinco manos seguidas buenas llevan de golpe al último.
    if (last.level >= STREAK.from && this.history.length === STREAK.rounds && this.history.every((r) => r.flipped >= STREAK.flipped && r.outcome !== 'lost')) return top;
    // Se queda en un nivel quien ha levantado al menos tantas cartas como dice su número, y sube a él quien gana en el de antes.
    for (let level = top - 1; level > 1; level--) if ((last.level >= level && last.flipped >= level) || (last.level >= level - 1 && won)) return level;
    return 1;
  }

  /** Reparte: todo unos y, en sitios al azar, las bombas, los doses y los treses (VoltorbFlipGameState_GenerateBoard). */
  private place({ bombs, twos, threes }: FlipCardsBoard): number[] {
    const values = Array<number>(CARDS).fill(1);
    for (const [value, amount] of [[0, bombs], [2, twos], [3, threes]] as const) {
      let misses = 0;
      for (let placed = 0; placed < amount && misses < PLACINGS;) {
        const at = this.random.nextInt(CARDS);
        // Solo encima de un uno; si no, se busca otro sitio.
        if (values[at] === 1) {
          values[at] = value;
          placed++;
        } else misses++;
      }
    }
    return values;
  }

  /** Cuenta lo que suma cada fila y cada columna, y sus bombas. */
  private count(values: readonly number[]): void {
    /** La cuenta de una línea, por los números de sus cartas. */
    const line = (at: (i: number) => number): FlipCardsLine => {
      const own = Array.from({ length: FLIP_CARDS_SIDE }, (_, i) => values[at(i)] ?? 0);
      return { points: own.reduce((a, b) => a + b, 0), bombs: own.filter((v) => v === 0).length };
    };
    const lines = Array.from({ length: FLIP_CARDS_SIDE }, (_, n) => n);
    this.rows = lines.map((n) => line((i) => n * FLIP_CARDS_SIDE + i));
    this.columns = lines.map((n) => line((i) => i * FLIP_CARDS_SIDE + n));
  }

  /** ¿Hay demasiadas cartas que multiplican en líneas sin bombas? (VoltorbFlipGameState_RetryBoardGen) */
  private tooEasy({ maxFree, maxFreePerLine }: FlipCardsBoard, values: readonly number[]): boolean {
    const [rows, columns] = [Array<number>(FLIP_CARDS_SIDE).fill(0), Array<number>(FLIP_CARDS_SIDE).fill(0)];
    let free = 0;
    values.forEach((value, i) => {
      const [row, column] = [Math.floor(i / FLIP_CARDS_SIDE), i % FLIP_CARDS_SIDE];
      // Es gratis la que multiplica y no tiene bombas en su fila o en su columna.
      if (value < 2 || (this.rows[row]?.bombs && this.columns[column]?.bombs)) return;
      free++;
      rows[row]!++;
      columns[column]!++;
    });
    return free >= maxFree || [...rows, ...columns].some((n) => n >= maxFreePerLine);
  }
}
