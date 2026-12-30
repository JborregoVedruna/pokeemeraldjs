/** Mapas hechos de trozos que se pueden cambiar: los huecos del mapa, los trozos que caben en ellos y cómo se montan. */
import type { MapTile, WorldMapData } from './WorldMap';

/** Uno de los trozos que se pueden poner en un hueco. */
export interface MapBlock {
  /** Sus casillas, fila a fila, con los números de la hoja del mapa. */
  readonly metatileIds: readonly number[];
  /** Qué es cada casilla: su puesto en `MapBlocks.tiles`. */
  readonly tiles: readonly number[];
  /** Dónde se pueden poner cosas: una letra por casilla con su altura, minúscula en tierra y mayúscula en el agua; un punto, donde no. */
  readonly ground: string;
}

/** Los huecos de un mapa y todo lo que cabe en ellos. */
export interface MapBlocks {
  /** Las casillas de lado de cada trozo. */
  readonly size: number;
  /** La esquina de cada hueco, y qué tiene debajo: otro hueco (su número) o algo fijo (su nombre). */
  readonly spots: readonly { readonly x: number; readonly y: number; readonly below: number | string }[];
  /** Las casillas distintas que hay. */
  readonly tiles: readonly MapTile[];
  readonly blocks: readonly MapBlock[];
  /** Las últimas filas de un trozo, donde asoma lo alto del de debajo: por los dos trozos (`3/7`) o por el trozo y lo fijo (`3/fence`). */
  readonly seams: Readonly<Record<string, readonly number[]>>;
  /** Las columnas de los lados de un trozo donde asoma algo del que tiene pegado: por los dos trozos (`3/7`), la primera (el otro está a la izquierda) o la última. */
  readonly sides?: { readonly left: Readonly<Record<string, readonly number[]>>; readonly right: Readonly<Record<string, readonly number[]>> };
  /** Los números de la hoja que tienen algo por encima del jugador. */
  readonly covers: readonly number[];
}

/** El mapa con un trozo en cada hueco (`chosen`, por hueco). */
export const fillBlocks = (data: WorldMapData, blocks: MapBlocks, chosen: readonly number[]): WorldMapData => {
  const { size, spots } = blocks;
  const [tiles, ids] = [[...data.tiles], [...(data.metatileIds ?? [])]];
  spots.forEach(({ x, y, below }, spot) => {
    const kind = chosen[spot] ?? 0;
    const block = blocks.blocks[kind];
    if (!block) return;
    // Las filas de abajo cambian según lo que haya debajo.
    const seam = blocks.seams[`${kind}/${typeof below === 'number' ? chosen[below] ?? 0 : below}`] ?? [];
    const from = size * size - seam.length;
    /** La columna de un lado, según el trozo que haya en el hueco pegado a él. */
    const side = (name: 'left' | 'right', dx: number): readonly number[] => {
      const next = spots.findIndex((s) => s.x === x + dx && s.y === y);
      return next < 0 ? [] : blocks.sides?.[name][`${kind}/${chosen[next] ?? 0}`] ?? [];
    };
    const [left, right] = [side('left', -size), side('right', size)];
    block.metatileIds.forEach((id, i) => {
      const at = (y + Math.floor(i / size)) * data.width + x + (i % size);
      // Manda lo que asoma por abajo; si ahí no asoma nada, lo que asome por ese lado.
      const under = (i >= from ? seam[i - from] : id) ?? id;
      const beside = i % size === 0 ? left[Math.floor(i / size)] : i % size === size - 1 ? right[Math.floor(i / size)] : undefined;
      ids[at] = under === id ? beside ?? id : under;
      tiles[at] = blocks.tiles[block.tiles[i] ?? 0] ?? (tiles[at] as MapTile);
    });
  });
  // El tilemap trae otros trozos: las casillas que cambian se pintan encima.
  const tileOverrides = ids.flatMap((metatile, i) => (metatile === data.metatileIds?.[i] ? [] : [{ x: i % data.width, y: Math.floor(i / data.width), metatile, impassable: tiles[i]?.collision !== 0 }]));
  const metatiles = Object.fromEntries(blocks.covers.map((id) => [String(id), { above: true }]));
  return { ...data, tiles, metatileIds: ids, tileOverrides, metatiles: { ...data.metatiles, ...metatiles } as NonNullable<WorldMapData['metatiles']> };
};

/** En qué hueco cae una casilla del mapa y cuál es dentro de él; fuera de todos, `null`. */
export const spotAt = ({ size, spots }: MapBlocks, x: number, y: number): { readonly spot: number; readonly x: number; readonly y: number } | null => {
  const spot = spots.findIndex((s) => x >= s.x && x < s.x + size && y >= s.y && y < s.y + size);
  const corner = spots[spot];
  return corner ? { spot, x: x - corner.x, y: y - corner.y } : null;
};

