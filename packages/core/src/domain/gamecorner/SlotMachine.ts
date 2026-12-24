import type { RandomSource } from '../services/RandomSource';

/**
 * Tragaperras del Casino (reglas de slot_machine.c reimplementadas).
 *
 * Cada tirada la máquina "decide" un sesgo: hacia los 7 (que dura hasta que salen),
 * hacia el REEL TIME (la ruleta de Pikachu que regala tiradas apuntables) o hacia un
 * símbolo normal. Al pulsar STOP en cada rodillo la máquina puede añadir hasta
 * `maxExtraTurns` casillas para que salga su sesgo; si no hay sesgo (o falla), elige
 * las vueltas para que no haya premio. Durante el REEL TIME el rodillo va más lento y
 * se para donde se pulsa.
 *
 * Los símbolos, rodillos, premios y probabilidades llegan como datos (`SlotMachineRules`).
 */

export interface SlotMachineRules {
  /** Símbolos en el orden del original (SYMBOL_*), en minúsculas: '7_red', 'cherry'… */
  readonly symbols: readonly string[];
  /** Papel de cada símbolo especial (índices en `symbols`). */
  readonly roles: { readonly red7: number; readonly blue7: number; readonly cherry: number; readonly power: number; readonly replay: number };
  /** Rodillos (izquierdo, central, derecho): índice del símbolo en cada casilla. */
  readonly reels: readonly (readonly number[])[];
  /** Posición inicial de cada rodillo: [partida normal, partida con suerte]. */
  readonly initialPositions: readonly (readonly [number, number])[];
  /** Por suerte de máquina (0 = la peor): probabilidad /256 de sortear un sesgo especial según la apuesta. */
  readonly specialDrawOdds: readonly (readonly number[])[];
  /** Sesgos especiales en orden de sorteo, con su probabilidad /256 por suerte de máquina. */
  readonly specialBiases: readonly { readonly kind: 'straight_7' | 'reel_time' | 'mixed_7'; readonly odds: readonly number[] }[];
  /** Sesgos normales en orden de sorteo (el símbolo al que empujan) y su probabilidad /256. */
  readonly regularBiases: readonly { readonly symbol: number; readonly odds: readonly number[] }[];
  /** En partida con suerte: cambio de la probabilidad de algunos sesgos normales (por símbolo). */
  readonly luckyGameBiasBonus: readonly { readonly symbol: number; readonly delta: number }[];
  /** Combinación que da cada símbolo repetido tres veces. */
  readonly symbolMatch: readonly string[];
  /** Fichas por combinación ('cherry', 'topbot_cherry', 'mixed_7', 'red_7'…). */
  readonly payouts: Readonly<Record<string, number>>;
  /** REEL TIME: probabilidad /256 de cada número de tiradas (0..5) según los rayos acumulados (0..16). */
  readonly reelTimeOdds: { readonly normal: readonly (readonly number[])[]; readonly lucky: readonly (readonly number[])[] };
  /** Probabilidad /256 de que explote la máquina de Pikachu en cada comprobación (si no da tiradas). */
  readonly reelTimeExplode: readonly number[];
  /** Velocidad en REEL TIME: % de media y de cuarto de velocidad según las fichas perdidas. */
  readonly reelTimeSpeed: {
    readonly lossThresholds: readonly number[];
    readonly half: readonly number[];
    readonly quarter: readonly number[];
    readonly quarterBoostPerSpin: readonly number[];
  };
  /** Máquinas del Casino: suerte de cada una (normal y día de servicio) y semilla para elegirla. */
  readonly machines: { readonly luck: readonly number[]; readonly serviceDayLuck: readonly number[]; readonly seeds: readonly number[] };
  readonly maxBet: number;
  readonly maxExtraTurns: number;
  readonly maxPowerBolts: number;
  /** Velocidades del rodillo (píxeles por fotograma): normal, mitad y cuarto. */
  readonly speeds: { readonly normal: number; readonly half: number; readonly quarter: number };
  readonly texts: {
    readonly quit: string;
    readonly maxCoins: string;
    readonly noCoins: string;
    readonly needCoins: string;
    readonly reelTimeHelp: string;
  };
}

