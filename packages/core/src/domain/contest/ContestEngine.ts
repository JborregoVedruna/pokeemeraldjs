/**
 * Reglas de los concursos (contest.c y contest_effect.c) sin gráficos: la primera ronda por condición, las cinco
 * rondas de actuaciones con sus 48 efectos, los combos, la interferencia, los nervios, el público, el orden de turno
 * y la clasificación final. Cada actuación devuelve la lista de lo que pasa, en el orden de Task_DoAppeals, para que
 * la escena lo pinte (mensajes, corazones, estrellas, símbolos del juez y público).
 */

export const CONTESTANT_COUNT = 4;
export const CONTEST_NUM_APPEALS = 5;
export const CONTEST_LAST_APPEAL = CONTEST_NUM_APPEALS - 1;
const NONE = 0xff;

export type ContestCategory = 'cool' | 'beauty' | 'cute' | 'smart' | 'tough';
export const CONTEST_CATEGORIES: readonly ContestCategory[] = ['cool', 'beauty', 'cute', 'smart', 'tough'];

/** Lo que el concurso necesita de un movimiento (datos de moves.json). */
export interface ContestMoveInfo {
  readonly category: ContestCategory;
  readonly effect: string;
  readonly comboStarter: string | null;
  readonly comboMoves: readonly string[];
}
/** gContestEffects: tipo, atractivo, interferencia y la función del efecto. */
export interface ContestEffectInfo {
  readonly type: string;
  readonly appeal: number;
  readonly jam: number;
  readonly fn: string;
}

export interface Contestant {
  readonly nickname: string;
  readonly trainerName: string;
  readonly species: string;
  /** Hasta 4 movimientos (ids). */
  readonly moves: readonly string[];
  readonly cool: number;
  readonly beauty: number;
  readonly cute: number;
  readonly smart: number;
  readonly tough: number;
  readonly sheen: number;
  readonly aiFlags: readonly string[];
  readonly isPlayer: boolean;
}

/** struct ContestantStatus. */
export interface ContestantStatus {
  appeal: number;
  baseAppeal: number;
  pointTotal: number;
  currMove: string | null;
  prevMove: string | null;
  moveCategory: ContestCategory | null;
  ranking: number;
  moveRepeatCount: number;
  jam: number;
  jamReduction: number;
  jamSafetyCount: number;
  immune: boolean;
  resistant: boolean;
  moreEasilyStartled: boolean;
  nervous: boolean;
  numTurnsSkipped: number;
  noMoreTurns: boolean;
  turnSkipped: boolean;
  exploded: boolean;
  repeatedMove: boolean;
  repeatedPrevMove: boolean;
  usedRepeatableMove: boolean;
  hasJudgesAttention: boolean;
  judgesAttentionWasRemoved: boolean;
  condition: number;
  conditionMod: 'none' | 'gain' | 'lose';
  appealTripleCondition: boolean;
  completedCombo: boolean;
  usedComboMove: boolean;
  comboAppealBonus: number;
  completedComboFlag: boolean;
  repeatJam: number;
  nextTurnOrder: number;
  turnOrderMod: number;
  turnOrderModAction: number;
  overrideCategoryExcitementMod: boolean;
  effectStringId: string | null;
  effectStringId2: string | null;
  attentionLevel: number;
}

/** El estado de un concursante antes de su primer turno. */
const freshStatus = (): ContestantStatus => ({
  appeal: 0, baseAppeal: 0, pointTotal: 0, currMove: null, prevMove: null, moveCategory: null, ranking: 0, moveRepeatCount: 0,
  jam: 0, jamReduction: 0, jamSafetyCount: 0, immune: false, resistant: false, moreEasilyStartled: false, nervous: false,
  numTurnsSkipped: 0, noMoreTurns: false, turnSkipped: false, exploded: false, repeatedMove: false, repeatedPrevMove: false,
  usedRepeatableMove: false, hasJudgesAttention: false, judgesAttentionWasRemoved: false, condition: 0, conditionMod: 'none',
  appealTripleCondition: false, completedCombo: false, usedComboMove: false, comboAppealBonus: 0, completedComboFlag: false,
  repeatJam: 0, nextTurnOrder: NONE, turnOrderMod: 0, turnOrderModAction: 0, overrideCategoryExcitementMod: false,
  effectStringId: null, effectStringId2: null, attentionLevel: 0,
});

/** Lo que pasa durante una actuación, en el orden de Task_DoAppeals. */
export type AppealEvent =
  /** gText_MonWasWatchingOthers: no puede actuar este turno. */
  | { readonly kind: 'watching'; readonly contestant: number }
  /** gText_MonAppealedWithMove y su animación. */
  | { readonly kind: 'appealed'; readonly contestant: number; readonly move: string }
  /** Un texto de sAppealResultTexts (CONTEST_STRING_*) con el mote, el movimiento y el rasgo negativo de la categoría. */
  | { readonly kind: 'result_text'; readonly contestant: number; readonly stringId: string }
  /** DoJudgeSpeechBubble: 'first', 'last', 'question', 'star', 'combo', 'repeat'. */
  | { readonly kind: 'judge'; readonly symbol: 'first' | 'last' | 'question' | 'star' | 'combo1' | 'combo2' | 'combo3' | 'expectant' | 'repeat' }
  /** UpdateAppealHearts: corazones desde `from` sumando `delta` (negativo: interferencia). */
  | { readonly kind: 'hearts'; readonly contestant: number; readonly from: number; readonly delta: number }
  /** Las estrellas de condición (eContestantStatus.condition / 10). */
  | { readonly kind: 'stars'; readonly contestant: number; readonly stars: number }
  /** gText_MonCantAppealNextTurn. */
  | { readonly kind: 'cant_appeal_next'; readonly contestant: number }
  /** Combo: gText_AppealComboWentOverWell…, o gText_JudgeLookedAtMonExpectantly al empezar uno. */
  | { readonly kind: 'combo'; readonly contestant: number; readonly completed: boolean }
  /** gText_RepeatedAppeal. */
  | { readonly kind: 'repeated'; readonly contestant: number }
  /** El público: -1 no le gustó, +1 le gustó, 'full' se volvió loco (con el bonus). */
  | { readonly kind: 'crowd'; readonly contestant: number; readonly change: number; readonly applause: number; readonly overrideMove: boolean; readonly bonus: number }
  /** gText_CrowdContinuesToWatchMon y gText_MonsMoveIsIgnored. */
  | { readonly kind: 'crowd_frozen'; readonly contestant: number; readonly freezer: number }
  /** gText_MonWasTooNervousToMove. */
  | { readonly kind: 'too_nervous'; readonly contestant: number };

