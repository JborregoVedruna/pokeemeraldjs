import type { RandomSource } from '../services/RandomSource';

/**
 * Ruleta del Casino (reglas de roulette.c reimplementadas).
 *
 * El tablero es una cuadrícula de colores (filas) × Pokémon (columnas); la rueda tiene una
 * casilla por cada cruce. Se apuesta a una fila, a una columna o a una casilla; la apuesta
 * es siempre la mínima de la mesa y el premio es apuesta × multiplicador, que sube según
 * las bolas que ya han caído en esa fila o columna. En cada ronda caen 6 bolas y ninguna
 * repite casilla: si cae en una ocupada rueda a la de al lado o la saca un Pokémon
 * (Shroomish o Taillow), que ayuda si el jugador lleva uno de su especie en el equipo.
 *
 * La física de la bola se simplifica: recorre `baseTravel ± azar` grados desde uno de
 * cuatro ángulos de salida mientras la rueda gira; la casilla es la que queda debajo.
 */

export interface RouletteRules {
  /** Colores (filas) y Pokémon (columnas) del tablero: nombre y especie (SPECIES_*). */
  readonly colors: readonly string[];
  readonly pokes: readonly { readonly name: string; readonly species: string }[];
  /** Casillas de la rueda en orden: fila y columna de cada una. */
  readonly wheel: readonly { readonly color: number; readonly poke: number }[];
  /** Multiplicadores: columna (aciertos + 2), fila (aciertos + 1), casilla (último). */
  readonly multipliers: readonly number[];
  readonly ballsPerRound: number;
  /** Apuesta mínima de cada mesa: normal y en día de servicio (tarifa especial). */
  readonly tables: readonly {
    readonly minBet: number;
    readonly specialMinBet: number;
    readonly randDistanceHigh: number;
    readonly randDistanceLow: number;
    readonly baseTravel: number;
    readonly ballSpeed: number;
    readonly wheelSpeed: number;
  }[];
  /** Pokémon que sacan la bola atascada y ayudan si van en el equipo: [Shroomish, Taillow]. */
  readonly helpers: readonly [string, string];
  readonly texts: {
    readonly minimumWager: string;
    readonly notEnoughCoins: string;
    readonly specialRate: string;
    readonly controls: string;
    readonly hit: string;
    readonly jackpot: string;
    readonly miss: string;
    readonly won: string;
    readonly noCoinsLeft: string;
    readonly keepPlaying: string;
    readonly boardCleared: string;
    readonly coinCaseFull: string;
  };
}

/** Selección del tablero: columna (Pokémon), fila (color) o casilla. */
export type RouletteSelection =
  | { readonly kind: 'poke'; readonly poke: number }
  | { readonly kind: 'color'; readonly color: number }
  | { readonly kind: 'square'; readonly color: number; readonly poke: number };

export interface RouletteThrow {
  /** Ángulo (grados, sentido horario) desde el que sale la bola y lo que recorre. */
  readonly startAngle: number;
  readonly travel: number;
  /** Lo que gira la rueda mientras rueda la bola. */
  readonly wheelTurn: number;
  /** Casilla de la rueda donde cae primero y donde acaba. */
  readonly firstSlot: number;
  readonly slot: number;
  /** Cómo acabó ahí: directa, a la de al lado o sacada por un Pokémon (0 Shroomish, 1 Taillow). */
  readonly landing: 'direct' | 'adjacent' | 'helper';
  readonly helper: 0 | 1 | null;
  readonly won: boolean;
  readonly multiplier: number;
  readonly payout: number;
}

const DEGREES = 360;

/** Una partida de ruleta (roulette.c): apuesta, tiradas, casillas ya ocupadas y premios. */
export class RouletteGame {
  coins: number;
  readonly minBet: number;
  /** Casillas de la rueda ya ocupadas en esta ronda y aciertos por fila/columna. */
  readonly hitSlots = new Set<number>();
  readonly colorHits: number[];
  readonly pokeHits: number[];
  ballNum = 0;
  totalBalls = 0;
  /** Para la TV y las estadísticas: bolas lanzadas. */
  spins = 0;
  private useTaillow = 0;

