import { UNITS } from './land';
import type { View } from './project';

/** Piezas por fila de la hoja, como en las de los demás juegos. */
export const SHEET_COLUMNS = 32;

/** Los bytes de una casilla. */
const TILE_BYTES = UNITS * UNITS * 4;

/**
 * Los metatiles distintos de un mapa: cada casilla dibujada, con lo que tapa al jugador aparte. El motor los busca por su número: el metatile `m` es la
 * pieza `2m` de la hoja (debajo) y la `2m + 1` (encima). El 0 es siempre negro.
 */
export class MetatileBook {
  private readonly known = new Map<string, number>();
  private readonly pieces: Uint8Array[] = [];

  constructor() {
    this.add(new Uint8Array(TILE_BYTES).map((_, i) => (i % 4 === 3 ? 255 : 0)), new Uint8Array(TILE_BYTES));
  }

  /** Cuántos hay. */
  get count(): number {
    return this.pieces.length / 2;
  }

  /** El número del metatile con esos dos dibujos; si es nuevo, lo apunta. */
  add(below: Uint8Array, above: Uint8Array): number {
    const key = Buffer.concat([below, above]).toString('latin1');
    let id = this.known.get(key);
    if (id === undefined) {
      this.known.set(key, (id = this.count));
      this.pieces.push(below, above);
    }
    return id;
  }

  /** ¿Tapa en algo al jugador? */
  covers(id: number): boolean {
    return this.pieces[id * 2 + 1]?.some((v) => v !== 0) ?? false;
  }

  /** La hoja con todas las piezas. */
  sheet(): { readonly width: number; readonly height: number; readonly count: number; readonly rgba: Uint8Array } {
    const [width, height] = [SHEET_COLUMNS * UNITS, Math.ceil(this.pieces.length / SHEET_COLUMNS) * UNITS];
    const rgba = new Uint8Array(width * height * 4);
    this.pieces.forEach((piece, i) => {
      const [x, y] = [(i % SHEET_COLUMNS) * UNITS, Math.floor(i / SHEET_COLUMNS) * UNITS];
      for (let row = 0; row < UNITS; row++) rgba.set(piece.subarray(row * UNITS * 4, (row + 1) * UNITS * 4), ((y + row) * width + x) * 4);
    });
    return { width, height, count: this.pieces.length, rgba };
  }
}

/** Un color de 8 bits por componente, como lo da la pantalla de GBA: 5 bits. */
const five = (v: number): number => {
  const c = Math.min(31, Math.round((v * 31) / 255));
  return (c << 3) | (c >> 2);
};

/**
 * Parte una casilla de la vista en lo que va por debajo del jugador y lo que lo tapa. Lo tapa lo que pisa más al sur que él: en una casilla por la que
 * se anda, lo de más abajo; y en la de encima de una por la que se anda (donde le queda la cabeza), lo que está más allá de esa.
 */
export const splitTile = (view: View, column: number, row: number, walkable: (column: number, row: number) => boolean): { readonly below: Uint8Array; readonly above: Uint8Array } => {
  const [below, above] = [new Uint8Array(UNITS * UNITS * 4), new Uint8Array(UNITS * UNITS * 4)];
  const from = walkable(column, row) ? row + 1 : walkable(column, row + 1) ? row + 2 : Infinity;
  for (let y = 0; y < UNITS; y++) for (let x = 0; x < UNITS; x++) {
    const i = (row * UNITS + y) * view.width + column * UNITS + x;
    const to = (y * UNITS + x) * 4;
    const seen = view.rgba[i * 4 + 3] !== 0;
    const color = seen ? [0, 1, 2].map((k) => five(view.rgba[i * 4 + k] ?? 0)) : [0, 0, 0];
    if (seen && (view.depth[i] ?? 0) >= from * UNITS) above.set([...color, 255], to);
    below.set([...color, 255], to);
  }
  return { below, above };
};
