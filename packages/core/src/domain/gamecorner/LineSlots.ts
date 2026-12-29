import type { RandomSource } from '../services/RandomSource';

/** Un premio de la tragaperras de líneas: lo que paga y con qué símbolos sale (ninguno, si no es premio). */
export interface LineSlotsPrize {
  readonly id: string;
  readonly payout: number;
  readonly symbols: readonly number[];
}

/** Una línea de premio: su casilla en cada rodillo (`rodillo * 3 + fila`, de arriba abajo) y desde qué apuesta cuenta. */
export interface LineSlotsLine {
  readonly cells: readonly [number, number, number];
  readonly minBet: number;
}

/**
 * Las reglas de la tragaperras de tres rodillos y cinco líneas (slot_machine.c de pokefirered).
 *
 * Los premios van de menor a mayor: el 0 es «nada», el 1 el símbolo suelto en el primer rodillo, el 2 el mismo símbolo en los dos primeros,
 * y del 3 en adelante, tres iguales en línea.
 */
export interface LineSlotsRules {
  /** Los símbolos, en el orden de sus dibujos. */
  readonly symbols: readonly string[];
  /** Los símbolos de cada rodillo. */
  readonly reels: readonly (readonly number[])[];
  readonly lines: readonly LineSlotsLine[];
  readonly prizes: readonly LineSlotsPrize[];
  /** De cada máquina, hasta dónde llega (sobre 16384) la probabilidad acumulada de buscar cada premio; lo que pase de la última es el mayor. */
  readonly odds: readonly (readonly number[])[];
  /** Desde este premio, la máquina lo sigue buscando en las tiradas siguientes hasta que se gana algo. */
  readonly persistFrom: number;
  /** Desde este premio suena la sintonía grande. */
  readonly bigFrom: number;
  readonly maxBet: number;
}

/** Lo que ha salido en una tirada. */
export interface LineSlotsResult {
  /** El mejor premio (índice en `prizes`; 0, ninguno). */
  readonly prize: number;
  readonly payout: number;
  /** Las líneas que lo dan (índices en `lines`). */
  readonly lines: readonly number[];
}

/** Las casillas que se comparan de los dos primeros rodillos: las tres filas y las dos diagonales. */
const FIRST_TWO = [[0, 3], [1, 4], [2, 5], [0, 4], [2, 4]] as const;
/** Cuántas casillas puede dejar correr la máquina, contando ninguna. */
const SLACK = 5;

/** Una partida en la tragaperras de líneas: las fichas, la apuesta y los rodillos. Las fichas de premio se cobran con `collect`. */
export class LineSlotsGame {
  /** Qué casilla de cada rodillo está justo encima de la fila de arriba. Al girar va hacia atrás. */
  readonly positions: number[];
  bet = 0;
  /** Lo ganado que aún no se ha cobrado. */
  payout = 0;
  /** El premio que busca la máquina en esta tirada. */
  aim = 0;
  /** Las tiradas y los premios mayores de la partida. */
  spins = 0;
  jackpots = 0;
  private readonly odds: readonly number[];

  /** @param machine Cuál de las máquinas es; si no existe, la primera. */
  constructor(readonly rules: LineSlotsRules, machine: number, public coins: number, readonly maxCoins: number, private readonly random: RandomSource) {
    // Los rodillos empiezan todos en su primera casilla y la suerte es la de esa máquina.
    this.positions = rules.reels.map(() => 0);
    this.odds = rules.odds[machine] ?? rules.odds[0] ?? [];
  }

  /** Mete una ficha. */
  addCoin(): boolean {
    // Ni sin fichas ni por encima del máximo.
    if (this.coins === 0 || this.bet >= this.rules.maxBet) return false;
    this.coins--;
    this.bet++;
    return true;
  }

  /** Apuesta el máximo, o todo lo que quede. */
  betMax(): boolean {
    const before = this.bet;
    while (this.addCoin()) { /* hasta el máximo */ }
    return this.bet > before;
  }