/** sContestExcitementTable: la misma categoría +1, las vecinas 0, las otras -1. */
export const moveExcitement = (contestCategory: ContestCategory, moveCategory: ContestCategory | null): number => {
  if (!moveCategory) return 0;
  const a = CONTEST_CATEGORIES.indexOf(contestCategory);
  const b = CONTEST_CATEGORIES.indexOf(moveCategory);
  const d = (b - a + 5) % 5;
  return d === 0 ? 1 : d === 1 || d === 4 ? 0 : -1;
};

/** CalculateContestantRound1Points: la condición de la categoría y la mitad de las dos vecinas y el brillo. */
export const round1Points = (c: Contestant, category: ContestCategory): number => {
  const pick: Record<ContestCategory, [number, number, number]> = {
    cool: [c.cool, c.tough, c.beauty],
    beauty: [c.beauty, c.cool, c.cute],
    cute: [c.cute, c.beauty, c.smart],
    smart: [c.smart, c.cute, c.tough],
    tough: [c.tough, c.smart, c.cool],
  };
  const [main, sub1, sub2] = pick[category];
  return main + Math.floor((sub1 + sub2 + c.sheen) / 2);
};

export interface ContestRandom {
  /** Random(): 0..65535. */
  nextInt(maxExclusive: number): number;
}

/** Datos del concurso: los movimientos y los efectos. */
export interface ContestData {
  readonly move: (id: string) => ContestMoveInfo | undefined;
  readonly effect: (id: string) => ContestEffectInfo | undefined;
}

/**
 * La ronda de actuaciones de un concurso (contest.c): turnos, puntos, nervios, combos, público y los efectos de cada
 * movimiento.
 */
export class ContestGame {
  readonly status: ContestantStatus[] = Array.from({ length: CONTESTANT_COUNT }, freshStatus);
  /** gContestantTurnOrder: el turno de cada participante. */
  turnOrder: number[] = [0, 1, 2, 3];
  readonly round1: number[];
  appealNumber = 0;
  applauseLevel = 0;
  readonly excitement = { frozen: false, freezer: 0, moveExcitement: 0, excitementAppealBonus: 0 };
  /** eContestAppealResults. */
  private readonly results = { turnOrder: [0, 1, 2, 3], jamQueue: [NONE] as number[], jam: 0, jam2: 0, contestant: 0, unnerved: [0, 0, 0, 0] };
  readonly moveHistory: (string | null)[][] = [];
  readonly excitementHistory: number[][] = [];
  /** gContestMonAppealPointTotals tras la última ronda. */
  appealTotals: number[] = [0, 0, 0, 0];

  constructor(
    readonly category: ContestCategory,
    readonly contestants: readonly Contestant[],
    private readonly data: ContestData,
    private readonly random: ContestRandom,
  ) {
    this.round1 = contestants.map((c) => round1Points(c, category));
    this.sortContestants(false);
    this.results.turnOrder = [...this.turnOrder];
  }

  /** Un número al azar de 16 bits (Random). */
  private rand(): number {
    return this.random.nextInt(65536);
  }

  /** Los datos de concurso de un movimiento. */
  private info(move: string | null): ContestMoveInfo | undefined {
    return move ? this.data.move(move) : undefined;
  }

  /** El efecto de concurso de un movimiento. */
  private effectOf(move: string | null): ContestEffectInfo | undefined {
    const m = this.info(move);
    return m ? this.data.effect(m.effect) : undefined;
  }

  /** Para la IA: el turno (eContestAppealResults.turnOrder) de un participante y los datos de un movimiento. */
  appealTurnOf(i: number): number {
    return this.results.turnOrder[i] ?? 0;
  }
  /** Los datos de concurso de un movimiento (tipo de actuación, efecto y combos). */
  moveInfo(move: string | null): ContestMoveInfo | undefined {
    return this.info(move);
  }
  /** El efecto de concurso de un movimiento: corazones, nervios que mete y clase de efecto. */
  moveEffect(move: string | null): ContestEffectInfo | undefined {
    return this.effectOf(move);
  }
  /** IsContestantAllowedToCombo. */
  canCombo(i: number): boolean {
    return this.allowedToCombo(i);
  }

  /** ¿Puede actuar este turno? No, si se lo salta o ya no le quedan (Contest_IsMonsTurnDisabled). */
  canUseTurn(i: number): boolean {
    const s = this.status[i]!;
    return s.numTurnsSkipped === 0 && !s.noMoreTurns;
  }

  /** AreMovesContestCombo. */
  isCombo(last: string | null, next: string | null): boolean {
    const starter = this.info(last)?.comboStarter;
    if (!starter) return false;
    return (this.info(next)?.comboMoves ?? []).includes(starter);
  }

  /** ¿Puede hacer un combo? No, si repite movimiento o está nervioso (AreMovesContestCombo). */
  private allowedToCombo(i: number): boolean {
    const s = this.status[i]!;
    return !s.repeatedMove && !s.nervous;
  }

  /** GetAllChosenMoves: el del jugador y los de la IA (o ninguno si no puede actuar). */
  setChosenMoves(moves: readonly (string | null)[]): void {
    for (let i = 0; i < CONTESTANT_COUNT; i++) this.status[i]!.currMove = this.canUseTurn(i) ? (moves[i] ?? null) : null;
  }

  /** El participante que actúa en el turno `turn` (eContestAppealResults.turnOrder). */
  contestantAt(turn: number): number {
    return this.results.turnOrder.indexOf(turn);
  }

