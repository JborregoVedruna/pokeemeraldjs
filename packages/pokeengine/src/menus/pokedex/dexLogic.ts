import { feature, type EncounterTime, type FeatureConfig } from '@pokejs/core';
import type { DexData, WildArea } from './shared';

/** Cuentas de las pantallas de la Pokédex que no dibujan nada (así se pueden probar sin Phaser). */

// ---------------------------------------------------------------- el estilo

/** El estilo HeartGold y SoulSilver (`pokedex.hgss`): de qué carpeta salen sus imágenes y si van en minúsculas. */
export interface DexSkin {
  readonly theme: 'light' | 'dark';
  readonly lowercase: boolean;
}

/** El estilo que ha encendido el juego (null: el de siempre). */
export const dexSkin = (from: { readonly features?: FeatureConfig }): DexSkin | null =>
  feature(from, 'pokedex.hgss') ? { theme: feature(from, 'pokedex.hgssDark') ? 'dark' : 'light', lowercase: feature(from, 'pokedex.hgssLowercase') } : null;

/** Las imágenes que tienen también las letras en minúscula. */
const LOWERCASE = /^(list_|start_menu_|search_|menu_|scroll_|rotating_|start_button|select_button|seen_|own_|hoenn_|national_)/;

/** El nombre de una imagen de la Pokédex en el estilo que se usa. */
export const pic = (skin: DexSkin | null, name: string): string => (skin ? `hgss/${skin.theme}/${skin.lowercase && LOWERCASE.test(name) ? 'deca_' : ''}${name}` : name);

// ---------------------------------------------------------------- ÁREA

/** Los sitios que valen ahora: de un mapa con varias tablas, la que dice su variable (`getVar`) o, si no es ninguna, la primera. */
export const wildNow = (wild: readonly WildArea[], getVar: (variable: string) => number): readonly WildArea[] => {
  const chosen = new Set(wild.filter((w) => w.set && getVar(w.set.variable) === w.set.value).map((w) => w.map));
  return wild.filter((w) => (w.set ? getVar(w.set.variable) === w.set.value : !chosen.has(w.map)));
};

/** FindMapsWithMon: dónde sale una especie a una hora (null: el juego no las distingue). */
export const areasOf = (wild: readonly WildArea[], speciesId: string, time: EncounterTime | null): { readonly routes: readonly string[]; readonly spots: readonly string[] } => {
  const byMap = new Map<string, WildArea[]>();
  for (const w of wild) if (w.time !== 'always') byMap.set(w.map, [...(byMap.get(w.map) ?? []), w]);
  const shown = [...byMap.values()].flatMap((tables): WildArea[] => {
    const at = (when: string | null | undefined): WildArea | undefined => tables.find((t) => t.time === (when ?? undefined));
    const timed = tables.some((t) => t.time);
    const table = !timed ? tables[0] : !time ? at(null) ?? tables[0] : at(time.now) ?? (time.fallback ? at(time.fallback) ?? at(null) : undefined);
    return table ? [table] : [];
  });
  const found = [...shown, ...wild.filter((w) => w.time === 'always')].filter((w) => w.species.includes(speciesId));
  const sections = (kind: WildArea['kind']): string[] => [...new Set(found.filter((w) => w.kind === kind).map((w) => w.section))];
  return { routes: sections('routes'), spots: sections('spots') };
};

export const AREA_WIDTH = 32;
const AREA_HEIGHT = 20;
const FULL = 0xffff;
const EDGE = { right: 1, left: 2, bottom: 4, top: 8 } as const;
const CORNER = { topLeft: 16, bottomLeft: 32, topRight: 64, bottomRight: 128 } as const;
/** GLOW_TILE_FULL: la casilla llena de area_glow.png. */
const TILE_FULL = 16;

/**
 * BuildAreaGlowTilemap: las casillas de las zonas, llenas, y alrededor de cada una los bordes y esquinas que tocan. Devuelve
 * la casilla de area_glow.png de cada posición (0: nada).
 */
