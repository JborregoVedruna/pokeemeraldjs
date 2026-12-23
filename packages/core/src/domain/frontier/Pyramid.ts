import type { ItemId } from '../items/Item';
import type { PlayerState } from '../player/PlayerState';
import type { GameConfig } from '../config/GameConfig';
import type { MapEvent, MapObjectEvent } from '../world/WorldMap';

type PyramidConfig = NonNullable<NonNullable<GameConfig['frontier']>['pyramid']>;

/** Un cuadro de 8×8 del piso (su mapa BattlePyramidSquareNN): celdas, metatiles y objetos. */
export interface PyramidSquare {
  readonly tiles: readonly { readonly collision: number; readonly elevation: number; readonly behavior: string }[];
  readonly metatileIds: readonly number[];
  readonly events: readonly MapEvent[];
}

/** GetPyramidFloorTemplateId: la plantilla del piso según pyramidRandoms[3] % 100. */
export const floorTemplateId = (cfg: PyramidConfig, randoms: readonly number[], floor: number): number => {
  const rand = (randoms[3] ?? 0) % 100;
  for (let i = cfg.templateOffsets[floor] ?? 0; i < cfg.templateOptions.length; i++) {
    if (rand < (cfg.templateOptions[i]?.[0] ?? 0)) return cfg.templateOptions[i]?.[1] ?? 0;
  }
  return 0;
};

/** GetPyramidFloorLayoutOffsets: qué cuadro (0–15) va en cada uno de los 16 sitios. */
export const floorLayoutOffsets = (cfg: PyramidConfig, randoms: readonly number[], floor: number): number[] => {
  const t = cfg.floorTemplates[floorTemplateId(cfg, randoms, floor)];
  let rand = ((randoms[0] ?? 0) | ((randoms[1] ?? 0) << 16)) | 0;
  const out: number[] = [];
  for (let i = 0; i < 16; i++) {
    // MOD(rand, 8) con el signo de C (rand es int).
    const mod = ((rand % 8) + 8) % 8;
    out.push(t?.layoutOffsets[mod] ?? 0);
    rand >>= 3;
    if (i === 7) {
      rand = ((randoms[2] ?? 0) | ((randoms[3] ?? 0) << 16)) | 0;
      rand >>= 8;
    }
  }
  return out;
};

/** GetPyramidEntranceAndExitSquareIds. */
export const entranceAndExit = (randoms: readonly number[]): { entrance: number; exit: number } => {
  let entrance = (randoms[3] ?? 0) % 16;
  let exit = (randoms[0] ?? 0) % 16;
  if (entrance === exit) {
    entrance = ((randoms[3] ?? 0) + 1) % 16;
    exit = ((randoms[0] ?? 0) + 15) % 16;
  }
  return { entrance, exit };
};

/** El piso armado (GenerateBattlePyramidFloorLayout): 32×32 celdas y dónde aparece el jugador. */
export interface PyramidFloorLayout {
  readonly tiles: PyramidSquare['tiles'];
  readonly metatileIds: readonly number[];
  readonly start: { readonly x: number; readonly y: number } | null;
  readonly offsets: readonly number[];
}

/**
 * Copia cada cuadro en su sitio; las casillas de salida de los cuadros que no son la salida pasan a suelo (con su
 * colisión y elevación), y la del cuadro de entrada marca dónde aparece el jugador.
 */
