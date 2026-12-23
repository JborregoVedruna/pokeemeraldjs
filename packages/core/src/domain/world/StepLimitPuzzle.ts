import type { PlayerState } from '../player/PlayerState';

/**
 * Puzle de la roca que se mueve (DoDeoxysRockInteraction de field_specials.c): cada vez que se toca, la roca pasa a su
 * siguiente sitio; hay que llegar a ella por el camino más corto. Si se dan más pasos de la cuenta, vuelve al principio.
 */
export interface StepLimitPuzzleConfig {
  readonly mapId: string;
  /** La roca. */
  readonly localId: number;
  readonly completeFlag: string;
  readonly levelVar: string;
  readonly stepVar: string;
  /** Dónde está en cada nivel (el primero, el de salida). */
  readonly positions: readonly (readonly [number, number])[];
  /** Pasos que se pueden dar para llegar a ella en cada nivel, desde el 1. */
  readonly maxSteps: readonly number[];
  readonly moveSound: string;
  readonly failSound: string;
  /** Fotogramas que tarda en ir a su sitio y en volver al principio. */
  readonly moveFrames: number;
  readonly failFrames: number;
}

/** Lo que pasa al tocarla; el índice de cada resultado es el que ven los scripts (DEOXYS_ROCK_*). */
export const STEP_PUZZLE_RESULTS = ['failed', 'progressed', 'solved', 'complete'] as const;
export type StepPuzzleResult = (typeof STEP_PUZZLE_RESULTS)[number];

/** Pasos que cuenta como mucho antes de volver a 0. */
const MAX_COUNT = 99;

/** Se toca la roca: el jugador con las variables al día, el resultado y el nivel en el que queda. */
export const touchStepPuzzle = (player: PlayerState, puzzle: StepLimitPuzzleConfig): { readonly player: PlayerState; readonly result: StepPuzzleResult; readonly level: number } => {
  const level = player.getVar(puzzle.levelVar);
  if (player.hasFlag(puzzle.completeFlag)) return { player, result: 'complete', level };
  const steps = player.getVar(puzzle.stepVar);
  const fresh = player.setVar(puzzle.stepVar, 0);
  if (level !== 0 && steps > (puzzle.maxSteps[level - 1] ?? 0)) return { player: fresh.setVar(puzzle.levelVar, 0), result: 'failed', level: 0 };
  if (level === puzzle.positions.length - 1) return { player: fresh.setFlag(puzzle.completeFlag), result: 'solved', level };
  return { player: fresh.setVar(puzzle.levelVar, level + 1), result: 'progressed', level: level + 1 };
};

/** IncrementBirthIslandRockStepCount: un paso más por su mapa. */
export const countStepPuzzle = (player: PlayerState, puzzle: StepLimitPuzzleConfig): PlayerState => {
  const steps = player.getVar(puzzle.stepVar) + 1;
  return player.setVar(puzzle.stepVar, steps > MAX_COUNT ? 0 : steps);
};
