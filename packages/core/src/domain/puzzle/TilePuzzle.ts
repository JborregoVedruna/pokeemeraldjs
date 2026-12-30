/** Dónde empieza una pieza: su casilla (contando el borde), cuántos cuartos de vuelta lleva y si está fija. */
export interface TilePuzzlePiece {
  readonly x: number;
  readonly y: number;
  readonly turns: number;
  readonly fixed: boolean;
}

/** Un puzle de piezas: cómo empieza cada una (en el orden del dibujo), la pista y la bandera que se pone al acabarlo. */
export interface TilePuzzleBoard {
  readonly pieces: readonly TilePuzzlePiece[];
  readonly hint: string;
  readonly flag: string;
}

/** Los puzles de un juego y sus sonidos: coger o dejar una pieza, girarla, lo que no se puede y resolverlo. */
export interface TilePuzzleRules {
  readonly boards: readonly TilePuzzleBoard[];
  readonly sounds: Readonly<Record<'pick' | 'turn' | 'deny' | 'solved', string>>;
}

/** Las piezas por lado del dibujo, y las casillas por lado del tablero, con el borde donde se dejan las sueltas. */
export const [TILE_PUZZLE_SIDE, TILE_PUZZLE_CELLS] = [4, 6] as const;
/** Los cuartos de una vuelta. */
const TURNS = 4;

/** Un puzle de piezas que se mueven y se giran (alph_puzzle.c): el dibujo va en el centro y alrededor hay sitio para las sueltas. */
export class TilePuzzleGame {
  /** Cómo está ahora cada pieza. */
  private readonly now: TilePuzzlePiece[];

  constructor(readonly board: TilePuzzleBoard) {
    this.now = [...board.pieces];
  }

  /** Las piezas, en el orden del dibujo. */
  get pieces(): readonly TilePuzzlePiece[] {
    return this.now;
  }

  /** La pieza que hay en una casilla, o -1. */
  at(x: number, y: number): number {
    return this.now.findIndex((piece) => piece.x === x && piece.y === y);
  }

  /** ¿Es una casilla del tablero? Las cuatro esquinas no lo son. */
  inside(x: number, y: number): boolean {
    const last = TILE_PUZZLE_CELLS - 1;
    return x >= 0 && y >= 0 && x <= last && y <= last && !((x === 0 || x === last) && (y === 0 || y === last));
  }

  /** ¿Se puede coger la pieza? Las fijas, no. */
  movable(index: number): boolean {
    return this.now[index]?.fixed === false;
  }

  /** Deja una pieza en una casilla; `false` si no se puede (AlphPuzzle_GetTileDropCoords): es una esquina o hay otra. */
  move(index: number, x: number, y: number): boolean {
    const [piece, there] = [this.now[index], this.at(x, y)];
    if (!piece || piece.fixed || !this.inside(x, y) || (there >= 0 && there !== index)) return false;
    this.now[index] = { ...piece, x, y };
    return true;
  }

  /** Gira una pieza un cuarto de vuelta (o hacia atrás). `false` si no se puede. */
  turn(index: number, back = false): boolean {
    const piece = this.now[index];
    if (!piece || piece.fixed) return false;
    this.now[index] = { ...piece, turns: (piece.turns + (back ? TURNS - 1 : 1)) % TURNS };
    return true;
  }

  /** ¿Está ya el dibujo? (AlphPuzzle_CheckComplete): cada pieza en su sitio y derecha. */
  get solved(): boolean {
    return this.now.every(({ x, y, turns }, i) => turns === 0 && x === (i % TILE_PUZZLE_SIDE) + 1 && y === Math.floor(i / TILE_PUZZLE_SIDE) + 1);
  }
}
