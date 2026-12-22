import type { PlayerState } from '../player/PlayerState';

/**
 * Puzle de dar la vuelta (ShouldDoBrailleRegicePuzzle de braille_puzzles.c): tras leer el braille, hay que pisar
 * todas las casillas del camino (y solo esas) y volver al braille. Cada casilla pisada pone su bit en las variables
 * (16 por variable); pisar otra hace fallar el puzle.
 */
export interface LapPuzzleConfig {
  readonly mapId: string;
  readonly doneFlag: string;
  readonly startedFlag: string;
  readonly failedFlag: string;
  /** Variables de los bits (16 casillas cada una). */
  readonly vars: readonly string[];
  readonly path: readonly (readonly [number, number])[];
  /** Dónde se completa (delante del braille). */
  readonly finish: readonly [number, number];
  /** Script que abre la entrada (en cada paso, al completarlo). */
  readonly script: string;
}

/** Un paso del puzle en (x, y): el jugador con los bits y si se ha completado. */
export const lapPuzzleStep = (player: PlayerState, puzzle: LapPuzzleConfig, mapId: string, x: number, y: number): { player: PlayerState; done: boolean } => {
  if (mapId !== puzzle.mapId) return { player, done: false };
  if (player.hasFlag(puzzle.doneFlag) || !player.hasFlag(puzzle.startedFlag) || player.hasFlag(puzzle.failedFlag)) return { player, done: false };
  const i = puzzle.path.findIndex(([px, py]) => px === x && py === y);
  if (i < 0) {
    // Casilla equivocada: el puzle falla.
    return { player: player.setFlag(puzzle.failedFlag).clearFlag(puzzle.startedFlag), done: false };
  }
  const v = puzzle.vars[Math.floor(i / 16)];
  let next = v ? player.setVar(v, player.getVar(v) | (1 << (i % 16))) : player;
  // La vuelta entera: todos los bits de las casillas del camino.
  const complete = puzzle.vars.every((name, k) => {
    const count = Math.min(16, puzzle.path.length - k * 16);
    const mask = count >= 16 ? 0xffff : (1 << count) - 1;
    return count <= 0 || (next.getVar(name) & mask) === mask;
  });
  if (!complete) return { player: next, done: false };
  return { player: next, done: x === puzzle.finish[0] && y === puzzle.finish[1] };
};