/** Suerte de la máquina `index` del Casino (GetSlotMachineId). */
export const slotMachineLuck = (
  rules: SlotMachineRules,
  index: number,
  trend: { readonly trendiness: number; readonly rand: number } | null,
  serviceDay: boolean,
): number => {
  const count = rules.machines.luck.length;
  const rnd = (trend?.trendiness ?? 0) + (trend?.rand ?? 0) + (rules.machines.seeds[index] ?? 0);
  const table = serviceDay ? rules.machines.serviceDayLuck : rules.machines.luck;
  return table[rnd % count] ?? 0;
};

/** Combinación de una línea (null = sin premio). */
export const lineMatch = (rules: SlotMachineRules, a: number, b: number, c: number): string | null => {
  const { red7, blue7, cherry } = rules.roles;
  if (a === b && a === c) return rules.symbolMatch[a] ?? null;
  if (a === red7 && b === red7 && c === blue7) return 'mixed_7';
  if (a === blue7 && b === blue7 && c === red7) return 'mixed_7';
  if (a === cherry) return 'cherry';
  return null;
};

export interface SlotLine {
  /** Fila de cada rodillo (1 = arriba, 2 = centro, 3 = abajo). */
  readonly rows: readonly [number, number, number];
  readonly match: string;
}

export interface SlotSpinStart {
  /** Ha salido el REEL TIME: tiradas que da (0 = nada) y si la máquina explota. */
  readonly reelTime: { readonly spins: number; readonly explodes: boolean } | null;
  /** Velocidad de los rodillos en esta tirada. */
  readonly speed: number;
}

export interface SlotStop {
  readonly extraTurns: number;
  /** Posición final del rodillo (casilla que queda arriba del todo, fila 0). */
  readonly position: number;
}

export interface SlotResult {
  readonly lines: readonly SlotLine[];
  readonly matches: readonly string[];
  readonly payout: number;
  /** Repetición: se tira otra vez con la misma apuesta. */
  readonly replay: boolean;
  /** Ha salido el 7 (grande: rojo/azul; normal: mezclado). */
  readonly bonus: 'big' | 'reg' | null;
  /** Rayos tras la tirada (POWER los suma). */
  readonly powerBolts: number;
}

const SYMBOL_ROWS = [1, 2, 3] as const;

/** Una sesión en la tragaperras: de sentarse a levantarse. */
export class SlotMachineGame {
  coins: number;
  bet = 0;
  readonly luckyGame: boolean;
  powerBolts = 0;
  /** Sesgo hacia los 7 (persiste hasta que salen). */
  sevens: 'straight' | 'mixed' | null = null;
  reelTimeBias = false;
  /** Sesgo hacia un símbolo normal (solo esta tirada). */
  regular: number | null = null;
  reelTimeLeft = 0;
  reelTimeUsed = 0;
  netCoinLoss = 0;
  /** Tiradas hechas (para VAR_DAILY_SLOTS) y premios gordos (GAME_STAT_SLOT_JACKPOTS). */
  spins = 0;
  jackpots = 0;
  readonly positions: number[];
  private didNotFailBias = false;
  private biasSymbol = 0;
  private readonly winnerRows = [0, 0, 0];
  private readonly extraTurns = [0, 0, 0];

  constructor(
    readonly rules: SlotMachineRules,
    /** Suerte de la máquina (SLOT_MACHINE_UNLUCKIEST = 0 … LUCKIEST). */
    readonly machine: number,
    coins: number,
    readonly maxCoins: number,
    private readonly rng: RandomSource,
  ) {
    this.coins = coins;
    this.luckyGame = rng.nextInt(2) === 1;
    this.positions = rules.reels.map((reel, i) => (rules.initialPositions[i]?.[this.luckyGame ? 1 : 0] ?? 0) % reel.length);
  }

  /** Símbolo que se ve en la fila `row` (0..) del rodillo con su posición actual. */
  symbolAt(reel: number, row: number): number {
    const tape = this.rules.reels[reel] ?? [];
    const n = tape.length;
    return tape[(((this.positions[reel] ?? 0) + row) % n + n) % n] ?? 0;
  }