  constructor(
    readonly rules: RouletteRules,
    readonly table: number,
    readonly specialRate: boolean,
    coins: number,
    readonly maxCoins: number,
    /** Ayudantes en el equipo: bit 0 Shroomish, bit 1 Taillow. */
    readonly partyHelpers: number,
    private readonly rng: RandomSource,
  ) {
    this.coins = coins;
    const t = rules.tables[table];
    this.minBet = (specialRate ? t?.specialMinBet : t?.minBet) ?? 1;
    this.colorHits = rules.colors.map(() => 0);
    this.pokeHits = rules.pokes.map(() => 0);
  }

  /** Cuántas casillas tiene la rueda. */
  get slotCount(): number {
    return this.rules.wheel.length;
  }

  /** Los grados que ocupa cada casilla. */
  get degreesPerSlot(): number {
    return DEGREES / this.slotCount;
  }

  /** ¿Ya no se puede apostar ahí (casilla ocupada o fila/columna completa)? */
  isSpent(sel: RouletteSelection): boolean {
    if (sel.kind === 'poke') return (this.pokeHits[sel.poke] ?? 0) >= this.rules.colors.length;
    if (sel.kind === 'color') return (this.colorHits[sel.color] ?? 0) >= this.rules.pokes.length;
    return this.hitSlots.has(this.slotOf(sel.color, sel.poke));
  }

  /** Multiplicador de una selección ahora mismo (0 = no se puede). */
  multiplier(sel: RouletteSelection): number {
    const m = this.rules.multipliers;
    if (this.isSpent(sel)) return 0;
    if (sel.kind === 'color') return m[(this.colorHits[sel.color] ?? 0) + 1] ?? 0;
    if (sel.kind === 'poke') return m[(this.pokeHits[sel.poke] ?? 0) + 2] ?? 0;
    return m[m.length - 1] ?? 0;
  }

  /** La casilla de ese color y ese Pokémon. */
  slotOf(color: number, poke: number): number {
    return this.rules.wheel.findIndex((s) => s.color === color && s.poke === poke);
  }

  /** ¿Gana esa casilla con lo que se ha apostado (un color, un Pokémon o uno solo)? */
  inSelection(slot: number, sel: RouletteSelection): boolean {
    const s = this.rules.wheel[slot];
    if (!s) return false;
    if (sel.kind === 'poke') return s.poke === sel.poke;
    if (sel.kind === 'color') return s.color === sel.color;
    return s.poke === sel.poke && s.color === sel.color;
  }

  /** ¿Quedan fichas para la apuesta mínima? */
  canPlay(): boolean {
    return this.coins >= this.minBet;
  }

  /**
   * Apostar y lanzar una bola. `wheelAngle` es el giro de la rueda al lanzar (grados);
   * `hour` la hora local (cambia cómo de regular es la tirada, como en el original).
   */
  throwBall(sel: RouletteSelection, wheelAngle: number, hour: number): RouletteThrow {
    if (this.isSpent(sel)) throw new Error('RouletteGame: selección agotada');
    const multiplier = this.multiplier(sel);
    this.coins = Math.max(0, this.coins - this.minBet);
    const t = this.rules.tables[this.table];
    const rand = this.rng.nextInt(0x10000);
    const randmod = rand % 100;
    const mod = Math.max(1, Math.floor(this.travelRandomness(this.totalBalls, rand, hour)));
    const randTravel = (rand % mod) - Math.floor(mod / 2);
    let startId = hour < 13 ? 0 : 1;
    startId = randmod < 80 ? startId * 2 : (1 - startId) * 2;
    const startAngle = [0, 180, 90, 270][(rand & 1) + startId] ?? 0;
    const travel = (t?.baseTravel ?? 360) + randTravel;
    const wheelTurn = Math.round((travel * (t?.wheelSpeed ?? 1)) / Math.max(1, (t?.ballSpeed ?? 10) / 2));
    this.ballNum++;
    this.totalBalls++;
    this.spins++;
    const ballAngle = startAngle + travel;
    const wheelAt = wheelAngle + wheelTurn;
    const firstSlot = Math.floor((((ballAngle - wheelAt) % DEGREES) + DEGREES) % DEGREES / this.degreesPerSlot) % this.slotCount;
    const { slot, landing, helper } = this.land(firstSlot, sel, ballAngle);
    this.recordHit(slot);
    const won = this.inSelection(slot, sel);
    const payout = won ? this.minBet * multiplier : 0;
    if (won) this.coins = Math.min(this.maxCoins, this.coins + payout);
    return { startAngle, travel, wheelTurn, firstSlot, slot, landing, helper, won, multiplier, payout };
  }

