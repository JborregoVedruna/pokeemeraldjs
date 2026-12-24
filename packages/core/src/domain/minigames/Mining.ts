/**
 * El minijuego de minería (mining_minigame.c): una pared de 12×8 con objetos y piedras enterrados. El pico quita menos tierra y
 * el martillo más, pero agrieta el doble; al octavo tramo de grieta la pared se cae y se acaba con lo que se haya sacado.
 */
export const WALL = { width: 12, height: 8 } as const;
/** Lo que se puede enterrar: su dibujo de 4×4 casillas (las que ocupa) y, si no es una piedra, el objeto que da. */
export interface MiningObject {
  readonly id: string;
  readonly item: string | null;
  readonly tiles: readonly boolean[];
}
export interface MiningConfig {
  readonly objects: readonly MiningObject[];
  /** Grupos de objetos, cada uno con lo que pesa al sortear (GetRandomMiningItem). */
  readonly rarities: readonly { readonly weight: number; readonly ids: readonly string[] }[];
  readonly sounds: {
    readonly hammer: string; readonly pickaxe: string; readonly dugUp: string; readonly collapse: string;
    readonly toolSwitch: string; readonly sparkle: string; readonly close: string;
  };
}
export type MiningTool = 'pickaxe' | 'hammer';
/** Capas de tierra: de 0 (la roca grande) a 5; en CLEARED ya no queda. */
export const CLEARED = 6;
/** Tramos de grieta que aguanta (STRESS_LEVEL_POS_MAX). */
export const MAX_STRESS = 8;

export interface Buried {
  readonly object: MiningObject;
  readonly x: number;
  readonly y: number;
}
/** El dibujo de grieta que toca pintar: cuál (0..6) y en qué tramo. */
export interface StressStep {
  readonly frame: number;
  readonly position: number;
}
export interface MiningHit {
  /** Ha dado en algo ya desenterrado: no quita tierra. */
  readonly blocked: boolean;
  readonly stress: StressStep;
  /** Los objetos que acaban de quedar a la vista (sitio en `items`). */
  readonly found: readonly number[];
}
export interface MiningOptions {
  readonly minItems: number;
  readonly maxItems: number;
  readonly stones: number;
}

type Random = (n: number) => number;
const DUG = -1;
const STONE = -2;
/** Las cuatro zonas de la pared (6×4 casillas): en cada una cabe un objeto. */
const ZONES = [[0, 0], [0, 4], [6, 0], [6, 4]] as const;

/** Lo que mide un objeto: columnas y filas con algo (MiningUtil_GetLeftValue y _GetTopValue, más uno). */
export const sizeOf = (object: MiningObject): { readonly width: number; readonly height: number } => {
  const four = [0, 1, 2, 3];
  return {
    width: four.filter((x) => four.some((y) => object.tiles[x + y * 4])).length,
    height: four.filter((y) => four.some((x) => object.tiles[x + y * 4])).length,
  };
};

/** Una partida de minería: la pared con sus capas, los objetos enterrados y lo que aguanta antes de caerse. */
export class MiningGame {
  /** La capa de tierra de cada casilla. */
  readonly layers: number[];
  readonly items: Buried[] = [];
  readonly stones: Buried[] = [];
  readonly found = new Set<number>();
  /** 0: nada; `DUG`: ya a la vista; `STONE`: una piedra; n: el objeto n-1. */
  private readonly map: number[] = Array.from({ length: WALL.width * WALL.height }, () => 0);
  private cracks = 0;
  private position = 0;

  constructor(config: MiningConfig, options: MiningOptions, private readonly random: Random) {
    this.layers = this.terrain();
    const byId = new Map(config.objects.map((o) => [o.id, o]));
    const total = config.rarities.reduce((n, r) => n + r.weight, 0);
    const count = options.minItems + random(Math.max(1, options.maxItems - options.minItems + 1));
    const zones = ZONES.map((zone, i) => ({ zone, i, order: random(1000) })).sort((a, b) => a.order - b.order).slice(0, count).sort((a, b) => a.i - b.i);
    for (const { zone: [zx, zy] } of zones) {
      let roll = random(total);
      const group = config.rarities.find((r) => (roll -= r.weight) < 0);
      const object = group && byId.get(group.ids[random(group.ids.length)] ?? '');
      if (!object) continue;
      // En el original, un `return` dentro del bucle lo deja siempre en la esquina de la zona; aquí, en cualquier sitio que quepa.
      const size = sizeOf(object);
      const at = { x: zx + random(6 - size.width + 1), y: zy + random(4 - size.height + 1) };
      this.items.push({ object, ...at });
      this.bury(object, at.x, at.y, this.items.length);
    }
    const stones = config.objects.filter((o) => o.item === null);
    for (let i = 0; i < options.stones; i++) {
      const spots = stones.map((object) => ({ object, at: this.roomFor(object) })).filter((s) => s.at.length > 0);
      const pick = spots[random(Math.max(1, spots.length))];
      if (!pick) break;
      const at = pick.at[random(pick.at.length)]!;
      this.stones.push({ object: pick.object, ...at });
      this.bury(pick.object, at.x, at.y, STONE);
    }
  }

