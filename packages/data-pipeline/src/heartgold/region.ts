/** Johto y Kanto en el mapa de la región, los sitios donde se despierta y a los que se vuela (spawn_warp.c, pokegear_map). */
import type { HealLocation, RegionMapData, RegionMapSection } from '@pokejs/core';
import { encodeRgba } from '../lib/png';
import type { Picture } from './characters';
import type { EventFile } from './events';
import type { Frame } from './frame';
import type { Place } from './matrix';
import { mapName } from './names';
import { readPalette } from './pictures';
import type { HeartGoldSource } from './source';
import type { HeartGoldWorld } from './world';

/** Un renglón de `sSpawnPoints`. */
export interface Spawn {
  readonly blackout: boolean;
  readonly fly: boolean;
  /** Dónde se despierta uno al perder y adónde se vuela (en casillas de la matriz). */
  readonly inside: string;
  readonly outside: string;
  readonly x: number;
  readonly z: number;
}

/** Los sitios de `sSpawnPoints`. El primero es la casa del protagonista. */
export const readSpawns = (source: HeartGoldSource): Spawn[] =>
  [...source.text('src/spawn_warp.c').matchAll(/\{ FLYPOINT_\w+,\s*(TRUE|FALSE),\s*(TRUE|FALSE),\s*\d+,\s*(MAP_\w+),\s*\d+,\s*\d+,\s*(MAP_\w+),\s*(\d+),\s*(\d+),/g)].map((m) => ({
    blackout: m[1] === 'TRUE', fly: m[2] === 'TRUE', inside: m[3] ?? '', outside: m[4] ?? '', x: Number(m[5]), z: Number(m[6]),
  }));

/** El nombre en el juego de un sitio de esos: el del mapa de fuera. */
export const healId = (spawn: Pick<Spawn, 'outside'>): string => `HEAL_LOCATION_${spawn.outside.replace(/^MAP_/, '')}`;

/** Quien cura en un mapa: la enfermera, que es la que llama a `std_nurse_joy`; en casa, mamá. */
const HEALER = /^SPRITE_(PCWOMAN1|GSMAMA)$/;

/**
 * Los sitios donde se despierta: delante de quien cura (dos casillas por debajo de la enfermera, que está tras el mostrador, y una de mamá).
 * `frame`: el trozo de un mapa que se ha quedado en el juego.
 */
export const healLocations = (world: HeartGoldWorld, spawns: readonly Spawn[], eventsOf: (constant: string) => EventFile, frame: (constant: string) => Frame): HealLocation[] =>
  spawns.flatMap((spawn, i): HealLocation[] => {
    if (!spawn.blackout && !spawn.fly) return [];
    if (!world.byConstant.has(spawn.inside) || !world.byConstant.has(spawn.outside)) return [];
    const outside = frame(spawn.outside);
    const fly = { mapId: mapName(spawn.outside), x: spawn.x - outside.x, y: spawn.z - outside.z };
    const healer = (eventsOf(spawn.inside).objects ?? []).find((o) => HEALER.test(o.spriteId));
    // Los pueblos sin Centro Pokémon: solo se va volando.
    if (!healer) return [{ id: healId(spawn), mapId: fly.mapId, x: fly.x, y: fly.y, fly } as HealLocation];
    const inside = frame(spawn.inside);
    const home = i === 0;
    return [{ id: healId(spawn), mapId: mapName(spawn.inside), x: healer.x - inside.x, y: healer.z - inside.z + (home ? 1 : 2), ...(home ? { home: true } : {}), healer: healer.id, fly } as HealLocation];
  });

/** El tamaño del dibujo del mapa entero y el de la pantalla de GBA, en casillas de 8. */
const WHOLE = { columns: 47, rows: 20 } as const;
const SCREEN = { columns: 30, rows: 20 } as const;
/** Cuántas filas del dibujo hay por encima de la rejilla. */
const TOP = 2;
/** Desde qué columna se ve Kanto (Johto, desde la primera): el mapa entero no cabe en la pantalla de GBA. */
const KANTO = WHOLE.columns - SCREEN.columns;
const DIR = 'files/application/pokegear/map/pgmap_gra/pgmap_gra_';
/** La plantilla con los colores de siempre del mapa (la 63). */
const PALETTE = '00000063';

/** Dibuja `columns` columnas del mapa desde `from`. `pixels`: los puntos del PNG de casillas. */
export const drawRegion = (source: HeartGoldSource, decode: (file: Buffer) => { readonly header: { readonly width: number; readonly height: number }; readonly pixels: Uint8Array }, from: number): Buffer => {
  const { header, pixels } = decode(source.binary(`${DIR}00000010.png`));
  const screen = source.binary(`${DIR}00000011.NSCR`);
  const palette = readPalette(source.binary(`${DIR}${PALETTE}.NCLR`));
  const stride = screen.readUInt16LE(0x18) / 8;
  const [width, height, across] = [SCREEN.columns * 8, SCREEN.rows * 8, header.width / 8];
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const entry = screen.readUInt16LE(0x24 + 2 * ((y >> 3) * stride + from + (x >> 3)));
    const tile = entry & 0x3ff;
    const [px, py] = [entry & 0x400 ? 7 - (x & 7) : x & 7, entry & 0x800 ? 7 - (y & 7) : y & 7];
    const color = pixels[(Math.floor(tile / across) * 8 + py) * header.width + (tile % across) * 8 + px] ?? 0;
    rgba.set([...(palette[color] ?? [0, 0, 0]), 255], (y * width + x) * 4);
  }
  return encodeRgba(width, height, rgba);
};