  /** Task_DoAppeals para el participante de ese turno: lo que pasa, en orden. */
  doAppeal(turn: number): AppealEvent[] {
    const events: AppealEvent[] = [];
    const c = this.contestantAt(turn);
    const s = this.status[c]!;
    this.calculateAppealMoveImpact(c);
    if (s.numTurnsSkipped !== 0 || s.noMoreTurns) {
      events.push({ kind: 'watching', contestant: c });
      return events;
    }
    if (s.nervous) {
      if (s.hasJudgesAttention) s.hasJudgesAttention = false;
      events.push({ kind: 'too_nervous', contestant: c });
      return events;
    }
    events.push({ kind: 'appealed', contestant: c, move: s.currMove ?? '' });
    // APPEALSTATE_TRY_PRINT_MOVE_RESULT.
    if (s.effectStringId) {
      events.push({ kind: 'result_text', contestant: c, stringId: s.effectStringId });
      s.effectStringId = null;
    } else if (s.effectStringId2 && !this.status.some((o, i) => i !== c && o.effectStringId)) {
      events.push({ kind: 'result_text', contestant: c, stringId: s.effectStringId2 });
      s.effectStringId2 = null;
    }
    if (s.turnOrderModAction === 1) events.push({ kind: 'judge', symbol: 'first' });
    else if (s.turnOrderModAction === 2) events.push({ kind: 'judge', symbol: 'last' });
    else if (s.turnOrderModAction === 3) events.push({ kind: 'judge', symbol: 'question' });
    events.push({ kind: 'hearts', contestant: c, from: 0, delta: s.appeal });
    if (s.conditionMod === 'gain') events.push({ kind: 'judge', symbol: 'star' });
    events.push({ kind: 'stars', contestant: c, stars: Math.floor(s.condition / 10) });
    // APPEALSTATE_UPDATE_OPPONENT: cada uno de los demás, en orden de turno, con su texto, corazones y estrellas.
    for (let t = 0; t < CONTESTANT_COUNT; t++) {
      const j = this.turnOrder.indexOf(t);
      const o = this.status[j];
      if (j === c || !o?.effectStringId) continue;
      events.push({ kind: 'result_text', contestant: j, stringId: o.effectStringId });
      o.effectStringId = null;
      events.push({ kind: 'hearts', contestant: j, from: o.appeal + o.jam, delta: -o.jam });
      events.push({ kind: 'stars', contestant: j, stars: Math.floor(o.condition / 10) });
      o.judgesAttentionWasRemoved = false;
    }
    if (s.numTurnsSkipped !== 0 || s.turnSkipped) events.push({ kind: 'cant_appeal_next', contestant: c });
    if (s.usedComboMove) {
      if (s.completedCombo) events.push({ kind: 'combo', contestant: c, completed: true }, { kind: 'judge', symbol: 'combo1' });
      else events.push({ kind: 'combo', contestant: c, completed: false }, { kind: 'judge', symbol: 'expectant' });
      if (!s.hasJudgesAttention && s.completedCombo) {
        events.push({ kind: 'hearts', contestant: c, from: s.appeal, delta: s.comboAppealBonus });
        s.appeal += s.comboAppealBonus;
      }
    }
    if (s.repeatedMove) {
      events.push({ kind: 'repeated', contestant: c }, { kind: 'judge', symbol: 'repeat' });
      events.push({ kind: 'hearts', contestant: c, from: s.appeal, delta: -s.repeatJam });
      s.appeal -= s.repeatJam;
    }
    // APPEALSTATE_UPDATE_CROWD.
    if (this.excitement.frozen && c !== this.excitement.freezer) {
      events.push({ kind: 'crowd_frozen', contestant: c, freezer: this.excitement.freezer });
    } else {
      let change = this.excitement.moveExcitement;
      if (s.overrideCategoryExcitementMod) change = 1;
      if (change > 0 && s.repeatedMove) change = 0;
      this.applauseLevel = Math.max(0, this.applauseLevel + change);
      if (change !== 0) {
        const bonus = change > 0 ? this.excitement.excitementAppealBonus : 0;
        events.push({ kind: 'crowd', contestant: c, change, applause: this.applauseLevel, overrideMove: s.overrideCategoryExcitementMod, bonus });
        if (change > 0) {
          events.push({ kind: 'hearts', contestant: c, from: s.appeal, delta: bonus });
          s.appeal += bonus;
        }
      }
    }
    if (this.applauseLevel > 4) this.applauseLevel = 0;
    return events;
  }

  /** Task_FinishRoundOfAppeals: puntos, clasificación, atención y el orden del turno siguiente. */
  finishRound(): void {
    this.rankContestants();
    this.setAttentionLevels();
  }

  /** SetContestantStatusesForNextRound y la siguiente ronda (true si quedan). */
  nextRound(): boolean {
    for (const s of this.status) {
      s.appeal = 0;
      s.baseAppeal = 0;
      s.jamSafetyCount = 0;
      if (s.numTurnsSkipped > 0) s.numTurnsSkipped--;
      s.jam = 0;
      s.resistant = false;
      s.jamReduction = 0;
      s.immune = false;
      s.moreEasilyStartled = false;
      s.usedRepeatableMove = false;
      s.nervous = false;
      s.effectStringId = null;
      s.effectStringId2 = null;
      s.conditionMod = 'none';
      s.repeatedPrevMove = s.repeatedMove;
      s.repeatedMove = false;
      s.turnOrderModAction = 0;
      s.appealTripleCondition = false;
      if (s.turnSkipped) {
        s.numTurnsSkipped = 1;
        s.turnSkipped = false;
      }
      if (s.exploded) {
        s.noMoreTurns = true;
        s.exploded = false;
      }
      s.overrideCategoryExcitementMod = false;
    }
    this.moveHistory[this.appealNumber] = this.status.map((s) => s.currMove);
    this.excitementHistory[this.appealNumber] = this.status.map((s) => moveExcitement(this.category, this.info(s.currMove)?.category ?? null));
    for (const s of this.status) {
      s.prevMove = s.currMove;
      s.currMove = null;
    }
    this.excitement.frozen = false;
    this.appealNumber++;
    if (this.appealNumber === CONTEST_NUM_APPEALS) {
      this.appealTotals = this.status.map((s) => s.pointTotal);
      return false;
    }
    return true;
  }

