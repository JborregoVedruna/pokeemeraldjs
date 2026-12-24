import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildEngine } from '../cc/engine';
import type { Rgb } from './png';

/** Cómo está una casilla de 8×8 (o una paleta) desde cierto fotograma de su ciclo. */
export interface Change<T> { readonly at: number; readonly value: T }

/** Lo que se mueve en un par de juegos de casillas. Cada contador vuelve a empezar a su aire. */
export interface TilesetTimeline {
  /** Cada cuántos fotogramas vuelve a empezar el contador del primario y el del secundario. */
  readonly periods: readonly [number, number];
  /** Casilla (0–1023) → sus dibujos (32 bytes, 4 bits por píxel) a lo largo del ciclo. */
  readonly tiles: ReadonlyMap<number, readonly Change<Uint8Array>[]>;
  /** Paleta (0–15) → sus colores a lo largo del ciclo. */
  readonly palettes: ReadonlyMap<number, readonly Change<readonly Rgb[]>[]>;
}

type Callback = string | null;

/** Cuántas casillas y paletas son del primario. */
interface Own { readonly tiles: number; readonly palettes: number }

interface Game { HostStart(primary: number, secondary: number): number; HostFrame(): void; HostPalettes(): number; reset(): void }

const TILE_BYTES = 32;
const PALETTE_BYTES = 32;
const UNTOUCHED = 0xee;

/** Un color del GBA (15 bits) en sus tres componentes de 8. */
const rgb = (color: number): Rgb => [0, 5, 10].map((s) => { const v = (color >> s) & 31; return (v << 3) | (v >> 2); }) as unknown as Rgb;

/**
 * Las animaciones de las casillas (tileset_anims.c), sacadas de ejecutar su código: el mar, las flores, las cascadas, las banderas… Se
 * compila una vez y se pregunta por cada par de juegos de casillas.
 */
export class TileAnimations {
  private readonly game: Game;
  private readonly callbacks: readonly Callback[];
  private readonly callbackOf = new Map<string, Callback>();
  private readonly u8: Uint8Array;
  private readonly u16: Uint16Array;
  private readonly vram: number;
  private readonly image: Uint8Array;
  private readonly base: number;
  private readonly cache = new Map<string, TilesetTimeline>();

  /** @param root El decompilado. */
  constructor(root: string) {
    const headers = readFileSync(join(root, 'src/data/tilesets/headers.h'), 'utf8');
    for (const m of headers.matchAll(/const struct Tileset (gTileset_\w+)\s*=\s*\{([\s\S]*?)\n\};/g)) {
      this.callbackOf.set(m[1] ?? '', /\.callback\s*=\s*(InitTilesetAnim_\w+)/.exec(m[2] ?? '')?.[1] ?? null);
    }
    this.callbacks = [null, ...new Set([...this.callbackOf.values()].filter((c): c is string => c !== null))];
    const engine = buildEngine(root, {
      glue: 'tilesetAnims.c', units: ['graphics.c'], roots: ['HostStart', 'HostFrame', 'HostPalettes'], defines: ['EMERALD 1'],
      generated: ['#include "global.h"', '#include "tileset_anims.h"', `void (*const gHostCallbacks[])(void) = { ${this.callbacks.map((c) => c ?? 'NULL').join(', ')} };`, ''].join('\n'),
    });
    const { memory } = engine.meta;
    const buffer = new ArrayBuffer(Math.ceil((memory.roEnd + 0x1000) / 0x10000) * 0x10000);
    this.u8 = new Uint8Array(buffer);
    this.u16 = new Uint16Array(buffer);
    const u32 = new Uint32Array(buffer);
    this.vram = memory.vram;
    this.image = engine.image;
    this.base = memory.rw;
    const copy = (s: number, d: number, count: number, wide: boolean, fixed: boolean): number => {
      const [to, bits] = wide ? [u32, 2] : [this.u16, 1];
      for (let i = 0; i < count; i++) to[(d >> bits) + i] = to[(s >> bits) + (fixed ? 0 : i)] ?? 0;
      return 0;
    };
    const host: Record<string, (...args: number[]) => number> = {
      CpuSet: (s = 0, d = 0, c = 0) => copy(s, d, c & 0x1fffff, (c & 0x4000000) !== 0, (c & 0x1000000) !== 0),
      HostDma: (_n = 0, s = 0, d = 0, c = 0) => copy(s, d, c & 0xffff, false, false),
    };
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- lo acaba de escribir el compilador.
    this.game = new Function('memory', 'H', engine.code)(buffer, host) as Game;
  }