  /** Cuántos dibujos tiene cada rodillo. */
  get symbolsPerReel(): number {
    return this.rules.reels[0]?.length ?? 0;
  }

  /** Meter una ficha más (hasta la apuesta máxima). */
  addCoin(): boolean {
    if (this.coins <= 0 || this.bet >= this.rules.maxBet) return false;
    this.coins--;
    this.bet++;
    return true;
  }

  /** Apostar el máximo de una vez (botón R): false si no hay fichas suficientes. */
  betMax(): boolean {
    const missing = this.rules.maxBet - this.bet;
    if (this.coins - missing < 0) return false;
    this.coins -= missing;
    this.bet = this.rules.maxBet;
    return true;
  }

  /** Levantarse: se devuelve lo apostado sin tirar. */
  quit(): void {
    this.coins += this.bet;
    this.bet = 0;
  }

  /** Empezar a girar (DrawMachineBias + REEL TIME). */
  startSpin(): SlotSpinStart {
    if (this.bet <= 0) throw new Error('SlotMachineGame: no hay apuesta');
    this.drawBias();
    this.spins++;
    let reelTime: SlotSpinStart['reelTime'] = null;
    if (this.reelTimeBias) {
      const spins = this.reelTimeDraw();
      let explodes = false;
      if (spins === 0) {
        // Sin tiradas: la máquina de Pikachu puede explotar en una de sus 4 comprobaciones.
        for (let check = 0; check <= 3 && !explodes; check++) explodes = this.rng.nextInt(256) < (this.rules.reelTimeExplode[check] ?? 256);
      } else this.powerBolts = 0;
      this.reelTimeLeft = spins;
      this.reelTimeUsed = 0;
      this.reelTimeBias = false;
      reelTime = { spins, explodes };
    }
    const speed = this.reelTimeLeft > 0 ? this.reelTimeSpeed() : this.rules.speeds.normal;
    // ResetBiasFailure.
    this.didNotFailBias = this.hasBias();
    this.winnerRows.fill(0);
    this.extraTurns.fill(0);
    return { reelTime, speed };
  }

  /**
   * Pulsar STOP en un rodillo con la casilla `position` arriba (ya encajada hacia abajo):
   * la máquina decide cuántas casillas más gira.
   */
  stopReel(reel: number, position: number): SlotStop {
    const n = this.symbolsPerReel;
    this.positions[reel] = ((position % n) + n) % n;
    this.winnerRows[reel] = 0;
    this.extraTurns[reel] = 0;
    if (this.reelTimeLeft === 0) {
      if (!this.hasBias() || !this.didNotFailBias || !this.decideBias(reel)) {
        this.didNotFailBias = false;
        this.decideNoBias(reel);
      }
    }
    const extra = this.extraTurns[reel] ?? 0;
    this.positions[reel] = (((this.positions[reel] ?? 0) - extra) % n + n) % n;
    // Al llegar a su sitio el rodillo ya no tiene vueltas pendientes (ReelTask_MoveToStop).
    this.extraTurns[reel] = 0;
    return { extraTurns: extra, position: this.positions[reel] ?? 0 };
  }