  /**
   * CalculateFinalScores + DetermineFinalStandings: total = primera ronda + actuaciones × 2; empates por la primera
   * ronda y luego al azar. Devuelve el puesto (0 = primero) de cada participante.
   */
  finalStandings(): { readonly total: readonly number[]; readonly round2: readonly number[]; readonly place: readonly number[] } {
    const round2 = this.appealTotals.map((p) => p * 2);
    const total = round2.map((p, i) => p + (this.round1[i] ?? 0));
    const random = this.uniqueRandoms();
    const st = [0, 1, 2, 3].map((i) => ({ total: total[i]!, round1: this.round1[i]!, random: random[i]!, contestant: i }));
    const higher = (a: (typeof st)[number], b: (typeof st)[number]): boolean =>
      a.total < b.total || (a.total === b.total && (a.round1 < b.round1 || (a.round1 === b.round1 && a.random < b.random)));
    for (let i = 0; i < CONTESTANT_COUNT - 1; i++) {
      for (let j = CONTESTANT_COUNT - 1; j > i; j--) {
        if (higher(st[j - 1]!, st[j]!)) [st[j - 1], st[j]] = [st[j]!, st[j - 1]!];
      }
    }
    const place = [0, 0, 0, 0];
    st.forEach((s, i) => (place[s.contestant] = i));
    return { total, round2, place };
  }

  /** Un número al azar distinto para cada concursante, para deshacer los empates del orden. */
  private uniqueRandoms(): number[] {
    const out: number[] = [];
    while (out.length < CONTESTANT_COUNT) {
      const r = this.rand();
      if (!out.includes(r)) out.push(r);
    }
    return out;
  }

  /** SortContestants. */
  private sortContestants(useRanking: boolean): void {
    const random = this.uniqueRandoms();
    if (!useRanking) {
      const order: number[] = [];
      for (let i = 0; i < CONTESTANT_COUNT; i++) {
        order[i] = i;
        let v = 0;
        for (; v < i; v++) {
          const o = order[v]!;
          if (this.round1[o]! < this.round1[i]! || (this.round1[o] === this.round1[i] && random[o]! < random[i]!)) {
            for (let j = i; j > v; j--) order[j] = order[j - 1]!;
            order[v] = i;
            break;
          }
        }
        if (v === i) order[i] = i;
      }
      order.forEach((contestant, turn) => (this.turnOrder[contestant] = turn));
      return;
    }
    const scratch = [NONE, NONE, NONE, NONE];
    for (let i = 0; i < CONTESTANT_COUNT; i++) {
      let j = this.status[i]!.ranking;
      while (scratch[j] !== NONE) j++;
      scratch[j] = i;
      this.turnOrder[i] = j;
    }
    for (let i = 0; i < CONTESTANT_COUNT - 1; i++) {
      for (let v = CONTESTANT_COUNT - 1; v > i; v--) {
        if (this.status[v - 1]!.ranking === this.status[v]!.ranking && this.turnOrder[v - 1]! < this.turnOrder[v]! && random[v - 1]! < random[v]!) {
          [this.turnOrder[v], this.turnOrder[v - 1]] = [this.turnOrder[v - 1]!, this.turnOrder[v]!];
        }
      }
    }
  }

  /** RankContestants: suma la actuación y ordena (los empatados comparten puesto). */
  private rankContestants(): void {
    const arr = this.status.map((s) => (s.pointTotal += s.appeal));
    arr.sort((a, b) => b - a);
    for (const s of this.status) s.ranking = arr.indexOf(s.pointTotal);
    this.sortContestants(true);
    this.applyNextTurnOrder();
  }

  /** SetAttentionLevels: cuánto llamó la atención (para sRoundResultTexts). */
  private setAttentionLevels(): void {
    for (const s of this.status) {
      s.attentionLevel = s.currMove === null ? 5 : s.appeal <= 0 ? 0 : s.appeal < 30 ? 1 : s.appeal < 60 ? 2 : s.appeal < 80 ? 3 : 4;
    }
  }

  /** ApplyNextTurnOrder: los turnos fijados por los efectos y el resto por el orden de ahora. */
  private applyNextTurnOrder(): void {
    const next = [...this.turnOrder];
    const ordered = [false, false, false, false];
    for (let i = 0; i < CONTESTANT_COUNT; i++) {
      let j = 0;
      for (; j < CONTESTANT_COUNT; j++) {
        if (this.status[j]!.nextTurnOrder === i) {
          next[j] = i;
          ordered[j] = true;
          break;
        }
      }
      if (j === CONTESTANT_COUNT) {
        let pick = 0;
        for (j = 0; j < CONTESTANT_COUNT; j++) {
          if (!ordered[j] && this.status[j]!.nextTurnOrder === NONE) {
            pick = j;
            j++;
            break;
          }
        }
        for (; j < CONTESTANT_COUNT; j++) {
          if (!ordered[j] && this.status[j]!.nextTurnOrder === NONE && this.turnOrder[pick]! > this.turnOrder[j]!) pick = j;
        }
        next[pick] = i;
        ordered[pick] = true;
      }
    }
    for (let i = 0; i < CONTESTANT_COUNT; i++) {
      this.results.turnOrder[i] = next[i]!;
      this.status[i]!.nextTurnOrder = NONE;
      this.status[i]!.turnOrderMod = 0;
      this.turnOrder[i] = next[i]!;
    }
  }

