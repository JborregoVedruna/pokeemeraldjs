import type { EncounterSlot } from './WorldMap';

/** Qué Pokémon viven en un árbol: los de siempre, los raros o los de los pocos árboles escondidos. */
export type TreeKind = 'common' | 'rare' | 'secret';
/** Las casillas de un árbol, o de un grupo que se comporta como uno. */
export type TreeCells = readonly (readonly [x: number, y: number])[];

/** Los árboles de un mapa de los que cae algo al sacudirlos. */
export interface ShakeTreesMap {
  readonly trees: readonly TreeCells[];
  readonly secretTrees: readonly TreeCells[];
  readonly slots: Readonly<Record<TreeKind, readonly EncounterSlot[]>>;
}

/** Árboles que se sacuden a cabezazos: qué hay en cada mapa y cómo se reparte según el jugador. */
export interface ShakeTreesConfig {
  /**
   * Cómo es cada árbol normal, según cuántos hay en el mapa (el último vale también para más), la última cifra del número de entrenador y su
   * puesto: `null`, ahí no vive nadie.
   */
  readonly kinds: readonly (readonly (readonly (TreeKind | null)[])[])[];
  readonly maps: Readonly<Record<string, ShakeTreesMap>>;
}

/** Qué vive en el árbol de esa casilla para ese jugador; `null` si no cae nada. */
export const treeKindAt = (config: ShakeTreesConfig, map: string, x: number, y: number, trainerId: number): TreeKind | null => {
  const here = config.maps[map];
  if (!here) return null;
  const at = (trees: readonly TreeCells[]): number => trees.findIndex((cells) => cells.some(([cx, cy]) => cx === x && cy === y));
  // Primero los normales; si no es ninguno, puede ser de los escondidos, iguales para todos.
  const tree = at(here.trees);
  if (tree < 0) return at(here.secretTrees) < 0 ? null : 'secret';
  // La tabla según cuántos hay, la fila según la última cifra y, en ella, su puesto (dando la vuelta si hay más árboles).
  const row = config.kinds[Math.min(here.trees.length, config.kinds.length) - 1]?.[trainerId % 10] ?? [];
  return row[tree % Math.max(1, row.length)] ?? null;
};

/** Los Pokémon que pueden caer del árbol de esa casilla, o `null` si ahí no vive nadie. */
export const shakenSlots = (config: ShakeTreesConfig, map: string, x: number, y: number, trainerId: number): readonly EncounterSlot[] | null => {
  const kind = treeKindAt(config, map, x, y, trainerId);
  const slots = kind ? config.maps[map]?.slots[kind] ?? [] : [];
  return slots.length > 0 ? slots : null;
};
