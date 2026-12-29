import { LAND_SIZE, readLand, type Land } from './land';
import { NO_LAND, loadMatrix, placeHas, placeOf, type Matrix, type Place } from './matrix';
import { mapName } from './names';
import { readHeaders, type MapHeader } from './headers';
import { SAFARI_MAP, filledMatrix, hasSafari } from './safariZone';
import type { HeartGoldSource } from './source';

/** Mapas que no son un sitio al que se vaya (la cabecera de «cualquier sitio» y restos del cartucho). */
const NOT_PLACES = new Set(['MAP_EVERYWHERE', 'MAP_NOTHING', 'MAP_UNDERGROUND', 'MAP_DIRECT2', 'MAP_DIRECT4']);

export type Side = 'up' | 'down' | 'left' | 'right';

/** Todos los sitios del juego: sus cabeceras, sus matrices y qué rectángulo ocupa cada uno. */
export class HeartGoldWorld {
  readonly headers: readonly MapHeader[];
  readonly byConstant: ReadonlyMap<string, MapHeader>;
  readonly byNumber: ReadonlyMap<number, MapHeader>;
  /** El sitio de cada cabecera que tiene terreno. */
  readonly places: ReadonlyMap<number, Place>;
  private readonly matrices = new Map<string, Matrix>();
  private readonly lands = new Map<number, Land>();

  constructor(readonly source: HeartGoldSource) {
    this.headers = readHeaders(source).filter((h) => !NOT_PLACES.has(h.constant));
    this.byConstant = new Map(this.headers.map((h) => [h.constant, h]));
    this.byNumber = new Map(this.headers.map((h) => [h.number, h]));
    this.places = new Map(this.headers.flatMap((h) => {
      const matrix = h.fields['matrixId'] ?? '';
      const place = placeOf(mapName(h.constant), h.number, matrix, this.matrix(matrix));
      return place ? [[h.number, place] as const] : [];
    }));
  }

  /** La matriz con ese nombre de cabecera. */
  matrix(name: string): Matrix {
    let matrix = this.matrices.get(name);
    if (!matrix) {
      matrix = loadMatrix(this.source, name);
      // Los huecos de la Zona Safari los rellena el juego al entrar.
      if (hasSafari(this.source) && this.byConstant.get(SAFARI_MAP)?.fields['matrixId'] === name) matrix = filledMatrix(this.source, matrix);
      this.matrices.set(name, matrix);
    }
    return matrix;
  }

  /** Apunta una matriz que no está en el juego, para dibujar unos trozos sueltos. */
  invent(name: string, matrix: Matrix): void {
    this.matrices.set(name, matrix);
  }

  /** Un trozo de terreno. */
  land(id: number): Land {
    let land = this.lands.get(id);
    if (!land) this.lands.set(id, (land = readLand(this.source.narc('a/0/6/5')[id] ?? Buffer.alloc(0))));
    return land;
  }

  /** La casilla de una matriz: si deja pasar y qué es. Fuera de los trozos, `null`. */
  tile(matrix: Matrix, x: number, z: number): { readonly blocked: boolean; readonly behavior: number } | null {
    const [column, row] = [Math.floor(x / LAND_SIZE), Math.floor(z / LAND_SIZE)];
    if (column < 0 || row < 0 || column >= matrix.width || row >= matrix.height) return null;
    const id = matrix.lands[row * matrix.width + column] ?? NO_LAND;
    if (id === NO_LAND) return null;
    const land = this.land(id);
    const i = (z % LAND_SIZE) * LAND_SIZE + (x % LAND_SIZE);
    return { blocked: land.blocked[i] ?? true, behavior: land.behaviors[i] ?? 0 };
  }

  /** Los mapas pegados a uno por un lado por los que se puede pasar, y a qué distancia empieza cada uno. */
  neighbours(place: Place, side: Side): { readonly place: Place; readonly offset: number }[] {
    const matrix = this.matrix(place.matrix);
    const vertical = side === 'up' || side === 'down';
    const [x0, z0] = [place.column * LAND_SIZE, place.row * LAND_SIZE];
    const [width, height] = [place.columns * LAND_SIZE, place.rows * LAND_SIZE];
    const found = new Map<Place, number>();
    for (let i = 0; i < (vertical ? width : height); i++) {
      const [x, z] = vertical ? [x0 + i, side === 'up' ? z0 : z0 + height - 1] : [side === 'left' ? x0 : x0 + width - 1, z0 + i];
      const [nx, nz] = [x + (side === 'left' ? -1 : side === 'right' ? 1 : 0), z + (side === 'up' ? -1 : side === 'down' ? 1 : 0)];
      if (this.tile(matrix, x, z)?.blocked !== false || this.tile(matrix, nx, nz)?.blocked !== false) continue;
      const other = [...this.places.values()].find((p) => p.matrix === place.matrix && p !== place && placeHas(p, nx, nz));
      if (other && !found.has(other)) found.set(other, vertical ? (other.column - place.column) * LAND_SIZE : (other.row - place.row) * LAND_SIZE);
    }
    return [...found].map(([p, offset]) => ({ place: p, offset }));
  }

}