  /** Con los tres rodillos parados: líneas, premio y estado para la siguiente tirada. */
  settle(): SlotResult {
    const { rules } = this;
    this.regular = null;
    this.reelTimeBias = false;
    const lines: SlotLine[] = [];
    const matches = new Set<string>();
    let payout = 0;
    const check = (rows: readonly [number, number, number], topBottom: boolean, diagonal: boolean): void => {
      let match = lineMatch(rules, this.symbolAt(0, rows[0]), this.symbolAt(1, rows[1]), this.symbolAt(2, rows[2]));
      if (match === null) return;
      if (topBottom && match === 'cherry') match = 'topbot_cherry';
      lines.push({ rows, match });
      // En las diagonales la cereza ya se cuenta en la fila de arriba o de abajo.
      if (diagonal && match === 'cherry') return;
      payout += rules.payouts[match] ?? 0;
      matches.add(match);
    };
    check([2, 2, 2], false, false);
    if (this.bet > 1) {
      check([1, 1, 1], true, false);
      check([3, 3, 3], true, false);
    }
    if (this.bet > 2) {
      check([1, 2, 3], false, true);
      check([3, 2, 1], false, true);
    }
    if (this.reelTimeLeft > 0) {
      this.reelTimeLeft--;
      this.reelTimeUsed++;
    }
    const red = rules.symbolMatch[rules.roles.red7] ?? 'red_7';
    const blue = rules.symbolMatch[rules.roles.blue7] ?? 'blue_7';
    const power = rules.symbolMatch[rules.roles.power] ?? 'power';
    const replay = rules.symbolMatch[rules.roles.replay] ?? 'replay';
    let bonus: SlotResult['bonus'] = null;
    if (matches.size > 0) {
      this.netCoinLoss = Math.max(0, this.netCoinLoss - payout);
      this.coins = Math.min(this.maxCoins, this.coins + payout);
      const big = matches.has(red) || matches.has(blue);
      if (big) bonus = 'big';
      else if (matches.has('mixed_7')) bonus = 'reg';
      if (bonus) {
        this.sevens = null;
        if (big) {
          // Se acaba el REEL TIME; el 7 azul deja la siguiente partida "con suerte".
          this.reelTimeLeft = 0;
          this.reelTimeUsed = 0;
          (this as { luckyGame: boolean }).luckyGame = matches.has(blue);
          this.jackpots++;
        }
      }
      if (matches.has(power) && this.powerBolts < rules.maxPowerBolts) this.powerBolts++;
    } else {
      this.netCoinLoss = Math.min(this.maxCoins, this.netCoinLoss + this.bet);
    }
    const isReplay = matches.has(replay);
    if (!isReplay) this.bet = 0;
    return { lines, matches: [...matches], payout, replay: isReplay, bonus, powerBolts: this.powerBolts };
  }

  /** ¿Hay algún premio sorteado para esta tirada? */
  private hasBias(): boolean {
    return this.sevens !== null || this.regular !== null || this.reelTimeBias;
  }

  // ---- Sorteo del sesgo --------------------------------------------------------------

  /** Sortea el premio al que tenderá la tirada, sietes o normales (DrawMachineBias). */
  private drawBias(): void {
    if (this.reelTimeLeft !== 0 || this.sevens !== null) return;
    const { rules } = this;
    const specialOdds = rules.specialDrawOdds[this.machine]?.[this.bet - 1] ?? 0;
    if (specialOdds > this.rng.nextInt(256)) {
      const which = rules.specialBiases.findIndex((b) => (b.odds[this.machine] ?? 0) > this.rng.nextInt(256));
      const bias = rules.specialBiases[which];
      if (bias) {
        if (bias.kind === 'straight_7') this.sevens = 'straight';
        else if (bias.kind === 'mixed_7') this.sevens = 'mixed';
        else this.reelTimeBias = true;
        // Los 7 no se combinan con otro sesgo; el REEL TIME sí.
        if (bias.kind !== 'reel_time') return;
      }
    }
    for (const bias of rules.regularBiases) {
      let value = bias.odds[this.machine] ?? 0;
      if (this.luckyGame) {
        const bonus = rules.luckyGameBiasBonus.find((b) => b.symbol === bias.symbol)?.delta ?? 0;
        value = Math.min(256, Math.max(0, value + bonus));
      }
      if (value > this.rng.nextInt(256)) {
        this.regular = bias.symbol;
        return;
      }
    }
  }

  /** Sortea cuántas tiradas de Reel Time tocan (GetReelTimeDraw). */
  private reelTimeDraw(): number {
    const table = this.luckyGame ? this.rules.reelTimeOdds.lucky : this.rules.reelTimeOdds.normal;
    const odds = (spins: number): number => table[spins]?.[this.powerBolts] ?? 0;
    if (this.rng.nextInt(256) < odds(0)) return 0;
    for (let spins = table.length - 1; spins > 0; spins--) if (this.rng.nextInt(256) < odds(spins)) return spins;
    return 0;
  }