export const buildFloorLayout = (cfg: PyramidConfig, randoms: readonly number[], floor: number, squares: readonly PyramidSquare[]): PyramidFloorLayout => {
  const offsets = floorLayoutOffsets(cfg, randoms, floor);
  const { entrance, exit } = entranceAndExit(randoms);
  const W = 32;
  const tiles: PyramidSquare['tiles'][number][] = new Array(W * W);
  const meta: number[] = new Array(W * W).fill(0);
  let start: { x: number; y: number } | null = null;
  for (let i = 0; i < 16; i++) {
    const sq = squares[offsets[i] ?? 0];
    if (!sq) continue;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const src = y * 8 + x;
        const dst = ((Math.floor(i / 4) * 8) + y) * W + (i % 4) * 8 + x;
        const m = sq.metatileIds[src] ?? 0;
        const t = sq.tiles[src] ?? { collision: 1, elevation: 0, behavior: 'unknown' };
        if (m !== cfg.exitMetatile || i === exit) {
          meta[dst] = m;
          tiles[dst] = t;
        } else {
          if (i === entrance && !start) start = { x: (i % 4) * 8 + x, y: Math.floor(i / 4) * 8 + y };
          meta[dst] = cfg.floorMetatile;
          // Se queda con su colisión y elevación; el comportamiento, el del suelo.
          tiles[dst] = { ...t, behavior: 'normal' };
        }
      }
    }
  }
  return { tiles, metatileIds: meta, start, offsets };
};

/** Coloca un objeto del tipo en un cuadro (TrySetPyramidObjectEventPositionInSquare); true si no cupo. */
const tryInSquare = (
  randoms: readonly number[], squares: readonly PyramidSquare[], offsets: readonly number[], placed: (MapObjectEvent | undefined)[],
  trainers: boolean, square: number, index: number, pickTrainer: (index: number) => { readonly id: string; readonly gfx: string },
): boolean => {
  const sq = squares[offsets[square] ?? 0];
  if (!sq) return true;
  const order: [number, number][] = [];
  if ((randoms[0] ?? 0) & 1) { for (let y = 7; y >= 0; y--) for (let x = 7; x >= 0; x--) order.push([x, y]); }
  else { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) order.push([x, y]); }
  for (const [x, y] of order) {
    for (const e of sq.events) {
      if (e.kind !== 'trainer' && e.kind !== 'item_ball' && e.kind !== 'npc') continue;
      if (e.at.x !== x || e.at.y !== y) continue;
      const isItem = e.kind === 'item_ball';
      if (trainers === isItem) continue;
      const fx = x + (square % 4) * 8;
      const fy = y + Math.floor(square / 4) * 8;
      if (placed.slice(0, index).some((p) => p && p.at.x === fx && p.at.y === fy)) continue;
      const base = { ...e, at: { x: fx, y: fy }, localId: index + 1 } as MapObjectEvent;
      if (!isItem) {
        const t = pickTrainer(index);
        placed[index] = { ...base, kind: 'trainer', graphicsId: t.gfx, trainerId: t.id, scriptId: 'BattlePyramid_TrainerBattle' };
      } else {
        placed[index] = { ...base, scriptId: 'BattlePyramid_FindItemBall' };
      }
      return false;
    }
  }
  return true;
};

/**
 * LoadBattlePyramidObjectEventTemplates: los entrenadores y los objetos del piso según su plantilla (repartidos, o en y
 * junto a la entrada o la salida, con sBorderedSquareIds).
 */