  /** ¿Se ha venido abajo la pared? */
  get collapsed(): boolean {
    return this.position >= MAX_STRESS;
  }
  /** ¿Se han sacado ya todos los objetos? */
  get complete(): boolean {
    return this.found.size === this.items.length;
  }

  /** Entierra un objeto con su esquina en esas casillas. */
  private bury(object: MiningObject, x: number, y: number, state: number): void {
    object.tiles.forEach((on, i) => {
      if (on) this.map[x + (i % 4) + (y + Math.floor(i / 4)) * WALL.width] = state;
    });
  }

  /** CanStoneBePlacedAtXY: todas las casillas donde cabe, sin pisar nada. */
  private roomFor(object: MiningObject): { x: number; y: number }[] {
    const { width, height } = sizeOf(object);
    const out: { x: number; y: number }[] = [];
    for (let y = 0; y + height <= WALL.height; y++)
      for (let x = 0; x + width <= WALL.width; x++) {
        const cells = Array.from({ length: width * height }, (_, i) => this.map[x + (i % width) + (y + Math.floor(i / width)) * WALL.width]);
        if (cells.every((v) => v === 0)) out.push({ x, y });
      }
    return out;
  }

  /** Mining_DrawRandomTerrain: tierra media, de 3 a 7 manchas más finas y, encima, de 2 a 6 rocas grandes. */
  private terrain(): number[] {
    const { random } = this;
    const { width, height } = WALL;
    const layers = Array.from({ length: width * height }, () => 2);
    const tile = (): [number, number] => {
      const n = random(width * height);
      return [n % width, n % height];
    };
    for (let i = 3 + random(5); i > 0; i--) {
      const [ax, ay] = tile();
      // Dos esquinas que no estén en la misma fila ni columna (y siempre se acaba, aunque el azar se repita).
      let [bx, by] = tile();
      if (bx === ax) bx = (ax + 1) % width;
      if (by === ay) by = (ay + 1) % height;
      for (let y = Math.min(ay, by); y < Math.max(ay, by); y++) for (let x = Math.min(ax, bx); x < Math.max(ax, bx); x++) layers[x + y * width] = 4;
    }
    const size = 5;
    for (let i = 2 + random(5); i > 0; i--) {
      const top = random(height + size) - size;
      const left = random(width + size) - size;
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const [px, py] = [left + x, top + y];
          const corner = (x === 0 || x === size - 1) && (y === 0 || y === size - 1);
          if (!corner && px >= 0 && py >= 0 && px < width && py < height) layers[px + py * width] = 0;
        }
    }
    return layers;
  }

  /** Quita una capa de una casilla; fuera de la pared no hace nada. */
  private dig(x: number, y: number): void {
    if (x < 0 || y < 0 || x >= WALL.width || y >= WALL.height) return;
    const i = x + y * WALL.width;
    this.layers[i] = Math.min(CLEARED, this.layers[i]! + 1);
  }

  /** Terrain_Pickaxe_OverwriteTiles: las cuatro de al lado y el centro (dos veces con el pico). */
  private pick(x: number, y: number, tool: MiningTool): void {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1], [0, 0]] as const) this.dig(x + dx, y + dy);
    if (tool === 'pickaxe') this.dig(x, y);
  }

  /** Un golpe en esa casilla (Mining_UpdateTerrain y Mining_UpdateStressLevel). */
  hit(tool: MiningTool, x: number, y: number): MiningHit {
    const at = x + y * WALL.width;
    const blocked = this.map[at] === DUG;
    if (!blocked) {
      this.pick(x, y, tool);
      if (tool === 'hammer') {
        for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) this.dig(x + dx, y + dy);
        if (this.layers[at] !== CLEARED) this.pick(x, y, tool);
      }
    }
    return { blocked, stress: this.crack(tool), found: this.uncover() };
  }

  /** StressLevel_UpdateRelativeToFramePos: el martillo adelanta dos dibujos, salvo al final de cada tramo. */
  private crack(tool: MiningTool): StressStep {
    const step = { frame: this.cracks, position: this.position };
    if (this.cracks === 6) {
      this.cracks = 1;
      this.position++;
    } else this.cracks += tool === 'hammer' && this.cracks < 5 ? 2 : 1;
    return step;
  }

  /** Mining_CheckItemFound: lo que ya no tiene tierra encima. */
  private uncover(): number[] {
    const now: number[] = [];
    this.map.forEach((state, i) => {
      if (state !== 0 && this.layers[i] === CLEARED) this.map[i] = DUG;
    });
    this.items.forEach((_, i) => {
      if (this.found.has(i) || this.map.includes(i + 1)) return;
      this.found.add(i);
      now.push(i);
    });
    return now;
  }
}

/** Lo que necesita la pantalla: la partida y meter en la mochila lo encontrado (false: no cabe). */
export interface MiningController {
  readonly game: MiningGame;
  readonly sounds: MiningConfig['sounds'];
  /** Sus textos, con el cuadro propio de la minería (`mining.ownMessageBox`). */
  readonly ownMessageBox?: boolean;
  itemName(index: number): string;
  take(index: number): Promise<boolean>;
}