  /** La velocidad de los rodillos en el Reel Time: más lentos cuanto más se ha perdido (ReelTimeSpeed). */
  private reelTimeSpeed(): number {
    const { reelTimeSpeed: s, speeds } = this.rules;
    let i = 0;
    s.lossThresholds.forEach((threshold, k) => {
      if (this.netCoinLoss >= threshold) i = k + 1;
    });
    if (this.rng.nextInt(100) < (s.half[i] ?? 0)) return speeds.half;
    if (this.rng.nextInt(100) < (s.quarter[i] ?? 0) + (s.quarterBoostPerSpin[this.reelTimeUsed] ?? 0)) return speeds.quarter;
    return speeds.normal;
  }

  // ---- Parada con sesgo (DecideStop_Bias_*) ------------------------------------------

  /** Símbolo que quedaría en `offset` (relativo a la posición actual) del rodillo. */
  private sym(reel: number, offset: number): number {
    return this.symbolAt(reel, offset);
  }

  /** El dibujo del premio sorteado (GetBiasSymbol). */
  private currentBiasSymbol(): number {
    const { roles } = this.rules;
    if (this.regular !== null) return this.regular;
    return roles.red7;
  }

  /** Decide dónde se para ese rodillo para dar el premio sorteado (DecideStop_Bias_*). */
  private decideBias(reel: number): boolean {
    if (reel === 0) return this.biasReel1();
    if (reel === 1) return this.bet === 3 ? this.biasReel2Bet3() : this.biasReel2Bet1or2();
    return this.biasReel3();
  }

  /** El primer rodillo con premio sorteado (DecideStop_Bias_Reel1). */
  private biasReel1(): boolean {
    let sym2 = this.currentBiasSymbol();
    let sym1 = sym2;
    if (this.sevens !== null) {
      sym1 = this.rules.roles.red7;
      sym2 = this.rules.roles.blue7;
    }
    return this.bet === 1 ? this.biasReel1Bet1(sym1, sym2) : this.biasReel1Bet2or3(sym1, sym2);
  }

  /** ¿Hay uno de los dos dibujos en esa posición del primer rodillo? Si lo hay, se queda con ese. */
  private eitherAt(pos: number, sym1: number, sym2: number): boolean {
    const s = this.sym(0, pos);
    if (s === sym1 || s === sym2) {
      this.biasSymbol = s;
      return true;
    }
    return false;
  }

  /** ¿Se verían cerezas en el primer rodillo parándolo tras esos giros de más? (AreCherriesOnScreen). */
  private cherriesOnScreen(turns: number): boolean {
    const cherry = this.rules.roles.cherry;
    return this.sym(0, 1 - turns) === cherry || this.sym(0, 2 - turns) === cherry || this.sym(0, 3 - turns) === cherry;
  }

  /** ¿El premio sorteado son cerezas o sietes? (IsBiasTowardsCherryOr7s). */
  private biasedTowardCherryOr7s(): boolean {
    return this.sevens !== null || this.regular === this.rules.roles.cherry;
  }

  /** El primer rodillo apostando una ficha: solo vale la fila del centro (DecideStop_Bias_Reel1_Bet1). */
  private biasReel1Bet1(sym1: number, sym2: number): boolean {
    for (let i = 0; i <= this.rules.maxExtraTurns; i++) {
      if (this.eitherAt(2 - i, sym1, sym2)) {
        this.winnerRows[0] = 2;
        this.extraTurns[0] = i;
        return true;
      }
    }
    return false;
  }

  /** El primer rodillo apostando dos o tres (DecideStop_Bias_Reel1_Bet2Or3). */
  private biasReel1Bet2or3(sym1: number, sym2: number): boolean {
    const cherry7 = this.biasedTowardCherryOr7s();
    if (cherry7 || !this.cherriesOnScreen(0)) {
      for (let i = 1; i <= 3; i++) {
        if (this.eitherAt(i, sym1, sym2)) {
          this.winnerRows[0] = i;
          this.extraTurns[0] = 0;
          return true;
        }
      }
    }
    for (let i = 1; i <= this.rules.maxExtraTurns; i++) {
      if (cherry7 || !this.cherriesOnScreen(i)) {
        if (this.eitherAt(1 - i, sym1, sym2)) {
          if (i === 1 && (cherry7 || !this.cherriesOnScreen(3))) {
            this.winnerRows[0] = 3;
            this.extraTurns[0] = 3;
            return true;
          }
          if (i <= 3 && (cherry7 || !this.cherriesOnScreen(i + 1))) {
            this.winnerRows[0] = 2;
            this.extraTurns[0] = i + 1;
            return true;
          }
          this.winnerRows[0] = 1;
          this.extraTurns[0] = i;
          return true;
        }
      }
    }
    return false;
  }