export const placeFloorObjects = (
  cfg: PyramidConfig, randoms: readonly number[], floor: number, squares: readonly PyramidSquare[],
  pickTrainer: (index: number) => { readonly id: string; readonly gfx: string },
): MapObjectEvent[] => {
  const template = cfg.floorTemplates[floorTemplateId(cfg, randoms, floor)];
  if (!template) return [];
  const offsets = floorLayoutOffsets(cfg, randoms, floor);
  const { entrance, exit } = entranceAndExit(randoms);
  const placed: (MapObjectEvent | undefined)[] = [];
  const uniform = (trainers: boolean): void => {
    const count = trainers ? template.numTrainers : template.numItems;
    const startIdx = trainers ? 0 : template.numTrainers;
    let square = (randoms[2] ?? 0) % 16;
    const first = square;
    let bits = 0;
    for (let i = 0; i < count; i++) {
      do {
        do {
          if (bits & 1) { if (!((1 << square) & (randoms[3] ?? 0))) bits |= 2; }
          else if ((1 << square) & (randoms[3] ?? 0)) bits |= 2;
          if (++square >= 16) square = 0;
          if (square === first) bits |= bits & 1 ? 6 : 1;
        } while (!(bits & 2));
      } while (!(bits & 4) && tryInSquare(randoms, squares, offsets, placed, trainers, square, startIdx + i, pickTrainer));
      bits &= 1;
    }
  };
  const near = (trainers: boolean, center: number, includeCenter: boolean): boolean => {
    const count = trainers ? template.numTrainers : template.numItems;
    const startIdx = trainers ? 0 : template.numTrainers;
    const list = [...(includeCenter ? [center] : []), ...(cfg.borderedSquares[center] ?? []).filter((s) => s >= 0 && s < 16)];
    let n = 0;
    for (let i = 0; i < count; i++) {
      let ok = false;
      for (const s of list) {
        if (!tryInSquare(randoms, squares, offsets, placed, trainers, s, startIdx + i, pickTrainer)) { ok = true; break; }
      }
      if (ok) n++;
    }
    return n < count;
  };
  for (const trainers of [true, false]) {
    const kind = trainers ? template.trainerPositions : template.itemPositions;
    // OBJ_POSITIONS_*: 0 repartidos, 1 en y junto a la entrada, 2 en y junto a la salida, 3 junto a la entrada, 4 junto a la salida.
    if (kind === 0) uniform(trainers);
    else if (near(trainers, kind === 1 || kind === 3 ? entrance : exit, kind === 1 || kind === 2)) uniform(trainers);
  }
  return placed.filter((p): p is MapObjectEvent => !!p);
};

/** La ronda de la Pirámide (racha / 7, en 0..19). */
export const pyramidRound = (cfg: PyramidConfig, streak: number): number => Math.min(cfg.rounds - 1, Math.floor(streak / 7) % cfg.rounds);

/** SetPickupItem: el objeto de una bola (con el azar fijo de pyramidRandoms). */
export const pickupItem = (cfg: PyramidConfig, randoms: readonly number[], floor: number, streak: number, lvl50: boolean, itemIndex: number): string => {
  const round = pyramidRound(cfg, streak);
  const seedIndex = (itemIndex & 1) * 2;
  let seed = ((((randoms[seedIndex + 1] ?? 0) & 0xffff) << 16) | ((randoms[seedIndex] ?? 0) & 0xffff)) >>> 0;
  // LocalRandom: el generador lineal del GBA (seed * 1103515245 + 24691), devuelve los 16 bits altos.
  const next = (): number => {
    seed = (Math.imul(seed, 1103515245) + 24691) >>> 0;
    return seed >>> 16;
  };
  for (let i = 0; i < Math.floor(itemIndex / 2); i++) next();
  const randVal = next() % 100;
  let i = cfg.pickupOffsets[floor] ?? 0;
  for (; i < cfg.pickupSlots.length; i++) if (randVal < (cfg.pickupSlots[i]?.[0] ?? 0)) break;
  const slot = cfg.pickupSlots[Math.min(i, cfg.pickupSlots.length - 1)]?.[1] ?? 0;
  return (lvl50 ? cfg.pickupItems.lvl50 : cfg.pickupItems.open)[round]?.[slot] ?? '';
};

/** PYRAMID_BAG_ITEMS_COUNT y MAX_PYRAMID_BAG_ITEM_CAPACITY. */
const BAG_SLOTS = 10;
const BAG_STACK = 99;

/** AddPyramidBagItem: dentro de la Pirámide solo caben 10 objetos distintos y 99 de cada uno. Fuera, nunca está llena. */
export const pyramidBagFull = (player: PlayerState, itemId: string, quantity = 1): boolean => {
  if (!player.data.frontier?.extra?.['pyramidSavedBag']) return false;
  const have = player.inventory.quantityOf(itemId as ItemId);
  if (have > 0) return have + quantity > BAG_STACK;
  return Object.values(player.data.inventory).flat().length >= BAG_SLOTS;
};