  /** CalculateAppealMoveImpact. */
  private calculateAppealMoveImpact(c: number): void {
    const s = this.status[c]!;
    s.appeal = 0;
    s.baseAppeal = 0;
    if (!this.canUseTurn(c)) return;
    const move = s.currMove;
    const effect = this.effectOf(move);
    s.moveCategory = this.info(move)?.category ?? null;
    if (move !== null && move === s.prevMove) {
      s.repeatedMove = true;
      s.moveRepeatCount++;
    } else s.moveRepeatCount = 0;
    s.baseAppeal = effect?.appeal ?? 0;
    s.appeal = s.baseAppeal;
    this.results.jam = effect?.jam ?? 0;
    this.results.jam2 = this.results.jam;
    this.results.contestant = c;
    for (let i = 0; i < CONTESTANT_COUNT; i++) {
      this.status[i]!.jam = 0;
      this.results.unnerved[i] = 0;
    }
    if (s.hasJudgesAttention && !this.isCombo(s.prevMove, s.currMove)) s.hasJudgesAttention = false;
    this.runEffect(effect?.fn ?? 'HighlyAppealing');
    if (s.conditionMod === 'gain') s.appeal += s.condition - 10;
    else if (s.appealTripleCondition) s.appeal += s.condition * 3;
    else s.appeal += s.condition;
    s.completedCombo = false;
    s.usedComboMove = false;
    if (this.allowedToCombo(c)) {
      const completed = this.isCombo(s.prevMove, s.currMove);
      if (completed && s.hasJudgesAttention) {
        s.completedCombo = true;
        s.usedComboMove = true;
        s.hasJudgesAttention = false;
        s.comboAppealBonus = s.baseAppeal;
        s.completedComboFlag = true;
      } else if (this.info(s.currMove)?.comboStarter) {
        s.hasJudgesAttention = true;
        s.usedComboMove = true;
      } else s.hasJudgesAttention = false;
    }
    if (s.repeatedMove) s.repeatJam = (s.moveRepeatCount + 1) * 10;
    if (s.nervous) {
      s.hasJudgesAttention = false;
      s.appeal = 0;
      s.baseAppeal = 0;
    }
    this.excitement.moveExcitement = moveExcitement(this.category, this.info(s.currMove)?.category ?? null);
    if (s.overrideCategoryExcitementMod) this.excitement.moveExcitement = 1;
    this.excitement.excitementAppealBonus = this.excitement.moveExcitement > 0 ? (this.applauseLevel + this.excitement.moveExcitement > 4 ? 60 : 10) : 0;
    // El objetivo de Transformación / Imitación es otro participante al azar (solo para la animación).
    this.rand();
  }

  // ---------------------------------------------------------------- efectos (contest_effect.c)

  /** Apunta el mensaje que saldrá por el efecto en ese concursante (SetContestantEffectStringID). */
  private setString(i: number, id: string): void {
    this.status[i]!.effectStringId = id;
  }
  /** Apunta su segundo mensaje (SetContestantEffectStringID2). */
  private setString2(i: number, id: string): void {
    this.status[i]!.effectStringId2 = id;
  }
  /** El concursante que está actuando. */
  private get me(): number {
    return this.results.contestant;
  }
  /** En qué lugar del turno actúa ese concursante. */
  private turnOf(i: number): number {
    return this.results.turnOrder[i]!;
  }

