/**
 * Reporteros que entrevistan al jugador tras un combate (tv.c: gabbyAndTyData; en Esmeralda, Gabby y Ty). Guardan cómo
 * fue el último combate (gBattleResults), la frase de la entrevista y si su programa está en antena.
 */

/** Lo que pasó en el último combate (gBattleResults). */
export interface BattleSummary {
  readonly battleId: string;
  /** Los dos primeros Pokémon del jugador que salieron. */
  readonly mon1: string | null;
  readonly mon2: string | null;
  /** El último movimiento que usó el jugador. */
  readonly lastMove: string | null;
  /** Le hicieron daño (playerMonWasDamaged: el combate duró más de un turno). */
  readonly damaged: boolean;
  readonly fainted: boolean;
  readonly healed: boolean;
  readonly threwBall: boolean;
}

/** Qué hizo el jugador en el combate de la entrevista (y la copia que se emite). */
interface InterviewFlags {
  readonly damaged: boolean;
  readonly fainted: boolean;
  readonly healed: boolean;
  readonly threwBall: boolean;
}

export interface InterviewersState {
  /** Entrevistas hechas (0xFF = tope). */
  readonly battleNum: number;
  readonly mon1: string | null;
  readonly mon2: string | null;
  readonly lastMove: string | null;
  readonly current: InterviewFlags;
  /** Lo que se emite (copiado al acabar la entrevista). */
  readonly aired: InterviewFlags;
  readonly onAir: boolean;
  readonly mapSec: string | null;
  /** La frase de la entrevista (EC_EMPTY_WORD = sin frase o ya dicha). */
  readonly quote: number;
}

const NO_FLAGS: InterviewFlags = { damaged: false, fainted: false, healed: false, threwBall: false };
export const EMPTY_INTERVIEWERS: InterviewersState = {
  battleNum: 0, mon1: null, mon2: null, lastMove: null, current: NO_FLAGS, aired: NO_FLAGS, onAir: false, mapSec: null, quote: 0xffff,
};

/** GabbyAndTyBeforeInterview: guarda cómo fue el último combate y cuenta la entrevista. */
export const beforeInterview = (s: InterviewersState, last: BattleSummary | null): InterviewersState => ({
  ...s,
  mon1: last?.mon1 ?? null,
  mon2: last?.mon2 ?? null,
  lastMove: last?.lastMove ?? null,
  battleNum: s.battleNum !== 0xff ? s.battleNum + 1 : s.battleNum,
  current: { damaged: !!last?.damaged, fainted: !!last?.fainted, healed: !!last?.healed, threwBall: !!last?.threwBall },
});

/** GabbyAndTyAfterInterview: lo que se emite y el programa en antena desde esta zona. */
export const afterInterview = (s: InterviewersState, mapSec: string | null): InterviewersState => ({ ...s, aired: s.current, onAir: true, mapSec });

/** GabbyAndTyGetBattleNum: 1..5 y luego 6, 7, 8 en bucle. */
export const interviewNumber = (s: InterviewersState): number => (s.battleNum > 5 ? (s.battleNum % 3) + 6 : s.battleNum);

/** GabbyAndTyGetLastBattleTrivia: 1 un solo turno, 2 lanzó Balls, 3 usó curas, 4 se le debilitó uno; 0 nada de eso. */
export const lastBattleTrivia = (s: InterviewersState): number =>
  !s.aired.damaged ? 1 : s.aired.threwBall ? 2 : s.aired.healed ? 3 : s.aired.fainted ? 4 : 0;