  /** El segundo rodillo apostando una o dos: el mismo dibujo en la misma fila (DecideStop_Bias_Reel2_Bet1Or2). */
  private biasReel2Bet1or2(): boolean {
    const row = this.winnerRows[0] ?? 0;
    for (let i = 0; i <= this.rules.maxExtraTurns; i++) {
      if (this.sym(1, row - i) === this.biasSymbol) {
        this.winnerRows[1] = row;
        this.extraTurns[1] = i;
        return true;
      }
    }
    return false;
  }

  /** El segundo rodillo apostando tres: cuentan también las diagonales (DecideStop_Bias_Reel2_Bet3). */
  private biasReel2Bet3(): boolean {
    const max = this.rules.maxExtraTurns;
    if (this.biasReel2Bet1or2()) {
      const extra = this.extraTurns[1] ?? 0;
      if (this.winnerRows[0] !== 2 && extra > 1 && extra !== 4) {
        for (let i = 0; i <= max; i++) {
          if (this.sym(1, 2 - i) === this.biasSymbol) {
            this.winnerRows[1] = 2;
            this.extraTurns[1] = i;
            break;
          }
        }
      }
      return true;
    }
    if (this.winnerRows[0] !== 2) {
      for (let i = 0; i <= max; i++) {
        if (this.sym(1, 2 - i) === this.biasSymbol) {
          this.winnerRows[1] = 2;
          this.extraTurns[1] = i;
          return true;
        }
      }
    }
    return false;
  }

  /** El tercer rodillo: completa la línea (DecideStop_Bias_Reel3). */
  private biasReel3(): boolean {
    const { roles } = this.rules;
    let symbol = this.biasSymbol;
    if (this.sevens === 'mixed') symbol = this.biasSymbol === roles.red7 ? roles.blue7 : roles.red7;
    if (this.bet === 3 && this.winnerRows[0] !== this.winnerRows[1]) {
      const row = this.winnerRows[0] === 1 ? 3 : 1;
      for (let i = 0; i <= this.rules.maxExtraTurns; i++) {
        if (this.sym(2, row - i) === symbol) {
          this.extraTurns[2] = i;
          this.winnerRows[2] = row;
          return true;
        }
      }
      return false;
    }
    const row = this.winnerRows[1] ?? 0;
    for (let i = 0; i <= this.rules.maxExtraTurns; i++) {
      if (this.sym(2, row - i) === symbol) {
        this.winnerRows[2] = row;
        this.extraTurns[2] = i;
        return true;
      }
    }
    return false;
  }

  // ---- Parada sin sesgo (DecideStop_NoBias_*): que no salga premio --------------------

  /** Dónde se para ese rodillo sin premio sorteado: se busca que no salga ninguno. */
  private decideNoBias(reel: number): void {
    if (reel === 0) {
      let i = 0;
      while (this.cherriesOnScreen(i) && i < this.symbolsPerReel) i++;
      this.extraTurns[0] = i;
    } else if (reel === 1) {
      if (this.bet === 1) this.noBiasReel2Bet1();
      else if (this.bet === 2) this.noBiasReel2Bet2();
      else this.noBiasReel2Bet3();
    } else if (this.bet === 1) this.noBiasReel3Bet1();
    else if (this.bet === 2) this.noBiasReel3Bet2();
    else this.noBiasReel3Bet3();
  }

  /** El siete del otro color, o `null` si no es un siete. */
  private switchSevenColor(symbol: number): number | null {
    const { red7, blue7 } = this.rules.roles;
    if (symbol === red7) return blue7;
    if (symbol === blue7) return red7;
    return null;
  }