  /** Aplica el efecto de concurso del movimiento de quien actúa (gContestEffectFuncs). */
  private runEffect(fn: string): void {
    const R = this.results;
    const me = this.me;
    const S = this.status;
    const myTurn = this.turnOf(me);
    const before = (i: number): boolean => myTurn > this.turnOf(i);
    switch (fn) {
      case 'HighlyAppealing':
      case 'MakeScramblingTurnOrderEasier':
        return;
      case 'UserMoreEasilyStartled':
        S[me]!.moreEasilyStartled = true;
        return this.setString(me, 'CONTEST_STRING_MORE_CONSCIOUS');
      case 'GreatAppealButNoMoreMoves':
        S[me]!.exploded = true;
        return this.setString(me, 'CONTEST_STRING_NO_APPEAL');
      case 'RepetitionNotBoring':
        S[me]!.usedRepeatableMove = true;
        S[me]!.repeatedMove = false;
        S[me]!.moveRepeatCount = 0;
        return;
      case 'AvoidStartleOnce':
        S[me]!.jamSafetyCount = 1;
        return this.setString(me, 'CONTEST_STRING_SETTLE_DOWN');
      case 'AvoidStartle':
        S[me]!.immune = true;
        return this.setString(me, 'CONTEST_STRING_OBLIVIOUS_TO_OTHERS');
      case 'AvoidStartleSlightly':
        S[me]!.jamReduction = 20;
        return this.setString(me, 'CONTEST_STRING_LESS_AWARE');
      case 'UserLessEasilyStartled':
        S[me]!.resistant = true;
        return this.setString(me, 'CONTEST_STRING_STOPPED_CARING');
      case 'StartleFrontMon':
        return this.startleFrontMon();
      case 'StartlePrevMons':
        return this.startlePrevMons();
      case 'StartlePrevMon2': {
        const r = this.rand() % 10;
        R.jam = r < 2 ? 20 : r < 8 ? 40 : 60;
        return this.startleFrontMon();
      }
      case 'StartlePrevMons2': {
        let n = 0;
        if (myTurn !== 0) {
          for (let i = 0; i < 4; i++) {
            if (!before(i)) continue;
            R.jamQueue = [i, NONE];
            const r = this.rand() % 10;
            R.jam = r === 0 ? 0 : r <= 2 ? 10 : r <= 4 ? 20 : r <= 6 ? 30 : r <= 8 ? 40 : 60;
            if (this.wasOpponentJammed()) n++;
          }
        }
        this.setString(me, 'CONTEST_STRING_STARTLE_ATTEMPT');
        if (n === 0) this.setString2(me, 'CONTEST_STRING_MESSED_UP2');
        return;
      }
      case 'ShiftJudgeAttention': {
        let hit = false;
        if (myTurn !== 0) {
          for (let i = 0; i < 4; i++) {
            if (before(i) && S[i]!.hasJudgesAttention && this.canUnnerve(i)) {
              S[i]!.hasJudgesAttention = false;
              S[i]!.judgesAttentionWasRemoved = true;
              this.setString(i, 'CONTEST_STRING_JUDGE_LOOK_AWAY2');
              hit = true;
            }
          }
        }
        this.setString(me, 'CONTEST_STRING_DAZZLE_ATTEMPT');
        if (!hit) this.setString2(me, 'CONTEST_STRING_MESSED_UP2');
        return;
      }
      case 'StartleMonWithJudgesAttention': {
        let n = 0;
        if (myTurn !== 0) {
          for (let i = 0; i < 4; i++) {
            if (!before(i)) continue;
            R.jam = S[i]!.hasJudgesAttention ? 50 : 10;
            R.jamQueue = [i, NONE];
            if (this.wasOpponentJammed()) n++;
          }
        }
        this.setString(me, 'CONTEST_STRING_STARTLE_ATTEMPT');
        if (n === 0) this.setString2(me, 'CONTEST_STRING_MESSED_UP2');
        return;
      }
      case 'JamsOthersButMissOneTurn':
        S[me]!.turnSkipped = true;
        this.startlePrevMons();
        return this.setString(me, 'CONTEST_STRING_STARTLE_ATTEMPT');
      case 'StartleMonsSameTypeAppeal':
        this.jamByCategory(this.info(S[me]!.currMove)?.category ?? null);
        return this.setString(me, 'CONTEST_STRING_STARTLE_ATTEMPT');
      case 'StartleMonsCoolAppeal':
      case 'StartleMonsBeautyAppeal':
      case 'StartleMonsCuteAppeal':
      case 'StartleMonsSmartAppeal':
      case 'StartleMonsToughAppeal':
        this.jamByCategory(fn.replace('StartleMons', '').replace('Appeal', '').toLowerCase() as ContestCategory);
        return this.setString(me, 'CONTEST_STRING_STARTLE_ATTEMPT');
      case 'MakeFollowingMonNervous': {
        let hit = false;
        if (myTurn !== 3) {
          for (let i = 0; i < 4; i++) {
            if (myTurn + 1 !== this.turnOf(i)) continue;
            if (this.canUnnerve(i)) {
              this.makeNervous(i);
              this.setString(i, 'CONTEST_STRING_NERVOUS');
            } else this.setString(i, 'CONTEST_STRING_UNAFFECTED');
            hit = true;
          }
        }
        this.setString(me, 'CONTEST_STRING_UNNERVE_ATTEMPT');
        if (!hit) this.setString2(me, 'CONTEST_STRING_MESSED_UP2');
        return;
      }
      case 'MakeFollowingMonsNervous': {
        const ids: number[] = [];
        for (let i = 0; i < 4; i++) if (myTurn < this.turnOf(i) && !S[i]!.nervous && this.canUseTurn(i)) ids.push(i);
        const odds = ids.length === 1 ? [60] : ids.length === 2 ? [30, 30] : ids.length === 3 ? [20, 20, 20] : [0, 0, 0, 0];
        const mod = S.map((s, i) => (s.hasJudgesAttention && this.allowedToCombo(i) ? (this.info(s.prevMove)?.comboStarter ? 10 : 0) : 0) - Math.floor(s.condition / 10) * 10);
        let n = 0;
        if (odds[0] !== 0) {
          ids.forEach((id, k) => {
            let unaffected = false;
            if (this.rand() % 100 < (odds[k] ?? 0) + (mod[id] ?? 0)) {
              if (this.canUnnerve(id)) {
                this.makeNervous(id);
                this.setString(id, 'CONTEST_STRING_NERVOUS');
                n++;
              } else unaffected = true;
            } else unaffected = true;
            if (unaffected) {
              this.setString(id, 'CONTEST_STRING_UNAFFECTED');
              n++;
            }
            R.unnerved[id] = 1;
          });
        }
        this.setString(me, 'CONTEST_STRING_UNNERVE_WAITING');
        if (n === 0) this.setString2(me, 'CONTEST_STRING_MESSED_UP2');
        return;
      }
      case 'WorsenConditionOfPrevMons': {
        let n = 0;
        for (let i = 0; i < 4; i++) {
          if (before(i) && S[i]!.condition > 0 && this.canUnnerve(i)) {
            S[i]!.condition = 0;
            S[i]!.conditionMod = 'lose';
            this.setString(i, 'CONTEST_STRING_REGAINED_FORM');
            n++;
          }
        }
        this.setString(me, 'CONTEST_STRING_TAUNT_WELL');
        if (n === 0) this.setString2(me, 'CONTEST_STRING_IGNORED');
        return;
      }
      case 'BadlyStartlesMonsInGoodCondition': {
        let n = 0;
        for (let i = 0; i < 4; i++) {
          if (!before(i)) continue;
          R.jam = S[i]!.condition > 0 ? 40 : 10;
          R.jamQueue = [i, NONE];
          if (this.wasOpponentJammed()) n++;
        }
        this.setString(me, 'CONTEST_STRING_JAM_WELL');
        if (n === 0) this.setString2(me, 'CONTEST_STRING_IGNORED');
        return;
      }
      case 'BetterIfFirst':
        if (this.turnOrder[me] === 0) {
          S[me]!.appeal += 2 * (this.effectOf(S[me]!.currMove)?.appeal ?? 0);
          this.setString(me, 'CONTEST_STRING_HUSTLE_STANDOUT');
        }
        return;
      case 'BetterIfLast':
        if (this.turnOrder[me] === 3) {
          S[me]!.appeal += 2 * (this.effectOf(S[me]!.currMove)?.appeal ?? 0);
          this.setString(me, 'CONTEST_STRING_WORK_HARD_UNNOTICED');
        }
        return;
      case 'AppealAsGoodAsPrevOnes': {
        let sum = 0;
        for (let i = 0; i < 4; i++) if (before(i)) sum += S[i]!.appeal;
        if (sum < 0) sum = 0;
        if (myTurn === 0 || sum === 0) this.setString(me, 'CONTEST_STRING_APPEAL_NOT_WELL');
        else {
          S[me]!.appeal += Math.trunc(sum / 2);
          this.setString(me, 'CONTEST_STRING_WORK_BEFORE');
        }
        S[me]!.appeal = roundTowardsZero(S[me]!.appeal);
        return;
      }
      case 'AppealAsGoodAsPrevOne': {
        let appeal = 0;
        if (myTurn !== 0) for (let i = 0; i < 4; i++) if (myTurn - 1 === this.turnOf(i)) appeal = S[i]!.appeal;
        if (myTurn === 0 || appeal <= 0) this.setString(me, 'CONTEST_STRING_APPEAL_NOT_WELL2');
        else {
          S[me]!.appeal += appeal;
          this.setString(me, 'CONTEST_STRING_WORK_PRECEDING');
        }
        return;
      }
      case 'BetterWhenLater':
        S[me]!.appeal = myTurn === 0 ? 10 : 20 * myTurn;
        return this.setString(me, ['CONTEST_STRING_APPEAL_NOT_SHOWN_WELL', 'CONTEST_STRING_APPEAL_SLIGHTLY_WELL', 'CONTEST_STRING_APPEAL_PRETTY_WELL'][myTurn] ?? 'CONTEST_STRING_APPEAL_EXCELLENTLY');
      case 'QualityDependsOnTiming': {
        const r = this.rand() % 10;
        const [appeal, id] = r < 3 ? [10, 'NOT_VERY_WELL'] : r < 6 ? [20, 'SLIGHTLY_WELL2'] : r < 8 ? [40, 'PRETTY_WELL2'] : r < 9 ? [60, 'VERY_WELL'] : [80, 'EXCELLENTLY2'];
        this.setString(me, `CONTEST_STRING_APPEAL_${id}`);
        S[me]!.appeal = appeal as number;
        return;
      }
      case 'BetterIfSameType': {
        if (myTurn === 0) return;
        let t = myTurn - 1;
        let j = 0;
        for (;;) {
          j = this.results.turnOrder.indexOf(t);
          const o = S[j]!;
          if (o.noMoreTurns || o.nervous || o.numTurnsSkipped) {
            if (--t < 0) return;
          } else break;
        }
        if (this.info(S[me]!.currMove)?.category === this.info(S[j]!.currMove)?.category) {
          S[me]!.appeal += (this.effectOf(S[me]!.currMove)?.appeal ?? 0) * 2;
          this.setString(me, 'CONTEST_STRING_SAME_TYPE_GOOD');
        }
        return;
      }
      case 'BetterIfDiffType':
        if (myTurn !== 0) {
          for (let i = 0; i < 4; i++) {
            if (myTurn - 1 === this.turnOf(i) && this.info(S[me]!.currMove)?.category !== this.info(S[i]!.currMove)?.category) {
              S[me]!.appeal += (this.effectOf(S[me]!.currMove)?.appeal ?? 0) * 2;
              this.setString(me, 'CONTEST_STRING_DIFF_TYPE_GOOD');
              break;
            }
          }
        }
        return;
      case 'AffectedByPrevAppeal':
        if (myTurn !== 0) {
          for (let i = 0; i < 4; i++) {
            if (myTurn - 1 !== this.turnOf(i)) continue;
            if (S[me]!.appeal > S[i]!.appeal) {
              S[me]!.appeal *= 2;
              this.setString(me, 'CONTEST_STRING_STOOD_OUT_AS_MUCH');
            } else if (S[me]!.appeal < S[i]!.appeal) {
              S[me]!.appeal = 0;
              this.setString(me, 'CONTEST_STRING_NOT_AS_WELL');
            }
          }
        }
        return;
      case 'ImproveConditionPreventNervousness':
        if (S[me]!.condition < 30) {
          S[me]!.condition += 10;
          S[me]!.conditionMod = 'gain';
          this.setString(me, 'CONTEST_STRING_CONDITION_ROSE');
        } else this.setString(me, 'CONTEST_STRING_NO_CONDITION_IMPROVE');
        return;
      case 'BetterWithGoodCondition':
        S[me]!.appealTripleCondition = true;
        return this.setString(me, S[me]!.condition !== 0 ? 'CONTEST_STRING_HOT_STATUS' : 'CONTEST_STRING_BAD_CONDITION_WEAK_APPEAL');
      case 'NextAppealEarlier':
      case 'NextAppealLater': {
        if (this.appealNumber === CONTEST_LAST_APPEAL) return;
        const earlier = fn === 'NextAppealEarlier';
        const order = S.map((s) => s.nextTurnOrder);
        order[me] = NONE;
        const range = earlier ? [0, 1, 2, 3] : [3, 2, 1, 0];
        for (const i of range) {
          let j = 0;
          for (; j < CONTESTANT_COUNT; j++) {
            if (j !== me && i === order[j] && order[j] === S[j]!.nextTurnOrder) {
              order[j] = order[j]! + (earlier ? 1 : -1);
              break;
            }
          }
          if (j === CONTESTANT_COUNT) break;
        }
        order[me] = earlier ? 0 : CONTESTANT_COUNT - 1;
        S[me]!.turnOrderMod = 1;
        S.forEach((s, i) => (s.nextTurnOrder = order[i]!));
        S[me]!.turnOrderModAction = earlier ? 1 : 2;
        return this.setString(me, earlier ? 'CONTEST_STRING_MOVE_UP_LINE' : 'CONTEST_STRING_MOVE_BACK_LINE');
      }
      case 'ScrambleNextTurnOrder': {
        if (this.appealNumber === CONTEST_LAST_APPEAL) return;
        const order = S.map((s) => s.nextTurnOrder);
        const unselected = [0, 1, 2, 3];
        for (let i = 0; i < CONTESTANT_COUNT; i++) {
          let r = this.rand() % (CONTESTANT_COUNT - i);
          for (let j = 0; j < CONTESTANT_COUNT; j++) {
            if (unselected[j] === NONE) continue;
            if (r === 0) {
              order[j] = i;
              unselected[j] = NONE;
              break;
            }
            r--;
          }
        }
        S.forEach((s, i) => {
          s.nextTurnOrder = order[i]!;
          s.turnOrderMod = 2;
        });
        S[me]!.turnOrderModAction = 3;
        return this.setString(me, 'CONTEST_STRING_SCRAMBLE_ORDER');
      }
      case 'ExciteAudienceInAnyContest':
        if (this.info(S[me]!.currMove)?.category !== this.category) S[me]!.overrideCategoryExcitementMod = true;
        return;
      case 'BadlyStartleMonsWithGoodAppeals': {
        let n = 0;
        for (let i = 0; i < 4; i++) {
          if (!before(i)) continue;
          R.jam = S[i]!.appeal > 0 ? roundUp(Math.trunc(S[i]!.appeal / 2)) : 10;
          R.jamQueue = [i, NONE];
          if (this.wasOpponentJammed()) n++;
        }
        if (n === 0) this.setString2(me, 'CONTEST_STRING_MESSED_UP2');
        return this.setString(me, 'CONTEST_STRING_STARTLE_ATTEMPT');
      }
      case 'BetterWhenAudienceExcited': {
        const table: [number, string][] = [[10, 'NOT_VERY_WELL'], [20, 'SLIGHTLY_WELL2'], [30, 'PRETTY_WELL2'], [50, 'VERY_WELL'], [60, 'EXCELLENTLY2']];
        const [appeal, id] = table[Math.min(4, this.applauseLevel)]!;
        S[me]!.appeal = appeal;
        return this.setString(me, `CONTEST_STRING_APPEAL_${id}`);
      }
      case 'DontExciteAudience':
        if (!this.excitement.frozen) {
          this.excitement.frozen = true;
          this.excitement.freezer = me;
          this.setString(me, 'CONTEST_STRING_ATTRACTED_ATTENTION');
        }
        return;
      default:
        return;
    }
  }

