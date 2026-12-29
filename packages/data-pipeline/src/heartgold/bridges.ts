/** Los puentes por los que se pasa por encima y por debajo, como en GBA: el tablero va en la capa de arriba y quien anda por él, a otra altura. */
import type { MapTile } from '@pokejs/core';
import { UNITS } from './land';
import type { View } from './project';

/** Las alturas de GBA: el agua, la del suelo, la de quien va por el puente, la que sirve de paso entre dos y la que vale para todas. */
const [WATER, GROUND, DECK, STEP, ANY] = [1, 3, 4, 0, 15];
/** Lo que tiene que sobresalir del agua un punto para ser del puente, en unidades. */
const CLEAR = 4;

/**
 * Las casillas con los puentes a su altura: la primera de cada puente sube a quien entra y la del suelo de al lado sirve de paso (al salir, el suelo
 * lo vuelve a bajar). El resto no cambia la altura: ni la de quien va por encima ni la de quien navega por debajo.
 */
export const raiseBridges = (tiles: readonly MapTile[], width: number): MapTile[] => {
  const out = [...tiles];
  tiles.forEach((tile, i) => {
    if (tile.elevation !== ANY) return;
    const x = i % width;
    for (const [dx, j] of [[-1, i - 1], [1, i + 1], [0, i - width], [0, i + width]] as const) {
      const next = tiles[j];
      if (x + dx < 0 || x + dx >= width || next?.elevation !== GROUND || next.collision !== 0) continue;
      out[i] = { ...tile, elevation: DECK };
      out[j] = { ...next, elevation: STEP };
    }
  });
  return out;
};

/** Cuántas casillas más allá de la primera se miran: la más cercana puede estar tapada por el propio puente. */
const AROUND = 2;

/** A qué altura está el agua cerca de esa casilla (sin agua, -Infinity). `left` y `top`: dónde empieza el mapa en la vista. */
export const waterNear = (view: View, tiles: readonly MapTile[], width: number, index: number, left: number, top: number): number => {
  // Todas las casillas de agua, con lo lejos que están y su altura en medio de la casilla, para no coger la orilla.
  const waters = tiles.flatMap((tile, i) => {
    if (tile.elevation !== WATER) return [];
    const [column, row] = [i % width, Math.floor(i / width)];
    return [{
      away: Math.abs(column - (index % width)) + Math.abs(row - Math.floor(index / width)),
      level: view.level[((top + row) * UNITS + UNITS / 2) * view.width + (left + column) * UNITS + UNITS / 2] ?? -Infinity,
    }];
  });
  // De las más cercanas, la más baja: las demás son el puente visto desde arriba.
  const nearest = waters.reduce((min, w) => Math.min(min, w.away), Infinity);
  return waters.reduce((min, w) => (w.away <= nearest + AROUND ? Math.min(min, w.level) : min), waters.length > 0 ? Infinity : -Infinity);
};

/** Lo que tapa a quien pasa por debajo: los puntos de la casilla que sobresalen del agua. `below` es la casilla ya dibujada. */
export const deckOf = (view: View, column: number, row: number, below: Uint8Array, water: number): Uint8Array => {
  const deck = new Uint8Array(below.length);
  for (let y = 0; y < UNITS; y++) for (let x = 0; x < UNITS; x++) {
    const to = (y * UNITS + x) * 4;
    if ((view.level[(row * UNITS + y) * view.width + column * UNITS + x] ?? 0) > water + CLEAR) deck.set(below.subarray(to, to + 4), to);
  }
  return deck;
};