  /** ¿Se está amagando con tres sietes del mismo color? (IsBiasStraight7). */
  private straight7Teasing(): boolean {
    return (this.winnerRows[0] ?? 0) !== 0 && this.sevens === 'straight';
  }

  /** El segundo rodillo sin premio, apostando una (DecideStop_NoBias_Reel2_Bet1). */
  private noBiasReel2Bet1(): void {
    if (!this.straight7Teasing()) return;
    const other = this.switchSevenColor(this.sym(0, 2 - (this.extraTurns[0] ?? 0)));
    if (other === null) return;
    for (let i = 0; i <= this.rules.maxExtraTurns; i++) {
      if (other === this.sym(1, 2 - i)) {
        this.winnerRows[1] = 2;
        this.extraTurns[1] = i;
        break;
      }
    }
  }

  /** El segundo rodillo sin premio, apostando dos (DecideStop_NoBias_Reel2_Bet2). */
  private noBiasReel2Bet2(): void {
    if (!this.straight7Teasing()) return;
    const row = this.winnerRows[0] ?? 0;
    const other = this.switchSevenColor(this.sym(0, row - (this.extraTurns[0] ?? 0)));
    if (other === null) return;
    for (let i = 0; i <= this.rules.maxExtraTurns; i++) {
      if (other === this.sym(1, row - i)) {
        this.winnerRows[1] = row;
        this.extraTurns[1] = i;
        break;
      }
    }
  }

  /** El segundo rodillo sin premio, apostando tres (DecideStop_NoBias_Reel2_Bet3). */
  private noBiasReel2Bet3(): void {
    if (!this.straight7Teasing()) return;
    const row0 = this.winnerRows[0] ?? 0;
    if (row0 === 2) {
      this.noBiasReel2Bet2();
      return;
    }
    const other = this.switchSevenColor(this.sym(0, row0 - (this.extraTurns[0] ?? 0)));
    if (other === null) return;
    let j = row0 === 3 ? 3 : 2;
    for (let i = 0; i < 2; i++, j--) {
      if (other === this.sym(1, j)) {
        this.winnerRows[1] = j;
        this.extraTurns[1] = 0;
        return;
      }
    }
    for (j = 1; j <= this.rules.maxExtraTurns; j++) {
      if (other === this.sym(1, row0 - j)) {
        if (row0 === 1) {
          if (j <= 2) {
            this.winnerRows[1] = 2;
            this.extraTurns[1] = j + 1;
          } else {
            this.winnerRows[1] = 1;
            this.extraTurns[1] = j;
          }
        } else if (j <= 2) {
          this.winnerRows[1] = 3;
          this.extraTurns[1] = j;
        } else {
          this.winnerRows[1] = 2;
          this.extraTurns[1] = j - 1;
        }
        return;
      }
    }
  }

  /** ¿Son dos sietes de distinto color? */
  private mismatched77(a: number, b: number): boolean {
    const { red7, blue7 } = this.rules.roles;
    return (a === red7 && b === blue7) || (a === blue7 && b === red7);
  }

  /** ¿Son siete, siete y siete con el tercero de otro color? */
  private mismatched777(a: number, b: number, c: number): boolean {
    const { red7, blue7 } = this.rules.roles;
    return (a === red7 && b === blue7 && c === red7) || (a === blue7 && b === red7 && c === blue7);
  }

  /** Ni premio ni 7 de colores cruzados en la línea. */
  private neitherMatchNor7Mismatch(a: number, b: number, c: number): boolean {
    const { red7, blue7 } = this.rules.roles;
    if (this.mismatched777(a, b, c)) return false;
    if ((a === red7 && b === red7 && c === blue7) || (a === blue7 && b === blue7 && c === red7)) return false;
    return !(a === b && a === c);
  }