  /** Asusta al que ha actuado justo antes (ContestEffect_StartleFrontMon). */
  private startleFrontMon(): void {
    const me = this.me;
    let hit = false;
    const myTurn = this.turnOf(me);
    if (myTurn !== 0) {
      let i = 0;
      for (; i < CONTESTANT_COUNT; i++) if (myTurn - 1 === this.turnOf(i)) break;
      this.results.jamQueue = [i, NONE];
      hit = this.wasOpponentJammed();
    }
    if (!hit) this.setString2(me, 'CONTEST_STRING_MESSED_UP2');
    this.setString(me, 'CONTEST_STRING_STARTLE_ATTEMPT');
  }

  /** Asusta a todos los que han actuado antes en este turno (ContestEffect_StartlePrevMons). */
  private startlePrevMons(): void {
    const me = this.me;
    let hit = false;
    const myTurn = this.turnOf(me);
    if (myTurn !== 0) {
      this.results.jamQueue = [0, 1, 2, 3].filter((i) => myTurn > this.turnOf(i));
      this.results.jamQueue.push(NONE);
      hit = this.wasOpponentJammed();
    }
    if (!hit) this.setString2(me, 'CONTEST_STRING_MESSED_UP2');
    this.setString(me, 'CONTEST_STRING_STARTLE_ATTEMPT');
  }

