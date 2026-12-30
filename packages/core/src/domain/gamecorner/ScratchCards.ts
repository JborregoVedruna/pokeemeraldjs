import type { RandomSource } from '../services/RandomSource';

/** Las tarjetas de rascar de un juego: cuántas se compran juntas, los premios, cómo se llaman los sonidos y dónde se deja lo ganado. */
export interface ScratchCardsRules {
  readonly cards: number;
  /** El premio gordo, que está en todas las tarjetas, y los demás; y cuántos se dan de cada uno. */
  readonly grand: { readonly item: string; readonly count: number };
  readonly prizes: readonly string[];
  readonly count: number;
  readonly sounds: Readonly<Record<'card' | 'start' | 'scratch' | 'found' | 'win' | 'lose', string>>;
  /** Las variables con el objeto y la cantidad de cada tarjeta (0 si no ha tocado nada). */
  readonly variables: { readonly items: readonly string[]; readonly counts: readonly string[] };
}

/** Un premio: el objeto y cuántos. */
export interface ScratchPrize {
  readonly item: string;
  readonly count: number;
}

/** Las casillas de una tarjeta, los dibujos distintos que hay y las que se pueden rascar. */
export const [SCRATCH_CELLS, SCRATCH_SYMBOLS, SCRATCH_TRIES] = [9, 4, 3] as const;
/** El comodín, que vale por cualquier dibujo, y cuántos hay en cada tarjeta. */
export const SCRATCH_WILDCARD = SCRATCH_SYMBOLS;
const WILDCARDS = 2;
/** Tras cuáles de los que no son comodines se pasa al dibujo siguiente (ScratchOffCards_FillCells). */
const NEXT_SYMBOL_AFTER: readonly number[] = [2, 4, 6];

/** Una tarjeta: qué hay en cada casilla, lo que da cada dibujo y lo que ya se ha rascado. */
export class ScratchCard {
  readonly cells: readonly number[];
  readonly prizes: readonly ScratchPrize[];
  private readonly open: number[] = [];

  constructor(rules: Pick<ScratchCardsRules, 'grand' | 'prizes' | 'count'>, random: RandomSource) {
    // Dos comodines y siete dibujos seguidos: tres de uno y dos de cada uno de los otros dos.
    let symbol = random.nextInt(SCRATCH_SYMBOLS);
    const deck: number[] = Array.from({ length: WILDCARDS }, () => SCRATCH_WILDCARD);
    for (let i = 0; deck.length < SCRATCH_CELLS; i++) {
      deck.push(symbol);
      if (NEXT_SYMBOL_AFTER.includes(i)) symbol = (symbol + 1) % SCRATCH_SYMBOLS;
    }
    // Cada una va a una casilla libre al azar.
    this.cells = Array.from({ length: SCRATCH_CELLS }, () => deck.splice(random.nextInt(deck.length), 1)[0] ?? SCRATCH_WILDCARD);
    // El premio gordo lo da uno de los dibujos; los demás, premios distintos (ScratchOffCards_ChoosePrizes).
    const [grand, pool] = [random.nextInt(SCRATCH_SYMBOLS), [...rules.prizes]];
    this.prizes = Array.from({ length: SCRATCH_SYMBOLS }, (_, i) => (i === grand ? rules.grand : { item: pool.splice(random.nextInt(pool.length), 1)[0] ?? rules.grand.item, count: rules.count }));
  }

  /** Las casillas rascadas, en orden. */
  get revealed(): readonly number[] {
    return this.open;
  }

  /** Rasca una casilla; `false` si ya lo estaba o no quedan intentos. */
  scratch(cell: number): boolean {
    if (this.over || this.open.includes(cell) || this.cells[cell] === undefined) return false;
    this.open.push(cell);
    return true;
  }

  /** ¿Se ha rascado ya todo lo que se podía? */
  get over(): boolean {
    return this.open.length >= SCRATCH_TRIES;
  }

  /** ¿Van iguales las rascadas hasta ahora? El comodín vale por cualquiera. */
  get matching(): boolean {
    const symbols = new Set(this.open.map((cell) => this.cells[cell]).filter((symbol) => symbol !== SCRATCH_WILDCARD));
    return this.open.length > 1 && symbols.size <= 1;
  }

  /** Lo que ha tocado (ScratchOffCards_CheckMatch): el premio del dibujo que se repite, o `null`. */
  get prize(): ScratchPrize | null {
    if (!this.over || !this.matching) return null;
    const symbol = this.open.map((cell) => this.cells[cell] ?? SCRATCH_WILDCARD).find((one) => one !== SCRATCH_WILDCARD);
    // Solo hay dos comodines: entre tres casillas siempre hay un dibujo.
    return this.prizes[symbol ?? 0] ?? null;
  }
}