export const glowTiles = (data: Pick<DexData, 'layout' | 'glow'>, sections: ReadonlySet<string>): number[] => {
  const map = new Array<number>(AREA_WIDTH * AREA_HEIGHT).fill(0);
  // GetRegionMapSecIdAt: la rejilla del mapa empieza en la casilla (1, 2).
  data.layout.forEach((row, y) => row.forEach((id, x) => {
    if (sections.has(id)) map[(y + 2) * AREA_WIDTH + x + 1] = FULL;
  }));
  const around = [[-1, 0, EDGE.left], [1, 0, EDGE.right], [0, -1, EDGE.top], [0, 1, EDGE.bottom], [-1, -1, CORNER.topLeft], [1, -1, CORNER.topRight], [-1, 1, CORNER.bottomLeft], [1, 1, CORNER.bottomRight]] as const;
  for (let y = 0; y < AREA_HEIGHT; y++)
    for (let x = 0; x < AREA_WIDTH; x++) {
      if (map[y * AREA_WIDTH + x] !== FULL) continue;
      for (const [dx, dy, bit] of around) {
        const [tx, ty] = [x + dx, y + dy];
        const at = ty * AREA_WIDTH + tx;
        if (tx < 0 || ty < 0 || tx >= AREA_WIDTH || ty >= AREA_HEIGHT || map[at] === FULL) continue;
        map[at] = (map[at] ?? 0) | bit;
      }
    }
  return map.map((bits) => {
    if (bits === FULL) return TILE_FULL;
    // Una esquina sobra si ya hay un borde a su lado.
    if (bits & EDGE.left) bits &= ~(CORNER.topLeft | CORNER.bottomLeft);
    if (bits & EDGE.right) bits &= ~(CORNER.topRight | CORNER.bottomRight);
    if (bits & EDGE.top) bits &= ~(CORNER.topLeft | CORNER.topRight);
    if (bits & EDGE.bottom) bits &= ~(CORNER.bottomLeft | CORNER.bottomRight);
    return data.glow[bits] ?? 0;
  });
};

// ---------------------------------------------------------------- GRITO

export const WAVE_HEIGHT = 56;
const NEEDLE_MIN = 32;
const NEEDLE_STEP = 5;
/** El número con signo que cabe en 8 bits, como un `s8` de C. */
const signed = (v: number): number => ((v & 0xff) << 24) >> 24;

/** Altura de la onda para una amplitud de 8 bits (DrawWaveformSegment): 28 en silencio. */
export const waveY = (amplitude: number): number => Math.min(WAVE_HEIGHT - 1, Math.floor(((amplitude + 127) & 0xff) / 4.5));

/** La aguja del medidor (SpriteCB_CryMeterNeedle): de 32 (reposo, a la izquierda) a -32. */
export class CryNeedle {
  rotation = NEEDLE_MIN;
  private target = NEEDLE_MIN;
  private step = 0;

  /** A qué ángulo tiene que ir la aguja. */
  private aim(offset: number): void {
    const to = (NEEDLE_MIN - signed(offset)) & 0xff;
    this.target = to > NEEDLE_MIN && to < 0xe0 ? -NEEDLE_MIN : signed(to);
    this.step = NEEDLE_STEP;
  }
  /** `state`: 0 en silencio y de 1 a 8 mientras suena; `wave`, las 16 muestras del momento. */
  update(state: number, wave: ArrayLike<number>): void {
    if (state === 0) {
      this.target = NEEDLE_MIN;
      if (this.rotation > 0) {
        if (this.step !== 1) this.step = Math.max(1, this.step - 1);
      } else this.step = NEEDLE_STEP;
    } else if (state === 2) this.aim((Math.max(0, ...Array.from(wave, signed)) * 208) / 256);
    else if (state === 6) this.aim((((wave[10] ?? 0) & 0xff) * 208) / 256);
    const side = Math.sign(this.target - this.rotation);
    if (side === 0) return;
    this.rotation += side * this.step;
    if ((this.target - this.rotation) * side < 0) {
      this.rotation = this.target;
      this.target = 0;
    }
  }
}

// ---------------------------------------------------------------- BÚSQUEDA

export const TOP_ITEMS = ['search', 'shift', 'cancel'] as const;
export type TopItem = (typeof TOP_ITEMS)[number];
const SEARCH_ITEMS = ['name', 'color', 'type1', 'type2', 'order', 'mode', 'ok'] as const;
export type SearchItem = (typeof SEARCH_ITEMS)[number];

type Direction = 'left' | 'right' | 'up' | 'down';

/** sSearchMovementMap_*: a dónde va el cursor; al cambiar la lista solo cuentan el orden, el modo y OK. */
export const searchMove = (item: SearchItem, direction: Direction, top: TopItem, national: boolean): SearchItem | null => {
  if (direction === 'left') return item === 'type2' ? 'type1' : null;
  if (direction === 'right') return item === 'type1' ? 'type2' : null;
  const column: SearchItem[] = [...(top === 'search' ? (['name', 'color', 'type1'] as const) : []), 'order', ...(national ? (['mode'] as const) : []), 'ok'];
  return column[column.indexOf(item === 'type2' ? 'type1' : item) + (direction === 'up' ? -1 : 1)] ?? null;
};