  /** ¿Empieza ya la tirada, sin esperar a que se pulse nada? Con la apuesta máxima o sin más fichas. */
  get ready(): boolean {
    return this.bet > 0 && (this.bet >= this.rules.maxBet || this.coins === 0);
  }

  /** Se levanta: recupera lo que haya apostado y lo que le quede por cobrar. */
  quit(): void {
    this.receive(this.bet + this.payout);
    this.bet = 0;
    this.payout = 0;
  }

  /** El símbolo de una fila (0–2 a la vista; −1, el que está encima) de un rodillo. */
  symbolAt(reel: number, row: number, position = this.positions[reel] ?? 0): number {
    const strip = this.rules.reels[reel] ?? [];
    return strip[this.wrap(reel, position + 1 + row)] ?? 0;
  }

  /** Empieza la tirada: la máquina decide qué premio busca (CalcSlotBias). */
  startSpin(): void {
    this.spins++;
    // El sorteo se hace siempre, aunque luego no cuente, para gastar el mismo azar que el original.
    const roll = this.random.nextInt(0x4000);
    // Si ya buscaba un premio grande, lo sigue buscando.
    if (this.aim >= this.rules.persistFrom) return;
    // El primer premio cuya cuenta acumulada pasa del número; si no llega ninguno, el mayor.
    const found = this.odds.findIndex((limit) => roll < limit);
    this.aim = found < 0 ? this.rules.prizes.length - 1 : found;
  }

  /**
   * Para un rodillo (se paran en orden, del primero al último).
   * @param next La siguiente casilla en la que podría pararse.
   * @returns En cuál se para: como mucho, cuatro más allá.
   */
  stopReel(reel: number, next: number): number {
    // Cuántas casillas se deja correr: el primero sortea y los otros dos buscan.
    const slack = reel === 0 ? this.firstSlack(next) : this.laterSlack(reel, next);
    const position = this.wrap(reel, next - slack);
    this.positions[reel] = position;
    return position;
  }

  /** Mira qué ha salido (CalcPayout); se queda en `payout` hasta que se cobre. */
  settle(): LineSlotsResult {
    const cells = this.cells(this.positions);
    // Se miran todas las líneas a las que llega la apuesta: los premios se suman y cuenta el mejor.
    let prize = 0;
    let payout = 0;
    const lines: number[] = [];
    this.rules.lines.forEach(({ cells: line, minBet }, index) => {
      if (this.bet < minBet) return;
      const [a, b, c] = line.map((cell) => cells[cell] ?? -1) as [number, number, number];
      // El símbolo suelto manda en el primer rodillo (y vale más si está también en el segundo); si no, tienen que ser tres iguales.
      const won = this.gives(1, a) ? (this.gives(2, b) ? 2 : 1) : a === b && a === c ? this.rules.prizes.findIndex((p) => p.symbols.includes(a)) : 0;
      if (won <= 0) return;
      lines.push(index);
      payout += this.rules.prizes[won]?.payout ?? 0;
      prize = Math.max(prize, won);
    });
    // La apuesta se ha gastado. Al ganar cualquier cosa, la máquina deja de buscar.
    this.bet = 0;
    this.payout = payout;
    if (prize > 0) this.aim = 0;
    if (prize === this.rules.prizes.length - 1) this.jackpots++;
    return { prize, payout, lines };
  }

  /** Cobra fichas del premio (todas, si no se dice cuántas). */
  collect(count = this.payout): void {
    const paid = Math.min(count, this.payout);
    this.payout -= paid;
    this.receive(paid);
  }

  /** Suma fichas, sin pasar de las que caben. */
  private receive(count: number): void {
    this.coins = Math.min(this.maxCoins, this.coins + count);
  }

  /** Una casilla del rodillo, dando la vuelta. */
  private wrap(reel: number, position: number): number {
    const { length } = this.rules.reels[reel] ?? [];
    return length ? ((position % length) + length) % length : 0;
  }

