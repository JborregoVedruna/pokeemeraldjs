/** Un cuadro guardado (struct ContestWinner). */
export interface ContestWinner {
  readonly species: string;
  readonly personality: number;
  readonly isShiny: boolean;
  readonly monName: string;
  readonly trainerName: string;
  /** CONTEST_RANK_* (0 normal … 3 master, 4 por cable). */
  readonly rank: number;
  /** En el salón: la categoría. En el museo y el del artista: la leyenda (categoría * 3 + 0..2). */
  readonly category: number;
}

/** CONTEST_WINNER_*: 0 el del artista (no se guarda), 1–8 el salón y 9–13 el museo. */
export const CONTEST_WINNER_ARTIST = 0;
export const NUM_CONTEST_HALL_WINNERS = 8;
export const MUSEUM_CONTEST_WINNERS_START = 8;
export const NUM_CONTEST_WINNERS = 13;
export const NUM_PAINTING_CAPTIONS = 3;