  /**
   * Lo que se mueve en un par primario/secundario (gTileset_*), en su ciclo ya en marcha.
   * @param own Cuántas casillas y paletas tiene el primario: las demás van con el contador del secundario.
   */
  of(primary: string, secondary: string, own: Own): TilesetTimeline {
    const pair = [primary, secondary].map((t) => this.callbackOf.get(t) ?? null) as [Callback, Callback];
    const key = [...pair, own.tiles, own.palettes].join('+');
    const known = this.cache.get(key);
    if (known) return known;
    const timeline = this.run(pair, own);
    this.cache.set(key, timeline);
    return timeline;
  }

  /** Lleva las animaciones dos vueltas enteras de cada contador y apunta, en la segunda, lo que cambia. */
  private run([primary, secondary]: readonly [Callback, Callback], own: Own): TilesetTimeline {
    // Un dibujo que no sale en ninguno: así se nota también lo que se queda en blanco.
    this.u8.fill(UNTOUCHED, this.vram, this.vram + 0x8000);
    this.u8.set(this.image, this.base);
    this.game.reset();
    const max = this.game.HostStart(this.callbacks.indexOf(primary), this.callbacks.indexOf(secondary));
    const periods: [number, number] = [(max & 0xffff) || 1, (max >>> 16) || 1];
    const palettes = this.game.HostPalettes();
    const tiles = new Map<number, Change<Uint8Array>[]>();
    const colors = new Map<number, Change<readonly Rgb[]>[]>();
    const total = Math.max(...periods) * 2;
    const before = new Uint8Array(0x8000 + 0x200).fill(UNTOUCHED, 0, 0x8000);
    const look = (frame: number): void => {
      for (let i = 0; i < 1024; i++) {
        const at = this.vram + i * TILE_BYTES;
        if (!this.same(before, i * TILE_BYTES, at)) this.note(tiles, i, frame, this.u8.slice(at, at + TILE_BYTES));
      }
      for (let p = 0; p < 16; p++) {
        const at = palettes + p * PALETTE_BYTES;
        if (!this.same(before, 0x8000 + p * PALETTE_BYTES, at)) {
          this.note(colors, p, frame, Array.from({ length: 16 }, (_, c) => rgb(this.u16[(at >> 1) + c] ?? 0)));
        }
      }
      before.set(this.u8.subarray(this.vram, this.vram + 0x8000));
      before.set(this.u8.subarray(palettes, palettes + 0x200), 0x8000);
    };
    for (let frame = 1; frame <= total; frame++) {
      this.game.HostFrame();
      look(frame);
    }
    const settled = <T>(changes: ReadonlyMap<number, readonly Change<T>[]>, first: number): Map<number, Change<T>[]> => {
      const out = new Map<number, Change<T>[]>();
      for (const [id, list] of changes) {
        // Lo que hay en la segunda vuelta: lo que quedó de la primera y sus cambios.
        const period = periods[id < first ? 0 : 1];
        const start = [...list].reverse().find((c) => c.at <= period) ?? list[0];
        const inside = list.filter((c) => c.at > period && c.at < period * 2).map((c) => ({ at: c.at - period, value: c.value }));
        if (start) out.set(id, [{ at: 0, value: start.value }, ...inside]);
      }
      return out;
    };
    return { periods, tiles: settled(tiles, own.tiles), palettes: settled(colors, own.palettes) };
  }

  /** Si lo que había en esas 32 posiciones sigue igual. */
  private same(before: Uint8Array, from: number, at: number): boolean {
    for (let i = 0; i < TILE_BYTES; i++) if (before[from + i] !== this.u8[at + i]) return false;
    return true;
  }

  /** Apunta un cambio. */
  private note<T>(changes: Map<number, Change<T>[]>, id: number, at: number, value: T): void {
    const list = changes.get(id);
    if (list) list.push({ at, value });
    else changes.set(id, [{ at, value }]);
  }
}
