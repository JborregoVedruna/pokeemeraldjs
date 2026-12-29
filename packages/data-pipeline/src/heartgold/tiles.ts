import { UNITS } from './land';
import type { View } from './project';
import { momentsOf, type Moment } from './waves';

/** Piezas por fila de la hoja, como en las de los demás juegos. */
export const SHEET_COLUMNS = 32;
/** Las piezas que caben así sin pasar de 4096 puntos de alto, lo más que admiten muchos móviles: una hoja mayor va al doble de ancho. */
const TALLEST = SHEET_COLUMNS * 256;
/** Las columnas de una hoja con esas piezas. */
export const columnsFor = (pieces: number): number => (pieces > TALLEST ? SHEET_COLUMNS * 2 : SHEET_COLUMNS);

/** Una casilla que se mueve en la hoja: su pieza y, por turnos, qué pieza enseña y cuántos fotogramas (como la lee `TileAnimator`). */
export interface PieceAnimation { readonly slot: number; readonly clock: 0; readonly frames: readonly number[] }

/** Los dibujos de una casilla en un momento, y lo que dura. */
export interface TileMoment { readonly below: Uint8Array; readonly above: Uint8Array; readonly time: number }

/** Los bytes de una casilla. */
const TILE_BYTES = UNITS * UNITS * 4;

/**
 * Los metatiles distintos de un mapa: cada casilla dibujada, con lo que tapa al jugador aparte. El motor los busca por su número: el metatile `m` es la
 * pieza `2m` de la hoja (debajo) y la `2m + 1` (encima). El 0 es siempre negro.
 */
export class MetatileBook {
  private readonly known = new Map<string, number>();
  private readonly pieces: Uint8Array[] = [];
  /** Los demás dibujos de lo que se mueve, que van en la hoja detrás de los metatiles, y qué enseña cada pieza. */
  private readonly extras: Uint8Array[] = [];
  private readonly extraIds = new Map<string, number>();
  private readonly motions: { readonly slot: number; readonly frames: readonly (readonly [extra: number, time: number])[] }[] = [];

  constructor() {
    this.add(new Uint8Array(TILE_BYTES).map((_, i) => (i % 4 === 3 ? 255 : 0)), new Uint8Array(TILE_BYTES));
  }

  /** Cuántos hay. */
  get count(): number {
    return this.pieces.length / 2;
  }

  /** El número del metatile con esos dos dibujos y ese movimiento; si es nuevo, lo apunta. */
  add(below: Uint8Array, above: Uint8Array, moments: readonly TileMoment[] = []): number {
    const motion = (['below', 'above'] as const).map((side) => this.turns(moments.map((m) => [m[side], m.time] as const)));
    const key = `${Buffer.concat([below, above]).toString('latin1')}${motion.some((m) => m.length > 0) ? JSON.stringify(motion) : ''}`;
    let id = this.known.get(key);
    if (id === undefined) {
      this.known.set(key, (id = this.count));
      this.pieces.push(below, above);
      motion.forEach((frames, side) => (frames.length > 0 ? this.motions.push({ slot: (id ?? 0) * 2 + side, frames }) : 0));
    }
    return id;
  }

  /** Los dibujos de una pieza por turnos, juntando los seguidos que son iguales; vacío si no llega a cambiar. */
  private turns(moments: readonly (readonly [Uint8Array, number])[]): (readonly [number, number])[] {
    const out: [number, number][] = [];
    for (const [pixels, time] of moments) {
      const key = Buffer.from(pixels).toString('latin1');
      let id = this.extraIds.get(key);
      if (id === undefined) {
        this.extraIds.set(key, (id = this.extras.length));
        this.extras.push(pixels);
      }
      const last = out.at(-1);
      if (last?.[0] === id) last[1] += time;
      else out.push([id, time]);
    }
    return out.length > 1 ? out : [];
  }

  /** ¿Tapa en algo al jugador, ahora o en otro momento? */
  covers(id: number): boolean {
    return (this.pieces[id * 2 + 1]?.some((v) => v !== 0) ?? false) || this.motions.some((m) => m.slot === id * 2 + 1);
  }

  /** Lo que se mueve en la hoja. */
  animations(): PieceAnimation[] {
    return this.motions.map(({ slot, frames }) => ({ slot, clock: 0, frames: frames.flatMap(([extra, time]) => [this.pieces.length + extra, time]) }));
  }

  /** La hoja con todas las piezas. */
  sheet(): { readonly width: number; readonly height: number; readonly count: number; readonly rgba: Uint8Array } {
    const all = [...this.pieces, ...this.extras];
    const columns = columnsFor(all.length);
    const [width, height] = [columns * UNITS, Math.ceil(all.length / columns) * UNITS];
    const rgba = new Uint8Array(width * height * 4);
    all.forEach((piece, i) => {
      const [x, y] = [(i % columns) * UNITS, Math.floor(i / columns) * UNITS];
      for (let row = 0; row < UNITS; row++) rgba.set(piece.subarray(row * UNITS * 4, (row + 1) * UNITS * 4), ((y + row) * width + x) * 4);
    });
    return { width, height, count: all.length, rgba };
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
export const splitTile = (view: View, column: number, row: number, walkable: (column: number, row: number) => boolean, moment: Moment | null = null): { readonly below: Uint8Array; readonly above: Uint8Array } => {
  const [below, above] = [new Uint8Array(UNITS * UNITS * 4), new Uint8Array(UNITS * UNITS * 4)];
  const from = walkable(column, row) ? row + 1 : walkable(column, row + 1) ? row + 2 : Infinity;
  for (let y = 0; y < UNITS; y++) for (let x = 0; x < UNITS; x++) {
    const i = (row * UNITS + y) * view.width + column * UNITS + x;
    const to = (y * UNITS + x) * 4;
    const seen = view.rgba[i * 4 + 3] !== 0;
    // En un momento dado, lo que se mueve tiene su color de entonces.
    const now = moment && view.moving[i] ? view.recipes.colorAt(view.moving[i] ?? 0, moment) : null;
    const color = seen ? [0, 1, 2].map((k) => five(now?.[k] ?? view.rgba[i * 4 + k] ?? 0)) : [0, 0, 0];
    if (seen && (view.depth[i] ?? 0) >= from * UNITS) above.set([...color, 255], to);
    below.set([...color, 255], to);
  }
  return { below, above };
};

/** Los momentos por los que pasa una casilla con algo que se mueve; vacío si está quieta. */
export const tileMoments = (view: View, column: number, row: number, walkable: (column: number, row: number) => boolean): TileMoment[] => {
  // De qué texturas dependen sus puntos.
  const recipes = new Set<number>();
  for (let y = 0; y < UNITS; y++) for (let x = 0; x < UNITS; x++) recipes.add(view.moving[(row * UNITS + y) * view.width + column * UNITS + x] ?? 0);
  const textures = [...new Set([...recipes].flatMap((id) => view.recipes.needs(id)))];
  if (textures.length === 0) return [];
  // Los momentos se repiten (la ola va y vuelve): cada uno se dibuja una vez.
  const drawn = new Map<string, ReturnType<typeof splitTile>>();
  return momentsOf(textures).map(({ moment, time }) => {
    const key = [...moment.values()].join();
    const tile = drawn.get(key) ?? splitTile(view, column, row, walkable, moment);
    drawn.set(key, tile);
    return { ...tile, time };
  });
};