  /** ¿Se ha acabado la ronda (6 bolas)? Entonces se limpia el tablero. */
  get roundOver(): boolean {
    return this.ballNum >= this.rules.ballsPerRound;
  }

  /** Vacía el tablero para empezar otras seis bolas. */
  clearBoard(): void {
    this.ballNum = 0;
    this.hitSlots.clear();
    this.colorHits.fill(0);
    this.pokeHits.fill(0);
  }

  /**
   * Lo que se le suma al azar al recorrido de la bola; cambia con la mesa, la bola y la hora
   * (GetRandomForBallTravelDistance).
   */
  private travelRandomness(ballNum: number, rand: number, hour: number): number {
    const t = this.rules.tables[this.table];
    const low = t?.randDistanceLow ?? 30;
    const high = t?.randDistanceHigh ?? 60;
    const per = this.rules.ballsPerRound;
    const morning = hour > 3 && hour < 10;
    if (this.partyHelpers === 1 || this.partyHelpers === 2) {
      if (morning) return ballNum < per * 2 || rand & 1 ? low / 2 : 1;
      return !(rand & 3) ? low / 2 : low;
    }
    if (this.partyHelpers === 3) {
      if (hour > 3 && hour < 11) return ballNum < per || rand & 1 ? low / 2 : 1;
      return rand & 1 && ballNum > per ? low / 4 : low / 2;
    }
    if (morning) return !(rand & 3) ? 1 : low / 2;
    if (!(rand & 3)) return ballNum > per * 2 ? low / 2 : low;
    if (rand & (1 << 15)) return ballNum > per * 2 ? low : high;
    return high * 2;
  }

  /** Dónde acaba la bola: si la casilla está ocupada, rebota a otra o la ayuda un Pokémon. */
  private land(slot: number, sel: RouletteSelection, ballAngle: number): { slot: number; landing: RouletteThrow['landing']; helper: 0 | 1 | null } {
    const n = this.slotCount;
    if (!this.hitSlots.has(slot)) return { slot, landing: 'direct', helper: null };
    // Casilla ocupada: intenta caer en la de al lado.
    const fallRight = this.rng.nextInt(2) === 1;
    const adjacent = fallRight ? (slot + 1) % n : (slot + n - 1) % n;
    const stuckSlot = fallRight ? adjacent : slot;
    if (!this.hitSlots.has(adjacent)) return { slot: adjacent, landing: 'adjacent', helper: null };
    // Atascada: Shroomish o Taillow según el cuadrante, y la mueven a una casilla libre.
    let angle = this.table * this.degreesPerSlot + 33 + (1 - this.useTaillow) * 15;
    const a = ((ballAngle % DEGREES) + DEGREES) % DEGREES;
    this.useTaillow = 1;
    for (let i = 0; i < 4; i++) {
      if (angle < a && a <= angle + 90) {
        this.useTaillow = i % 2;
        break;
      }
      angle += 90;
    }
    const skip = 2;
    const maxCheck = 5 + (this.useTaillow === 1 && this.table === 1 ? 6 : skip);
    const candidates: number[] = [];
    let betOffset = 0;
    let id = (stuckSlot + skip) % n;
    for (let i = skip; i < maxCheck; i++) {
      if (!this.hitSlots.has(id)) {
        candidates.push(i);
        if (betOffset === 0 && this.inSelection(id, sel)) betOffset = i;
      }
      id = (id + 1) % n;
    }
    if (candidates.length === 0) {
      const free = [...Array(n).keys()].find((s) => !this.hitSlots.has(s)) ?? slot;
      return { slot: free, landing: 'helper', helper: this.useTaillow as 0 | 1 };
    }
    const rand = this.rng.nextInt(0x10000);
    const helps = ((this.useTaillow + 1) & this.partyHelpers) !== 0;
    const offset = helps && betOffset && rand % 256 < 192 ? betOffset : candidates[rand % candidates.length] ?? skip;
    return { slot: (stuckSlot + offset) % n, landing: 'helper', helper: this.useTaillow as 0 | 1 };
  }

  /** Apunta la casilla como ocupada y cuenta su color y su Pokémon (RecordHit). */
  private recordHit(slot: number): void {
    const s = this.rules.wheel[slot];
    if (!s) return;
    this.hitSlots.add(slot);
    this.pokeHits[s.poke] = (this.pokeHits[s.poke] ?? 0) + 1;
    this.colorHits[s.color] = (this.colorHits[s.color] ?? 0) + 1;
  }
}