  /** ¿Vale ese símbolo para ese premio? Para el 0, cualquiera que no dé premio suelto (TestReelIconAttribute). */
  private gives(prize: number, symbol: number): boolean {
    const symbols = (n: number): readonly number[] => this.rules.prizes[n]?.symbols ?? [];
    return prize === 0 ? !symbols(1).includes(symbol) : symbols(prize).includes(symbol);
  }

  /** Lo que se ve con los rodillos en esas casillas, por `rodillo * 3 + fila`. */
  private cells(positions: readonly number[]): number[] {
    return positions.flatMap((position, reel) => [0, 1, 2].map((row) => this.symbolAt(reel, row, position)));
  }

  /** StopReel1: al azar entre las paradas que sirven; si ninguna sirve, cualquiera. */
  private firstSlack(next: number): number {
    const rows = (slack: number): number[] => [0, 1, 2].map((row) => this.symbolAt(0, row, next - slack));
    // Se prueban las cinco paradas posibles y se apuntan las que sirven.
    const good: number[] = [];
    for (let slack = 0; slack < SLACK; slack++) {
      const shown = rows(slack);
      // Buscando un premio, tras la primera solo cuenta el símbolo que acaba de asomar por arriba.
      if (this.aim === 0 ? shown.every((s) => this.gives(0, s)) : (slack === 0 ? shown : shown.slice(0, 1)).some((s) => this.gives(this.aim, s))) good.push(slack);
    }
    return good.length === 0 ? this.random.nextInt(SLACK) : good[this.random.nextInt(good.length)] ?? 0;
  }

  /** StopReel2 y StopReel3: la primera parada que sirve; si ninguna, deja correr todo lo que puede si busca un premio grande. */
  private laterSlack(reel: number, next: number): number {
    // De la más cercana a la más lejana, la primera que encaja.
    const fits = reel === 1 ? this.secondFits : this.thirdFits;
    for (let slack = 0; slack < SLACK; slack++) {
      const at = [...this.positions];
      at[reel] = next - slack;
      if (fits.call(this, this.cells(at))) return slack;
    }
    // Ninguna: con un premio grande a la vista corre hasta el final; si no, se para donde está.
    return this.aim >= this.rules.persistFrom ? SLACK - 1 : 0;
  }

  /** TwoReelBiasCheck: ¿encamina esta parada del segundo rodillo lo que se busca? Sin premio, basta con que haga ilusión: dos iguales en línea. */
  private secondFits(cells: readonly number[]): boolean {
    // Las parejas iguales en alguna línea, y si hay un símbolo suelto en el primer rodillo.
    const pairs = FIRST_TWO.filter(([a, b]) => cells[a] === cells[b]);
    const loose = cells.slice(0, 3).some((s) => this.gives(1, s));
    if (this.aim === 0) return !loose && pairs.length > 0;
    if (this.aim === 1) return loose && pairs.length === 0;
    return pairs.some(([a]) => this.gives(this.aim, cells[a] ?? -1));
  }

  /** OneReelBiasCheck: ¿sale lo que se busca, y nada mejor, con esta parada del último rodillo? */
  private thirdFits(cells: readonly number[]): boolean {
    // Lo que hay en cada línea: si asoma el símbolo suelto, las de tres iguales y si hay dos sueltos seguidos.
    const lines = this.rules.lines.map(({ cells: line }) => line.map((cell) => cells[cell] ?? -1));
    const loose = cells.slice(0, 3).some((s) => this.gives(1, s));
    const three = lines.filter(([a, b, c]) => a === b && a === c);
    const two = lines.some(([a, b]) => a === b && this.gives(2, a ?? -1));
    if (this.aim === 0) return !loose && three.length === 0;
    if (this.aim === 1) return loose && !two;
    if (this.aim === 2) return two;
    return three.some(([a]) => this.gives(this.aim, a ?? -1));
  }
}