  /** JamByMoveCategory: 40 a los de la categoría y 10 a los demás. */
  private jamByCategory(category: ContestCategory | null): void {
    const me = this.me;
    let n = 0;
    for (let i = 0; i < CONTESTANT_COUNT; i++) {
      if (!(this.turnOf(me) > this.turnOf(i))) continue;
      this.results.jam = category === (this.info(this.status[i]!.currMove)?.category ?? null) ? 40 : 10;
      this.results.jamQueue = [i, NONE];
      if (this.wasOpponentJammed()) n++;
    }
    if (n === 0) this.setString2(me, 'CONTEST_STRING_MESSED_UP2');
  }

  /** CanUnnerveContestant. */
  private canUnnerve(i: number): boolean {
    const s = this.status[i]!;
    this.results.unnerved[i] = 1;
    if (s.immune) {
      this.setString(i, 'CONTEST_STRING_AVOID_SEEING');
      return false;
    }
    if (s.jamSafetyCount !== 0) {
      s.jamSafetyCount--;
      this.setString(i, 'CONTEST_STRING_AVERT_GAZE');
      return false;
    }
    return !s.noMoreTurns && s.numTurnsSkipped === 0;
  }

  /** WasAtLeastOneOpponentJammed. */
  private wasOpponentJammed(): boolean {
    const buffer = [0, 0, 0, 0];
    for (const i of this.results.jamQueue) {
      if (i === NONE) break;
      if (!this.canUnnerve(i)) continue;
      const s = this.status[i]!;
      let jam = this.results.jam;
      if (s.moreEasilyStartled) jam *= 2;
      if (s.resistant) {
        jam = 10;
        this.setString(i, 'CONTEST_STRING_LITTLE_DISTRACTED');
      } else {
        jam -= s.jamReduction;
        if (jam <= 0) {
          jam = 0;
          this.setString(i, 'CONTEST_STRING_NOT_FAZED');
        } else {
          s.appeal -= jam;
          s.jam += jam;
          this.setStartled(i, jam);
          buffer[i] = jam;
        }
      }
      this.results.jam2 = jam;
    }
    return buffer.some((b) => b !== 0);
  }

  /** SetStartledString. */
  private setStartled(i: number, jam: number): void {
    if (jam >= 60) this.setString(i, 'CONTEST_STRING_TRIPPED_OVER');
    else if (jam >= 40) this.setString(i, 'CONTEST_STRING_LEAPT_UP');
    else if (jam >= 30) this.setString(i, 'CONTEST_STRING_UTTER_CRY');
    else if (jam >= 20) this.setString(i, 'CONTEST_STRING_TURNED_BACK');
    else if (jam >= 10) this.setString(i, 'CONTEST_STRING_LOOKED_DOWN');
  }

  /** MakeContestantNervous. */
  private makeNervous(i: number): void {
    this.status[i]!.nervous = true;
    this.status[i]!.currMove = null;
  }
}

/** RoundTowardsZero (en realidad, hacia abajo a la decena). */
const roundTowardsZero = (score: number): number => {
  const r = Math.abs(score) % 10;
  if (score < 0) return r !== 0 ? score - (10 - r) : score;
  return score - r;
};
/** RoundUp: a la decena de arriba. */
const roundUp = (score: number): number => {
  const r = Math.abs(score) % 10;
  return r !== 0 ? score + (10 - r) : score;
};