/** El mapa de la región: Johto en el principal y Kanto en otro, como las Islas Sete en Rojo Fuego. */
export const regionMap = (world: HeartGoldWorld, names: ReadonlyMap<string, string>, titles: { readonly johto: string; readonly kanto: string }): RegionMapData => {
  const boxes = new Map<string, { x: number; y: number; right: number; bottom: number }>();
  const areas = new Map<string, 'johto' | 'kanto'>();
  const include = (section: string, x: number, y: number, columns: number, rows: number): void => {
    const box = boxes.get(section);
    boxes.set(section, box
      ? { x: Math.min(box.x, x), y: Math.min(box.y, y), right: Math.max(box.right, x + columns), bottom: Math.max(box.bottom, y + rows) }
      : { x, y, right: x + columns, bottom: y + rows });
  };
  const outside = (place: Place | undefined): place is Place => place !== undefined && world.matrix(place.matrix).headers !== null;
  // Los de fuera ocupan lo que ocupan de verdad: una casilla del mapa es un trozo de 32×32.
  const main = [...world.places.values()].filter((p) => world.byNumber.get(p.header)?.fields['matrixId']?.includes('_0000_'));
  for (const place of main) if (outside(place)) include(world.byNumber.get(place.header)?.fields['mapsec'] ?? '', place.column, place.row, place.columns, place.rows);
  for (const header of world.headers) {
    const section = header.fields['mapsec'] ?? '';
    const [x, y] = [Number(header.fields['worldMapX'] ?? 0), Number(header.fields['worldMapY'] ?? 0)];
    if (!boxes.has(section) && (x > 0 || y > 0)) include(section, x, y, 1, 1);
    if (!areas.has(section)) areas.set(section, header.fields['regionNo'] === 'MAP_REGION_KANTO' ? 'kanto' : 'johto');
  }
  const sections: Record<string, RegionMapSection> = {};
  const kanto: string[] = [];
  for (const [id, box] of boxes) {
    if (!id) continue;
    // La Ruta 26 y la 27, la Liga y el Monte Plateado están en las dos mitades.
    const inKanto = box.right > SCREEN.columns || (box.x >= KANTO && areas.get(id) === 'kanto');
    if (inKanto) kanto.push(id);
    sections[id] = { id, name: names.get(id) ?? '', x: box.x - (inKanto ? KANTO : 0), y: box.y, width: box.right - box.x, height: box.bottom - box.y };
  }
  return {
    image: 'ui/region_map.png', origin: { x: 0, y: TOP }, cellSize: 8, aliases: {}, irregular: {}, title: titles.johto, sections,
    playerIcons: { male: 'ui/region_map_male.png', female: 'ui/region_map_female.png' },
    areas: [{ image: 'ui/region_map_kanto.png', title: titles.kanto, sections: kanto }],
  };
};

/** Los dibujos del mapa de la región. */
export const regionPictures = (source: HeartGoldSource, decode: Parameters<typeof drawRegion>[1]): Picture[] => [
  { path: 'ui/region_map.png', png: drawRegion(source, decode, 0) }, { path: 'ui/region_map_kanto.png', png: drawRegion(source, decode, KANTO) },
];

/** El número de la Pokédex de Johto de cada especie (johtozukan.narc), por el número que tiene en HeartGold. */
export const regionalDex = (table: Buffer, species: ReadonlyMap<number, string>): Record<string, number> => {
  const out: Record<string, number> = {};
  for (let i = 1; i < table.length / 2; i++) {
    const [n, id] = [table.readUInt16LE(i * 2), species.get(i)];
    if (n > 0 && id) out[id] = n;
  }
  return out;
};