  /** El tercer rodillo sin premio, apostando una (DecideStop_NoBias_Reel3_Bet1). */
  private noBiasReel3Bet1(): void {
    const { red7, blue7 } = this.rules.roles;
    let i = 0;
    const s1 = this.sym(0, 2 - (this.extraTurns[0] ?? 0));
    const s2 = this.sym(1, 2 - (this.extraTurns[1] ?? 0));
    const n = this.symbolsPerReel;
    if (s1 === s2) {
      for (;;) {
        const s3 = this.sym(2, 2 - i);
        if (!(s1 === s3 || (s1 === red7 && s3 === blue7) || (s1 === blue7 && s3 === red7)) || i > n) break;
        i++;
      }
    } else if (this.mismatched77(s1, s2)) {
      if (this.sevens === 'straight') {
        for (let k = 0; k <= this.rules.maxExtraTurns; k++) {
          if (s1 === this.sym(2, 2 - k)) {
            this.extraTurns[2] = k;
            return;
          }
        }
      }
      i = 0;
      while (s1 === this.sym(2, 2 - i) && i <= n) i++;
    }
    this.extraTurns[2] = i;
  }

  /** El tercer rodillo sin premio, apostando dos (DecideStop_NoBias_Reel3_Bet2). */
  private noBiasReel3Bet2(): void {
    let extra = 0;
    const straight = this.sevens === 'straight';
    const w0 = this.winnerRows[0] ?? 0;
    const w1 = this.winnerRows[1] ?? 0;
    if (w1 !== 0 && w0 === w1 && straight) {
      const s1 = this.sym(0, w0 - (this.extraTurns[0] ?? 0));
      const s2 = this.sym(1, w1 - (this.extraTurns[1] ?? 0));
      if (this.mismatched77(s1, s2)) {
        for (let i = 0; i <= this.rules.maxExtraTurns; i++) {
          if (s1 === this.sym(2, w1 - i)) {
            extra = i;
            break;
          }
        }
      }
    }
    for (let guard = 0; guard <= this.symbolsPerReel * 2; guard++) {
      let matched = false;
      for (const row of SYMBOL_ROWS) {
        const s1 = this.sym(0, row - (this.extraTurns[0] ?? 0));
        const s2 = this.sym(1, row - (this.extraTurns[1] ?? 0));
        const s3 = this.sym(2, row - extra);
        if (!this.neitherMatchNor7Mismatch(s1, s2, s3) && !(this.mismatched777(s1, s2, s3) && straight)) {
          matched = true;
          break;
        }
      }
      if (!matched) break;
      extra++;
    }
    this.extraTurns[2] = extra;
  }

  /** El tercer rodillo sin premio, apostando tres: tampoco en las diagonales (DecideStop_NoBias_Reel3_Bet3). */
  private noBiasReel3Bet3(): void {
    this.noBiasReel3Bet2();
    const straight = this.sevens === 'straight';
    const w0 = this.winnerRows[0] ?? 0;
    const w1 = this.winnerRows[1] ?? 0;
    if (w1 !== 0 && w0 !== w1 && straight) {
      const s1 = this.sym(0, w0 - (this.extraTurns[0] ?? 0));
      const s2 = this.sym(1, w1 - (this.extraTurns[1] ?? 0));
      if (this.mismatched77(s1, s2)) {
        const row = w0 === 1 ? 3 : 1;
        for (let i = 0; i <= this.rules.maxExtraTurns; i++) {
          if (s1 === this.sym(2, row - ((this.extraTurns[2] ?? 0) + i))) {
            this.extraTurns[2] = (this.extraTurns[2] ?? 0) + i;
            break;
          }
        }
      }
    }
    for (const [r0, r2] of [[1, 3], [3, 1]] as const) {
      for (let guard = 0; guard <= this.symbolsPerReel * 2; guard++) {
        const s1 = this.sym(0, r0 - (this.extraTurns[0] ?? 0));
        const s2 = this.sym(1, 2 - (this.extraTurns[1] ?? 0));
        const s3 = this.sym(2, r2 - (this.extraTurns[2] ?? 0));
        if (this.neitherMatchNor7Mismatch(s1, s2, s3) || (this.mismatched777(s1, s2, s3) && straight)) break;
        this.extraTurns[2] = (this.extraTurns[2] ?? 0) + 1;
      }
    }
  }
}
