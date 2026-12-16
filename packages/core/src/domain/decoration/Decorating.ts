import type { Decoration, DecorationData } from './Decoration';
import type { PlacedDecoration } from '../secretbase/SecretBase';
import type { TileBehavior } from '../world/TileBehavior';

/** Dónde está puesto un adorno que se tiene: en la base (bola roja), en la habitación (azul) o en el PC. */
export type DecorationUse = 'base' | 'room' | null;

/** Los adornos de una categoría que tiene el jugador, en el orden de su inventario. */
export const ownedInCategory = (owned: readonly string[], data: DecorationData, category: string): string[] =>
  owned.filter((id) => data.decorations.find((d) => d.id === id)?.category === category);

/**
 * IdentifyOwnedDecorationsCurrentlyInUse: cada adorno puesto marca el primero de los que se tienen con ese id que
 * aún no esté marcado; primero los de la base y luego los de la habitación.
 */
export const decorationUses = (items: readonly string[], base: readonly PlacedDecoration[], room: readonly PlacedDecoration[]): DecorationUse[] => {
  const uses: DecorationUse[] = items.map(() => null);
  const mark = (placed: readonly PlacedDecoration[], use: 'base' | 'room'): void => {
    for (const p of placed) {
      const i = items.findIndex((id, k) => id === p.id && uses[k] === null);
      if (i >= 0) uses[i] = use;
    }
  };
  mark(base, 'base');
  mark(room, 'room');
  return uses;
};

/**
 * El adorno puesto que hay en una casilla (DecorationIsUnderCursor: su rectángulo hacia arriba desde la esquina
 * inferior izquierda); primero los sprites (muñecos y cojines, que están encima de los muebles).
 */
export const decorationIndexAt = (placed: readonly PlacedDecoration[], data: DecorationData, x: number, y: number): number => {
  const covers = (p: PlacedDecoration, d: Decoration): boolean => x >= p.x && x < p.x + (d.width ?? 1) && y > p.y - (d.height ?? 1) && y <= p.y;
  for (const sprites of [true, false]) {
    const i = placed.findIndex((p) => {
      const d = data.decorations.find((x) => x.id === p.id);
      return !!d && (d.permission === 'sprite') === sprites && covers(p, d);
    });
    if (i >= 0) return i;
  }
  return -1;
};

/** Lo que hace falta saber del mapa para colocar un adorno. */
export interface PlacementMap {
  behaviorAt(x: number, y: number): TileBehavior | undefined;
  /** Tipo de capa de un metatile (los muebles de capa alta no se pueden poner donde estaba el jugador). */
  layerOf(metatile: number): number;
  /** ¿Hay un objeto en la casilla? (`includingPlayer`: cuenta también el jugador.) */
  objectAt(x: number, y: number, includingPlayer: boolean): boolean;
  /** El metatile del adorno de arena roto, debajo del cual no se puede colgar nada en la pared. */
  brokenSandOrnamentAt?(x: number, y: number): boolean;
}

/**
 * CanPlaceDecoration (decoration.c): el adorno con su esquina inferior izquierda en (x, y). `initial` es donde estaba
 * el jugador al usar el PC (ahí no van muebles de capa alta); `freeSpriteSlots`, los objetos libres para muñecos.
 */
export const canPlaceDecoration = (d: Decoration, x: number, y: number, map: PlacementMap, initial: { x: number; y: number }, freeSpriteSlots: number): boolean => {
  const w = d.width ?? 1;
  const h = d.height ?? 1;
  const tileOf = (i: number, j: number): number => d.metatiles?.[(h - 1 - i) * w + j] ?? 0;
  const notInitial = (cx: number, cy: number, layer: number): boolean => !(cx === initial.x && cy === initial.y && layer !== 0);
  switch (d.permission) {
    case 'solid_floor':
    case 'pass_floor':
      for (let i = 0; i < h; i++) {
        for (let j = 0; j < w; j++) {
          const cx = x + j;
          const cy = y - i;
          const b = map.behaviorAt(cx, cy);
          // IsFloorOrBoardAndHole: suelo normal (o el tablero sobre un agujero), nunca el sitio del entrenador.
          const floor = b !== 'secret_base_trainer_spot' && (b === 'normal' || (d.id === 'solid_board' && b === 'secret_base_hole'));
          if (!floor || !notInitial(cx, cy, map.layerOf(tileOf(i, j))) || map.objectAt(cx, cy, false)) return false;
        }
      }
      return true;
    case 'behind_floor': {
      for (let i = 0; i < h - 1; i++) {
        for (let j = 0; j < w; j++) {
          const cx = x + j;
          const cy = y - i;
          const b = map.behaviorAt(cx, cy);
          const layer = map.layerOf(tileOf(i, j));
          if (b !== 'normal' && !(b === 'secret_base_trainer_spot' && layer === 0)) return false;
          if (!notInitial(cx, cy, layer) || map.objectAt(cx, cy, true)) return false;
        }
      }
      // La fila de arriba puede apoyarse en la pared.
      const top = y - h + 1;
      for (let j = 0; j < w; j++) {
        const cx = x + j;
        const b = map.behaviorAt(cx, top);
        if (b !== 'normal' && b !== 'secret_base_north_wall') return false;
        if (!notInitial(cx, top, map.layerOf(d.metatiles?.[j] ?? 0)) || map.objectAt(cx, top, false)) return false;
      }
      return true;
    }
    case 'wall':
      for (let i = 0; i < h; i++) {
        for (let j = 0; j < w; j++) {
          const cx = x + j;
          const cy = y - i;
          if (map.behaviorAt(cx, cy) !== 'secret_base_north_wall') return false;
          if (map.brokenSandOrnamentAt?.(cx, cy + 1)) return false;
        }
      }
      return true;
    case 'sprite':
      for (let j = 0; j < w; j++) {
        const b = map.behaviorAt(x + j, y);
        // Los grandes (1x2) solo sobre lo que aguanta adornos grandes; los pequeños, sobre cualquiera de los dos.
        const ok = h === 2 ? b === 'holds_large_decoration' : b === 'holds_small_decoration' || b === 'holds_large_decoration';
        if (!ok || map.objectAt(x + j, y, true)) return false;
      }
      return freeSpriteSlots > 0;
    default:
      return false;
  }
};

/** DecorationAdd: cabe si en su categoría hay menos de los que caben (gDecorationInventories[cat].size). */
export const canAddDecoration = (owned: readonly string[], data: DecorationData, id: string): boolean => {
  const d = data.decorations.find((x) => x.id === id);
  if (!d) return false;
  return ownedInCategory(owned, data, d.category).length < (data.capacity[d.category] ?? 0);
};
