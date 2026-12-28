import { LAND_SIZE } from './land';
import type { HeartGoldSource } from './source';

/** Cómo se juntan los trozos de 32×32 de un mapa grande. */
export interface Matrix {
  readonly width: number;
  readonly height: number;
  /** De qué mapa es cada trozo; `null` si la matriz es de uno solo. */
  readonly headers: readonly number[] | null;
  /** El trozo de `land_data` de cada hueco (0xffff, ninguno). */
  readonly lands: readonly number[];
}

/** Ningún trozo. */
export const NO_LAND = 0xffff;

/** Lee una matriz de mapas (MapMatrix_MapMatrixData_Load). */
export const readMatrix = (data: Buffer): Matrix => {
  const [width, height, hasHeaders, hasHeights, name] = [0, 1, 2, 3, 4].map((i) => data[i] ?? 0) as [number, number, number, number, number];
  const count = width * height;
  let at = 5 + name;
  const words = (): number[] => {
    const out = Array.from({ length: count }, (_, i) => data.readUInt16LE(at + i * 2));
    at += count * 2;
    return out;
  };
  const headers = hasHeaders ? words() : null;
  if (hasHeights) at += count;
  return { width, height, headers, lands: words() };
};

/** Un sitio: lo que ocupa una cabecera dentro de su matriz, que en el motor es un mapa. */
export interface Place {
  readonly name: string;
  /** El número de su cabecera. */
  readonly header: number;
  readonly matrix: string;
  /** Su esquina y su tamaño, en trozos. */
  readonly column: number;
  readonly row: number;
  readonly columns: number;
  readonly rows: number;
}

/** Los trozos de una cabecera: el rectángulo que ocupan, o `null` si no tiene ninguno. En GBA un mapa es un rectángulo, y aquí todos lo son. */
export const placeOf = (name: string, header: number, matrixName: string, matrix: Matrix): Place | null => {
  const cells = matrix.lands.flatMap((land, i) => (land !== NO_LAND && (matrix.headers === null || matrix.headers[i] === header) ? [{ x: i % matrix.width, z: Math.floor(i / matrix.width) }] : []));
  if (cells.length === 0) return null;
  const [xs, zs] = [cells.map((c) => c.x), cells.map((c) => c.z)];
  const [column, row] = [Math.min(...xs), Math.min(...zs)];
  return { name, header, matrix: matrixName, column, row, columns: Math.max(...xs) - column + 1, rows: Math.max(...zs) - row + 1 };
};

/** ¿Está esa casilla de la matriz en el sitio? */
export const placeHas = (place: Place, x: number, z: number): boolean =>
  x >= place.column * LAND_SIZE && x < (place.column + place.columns) * LAND_SIZE && z >= place.row * LAND_SIZE && z < (place.row + place.rows) * LAND_SIZE;

/** Los nombres de los ficheros de matrices, por su nombre en las cabeceras. */
export const matrixFile = (field: string): string => `files/fielddata/mapmatrix/map_matrix/${field.replace(/^NARC_map_matrix_/, '').replace(/_bin$/, '')}.bin`;

/** Lee la matriz de una cabecera. */
export const loadMatrix = (source: HeartGoldSource, field: string): Matrix => readMatrix(source.binary(matrixFile(field)));
