/** La Zona Safari (safari_zone.c y safari_zone_encounters.c): sus doce zonas ya dibujadas, los objetos que se ponen en ellas y los Pokémon de cada una. */
import type { AreaObjectKind, AreaObjectLook, AreaObjectType, AreaWild, MapBlock, MapBlocks, MapTile, SafariAreasConfig } from '@pokejs/core';
import type { Picture } from './characters';
import { encodeRgba } from '../lib/png';
import { drawCell } from './cells';
import type { Frame } from './frame';
import { speciesId } from './ids';
import { LAND_SIZE, UNITS, groundUnder } from './land';
import { unpackLz } from './lz';
import type { MachineSheet } from './machines';
import { NO_LAND, type Matrix, type Place } from './matrix';
import { animationsIn, drawProp, propSheet } from './props';
import { paintScreen } from './screens';
import { cut } from './pictures';
import type { HeartGoldSource } from './source';
import { readAnimations } from './scene3d';
import { texturesOf, type Texture } from './textures';
import type { HeartGoldWorld } from './world';

/** Dónde está cada cosa en el decompilado. */
const FILES = { header: 'include/constants/safari.h', zone: 'src/safari_zone.c', objects: 'src/safari_zone_encounters.c', models: 'include/constants/buildmodel.h', wild: 'files/arc/safari_enc.json', screens: 'a/1/6/6' } as const;
/** El mapa donde se juega. */
export const SAFARI_MAP = 'MAP_SAFARI_ZONE_ENTRANCE_EXTERIOR';
/** El terreno de la zona 0; las demás van seguidas. */
const FIRST_LAND = 652;
/** Las zonas a lo ancho y a lo largo. */
const [COLUMNS, ROWS] = [3, 2] as const;
/** Las filas de abajo de una zona en las que puede asomar lo alto de la que tiene debajo. */
const SEAM = 3;
/** Cuánto sube en pantalla cada unidad de altura (como en scenery.ts). */
const RISE = 0.75;
/** Las tasas del mapa de la zona: en la hierba, navegando y pescando. */
const RATES = { land: 20, surf: 15, rod: 100 } as const;
/** En qué suelo se puede poner algo, en tierra: normal, arena y barro. */
const FREE: ReadonlySet<number> = new Set([0, 33, 164, 168]);
/** Los lotes de objetos y en qué orden llegan según la última cifra del número del jugador (asm/safari_decoration_data.s). */
const LOTS = [[0, 1, 2, 19, 20, 12], [3, 4, 5, 13, 14, 17], [6, 7, 8, 21, 22, 23], [9, 10, 11, 15, 16, 18]] as const;
const ORDER = [0, 0, 0, 1, 1, 1, 2, 2, 3, 3].map((first) => [0, 1, 2, 3].map((i) => (first + i) % 4));
/** getObjectLevelBoost: hasta qué decena de días llega cada escalón, por clase de objeto. */
const GROWTH = [[1, 5, 10, 15, 20], [2, 6, 11, 16, 21], [3, 7, 12, 17, 22], [4, 8, 13, 18, 23]] as const;
/** Lo que el guarda espera entre llamada y llamada, en minutos de juego. */
const WAIT = 180;
/** Los dibujos que se sacan de un objeto que se mueve, como mucho. */
const DRAWINGS = 8;

/** ¿Trae el decompilado la Zona Safari? */
export const hasSafari = (source: HeartGoldSource): boolean => source.exists(FILES.zone);

/** Las constantes del Safari. */
const constantsOf = (source: HeartGoldSource): ReadonlyMap<string, number> => source.constants(FILES.header);

/** Los conjuntos de zonas con los que se puede empezar (sSafariZoneDefaultAreaSets). */
export const readAreaSets = (source: HeartGoldSource): number[][] => {
  const constants = constantsOf(source);
  const table = /sSafariZoneDefaultAreaSets[^=]*= \{([\s\S]*?)\n\};/.exec(source.text(FILES.zone))?.[1] ?? '';
  return [...table.matchAll(/\{([^}]*)\}/g)].map((row) => [...(row[1] ?? '').matchAll(/SAFARI_ZONE_AREA_\w+/g)].map((m) => constants.get(m[0]) ?? 0));
};

/** La matriz con las primeras zonas de siempre en los huecos que el juego rellena al entrar. */
export const filledMatrix = (source: HeartGoldSource, matrix: Matrix): Matrix => {
  const first = readAreaSets(source)[0] ?? [];
  let next = 0;
  return { ...matrix, lands: matrix.lands.map((land) => (land === NO_LAND && next < first.length ? FIRST_LAND + (first[next++] ?? 0) : land)) };
};

/** Un objeto como viene en la tabla: el modelo, si va en el agua, lo que ocupa, si cambia con el protagonista y su clase. */
interface ObjectRow { readonly model: number; readonly water: boolean; readonly width: number; readonly height: number; readonly own: boolean; readonly type: AreaObjectType }

/** La tabla de objetos (sObjects). */
export const readObjects = (source: HeartGoldSource): ObjectRow[] => {
  const [constants, models] = [constantsOf(source), source.constants(FILES.models)];
  return [...source.text(FILES.objects).matchAll(/\[SAFARI_ZONE_OBJECTID_\w+\]\s*= \{ (\w+),\s*(\w+),\s*(\d+), (\d+), (\w+),\s*(\w+)\s*\}/g)].map(([, model = '', water, width, height, own, type = '']) => ({
    model: models.get(model) ?? 0, water: water === 'TRUE', width: Number(width), height: Number(height), own: own === 'TRUE', type: (constants.get(type) ?? 0) as AreaObjectType,
  }));
};

/** El dibujo de un objeto: su lámina, con todos los momentos de su animación si se mueve. */
const lookOf = (source: HeartGoldSource, model: number, sheets: MachineSheet[]): AreaObjectLook => {
  const file = source.narc('a/0/4/0')[model];
  if (!file) throw new Error(`no está el objeto ${model} de la Zona Safari`);
  const set = texturesOf(file);
  if (!set) throw new Error(`el objeto ${model} de la Zona Safari no lleva texturas`);
  const files = animationsIn(source, 'a/1/0/7', model);
  const length = readAnimations(files).frames ?? 1;
  // Uno cada pocos fotogramas, hasta ocho por vuelta.
  const step = length > 1 ? Math.max(1, Math.round(length / DRAWINGS)) : 1;
  const count = length > 1 ? Math.min(DRAWINGS, Math.ceil(length / step)) : 1;
  const drawings = Array.from({ length: count }, (_, i) => drawProp(file, set, RISE, { animations: files, frame: i * step }));
  const { sheet, ...box } = propSheet(drawings);
  const image = `safari/object_${model}.png`;
  sheets.push({ path: image, ...sheet });
  return { image, ...box, drawings: count, ticks: step };
};

/** Los objetos que se pueden poner, y sus láminas. */
export const extractObjects = (source: HeartGoldSource): { readonly objects: readonly AreaObjectKind[]; readonly sheets: readonly MachineSheet[] } => {
  const sheets: MachineSheet[] = [];
  // El de la protagonista es el modelo siguiente.
  const objects = readObjects(source).map(({ model, own, ...kind }): AreaObjectKind => ({ ...kind, looks: own ? [lookOf(source, model, sheets), lookOf(source, model + 1, sheets)] : [lookOf(source, model, sheets)] }));
  return { objects, sheets };
};

/** Un Pokémon de los ficheros de encuentros. */
interface WildMon { readonly species: string; readonly level: number }
/** Unos Pokémon a cada hora. */
type ByHour<T> = { readonly morn: T; readonly day: T; readonly nite: T };
interface WildGroup {
  readonly mons: ByHour<readonly WildMon[]>;
  readonly bonus_mons: readonly (ByHour<WildMon> & { readonly conditions: readonly { readonly object_type: string; readonly count: number }[] })[];
}
type WildArea = { readonly area: string } & Readonly<Record<'land' | 'surf' | 'oldrod' | 'goodrod' | 'superrod', WildGroup>>;

/** Los Pokémon de cada zona. */
export const readAreaWild = (source: HeartGoldSource): AreaWild[][] => {
  const constants = constantsOf(source);
  const mon = ({ species, level }: WildMon): readonly [string, number] => [speciesId(species), level];
  /** Lo mismo a sus tres horas, en orden. */
  const hours = <T, U>(value: ByHour<T>, map: (one: T) => U): U[] => [value.morn, value.day, value.nite].map(map);
  const methods = [['land', 'land', RATES.land], ['surf', 'water', RATES.surf], ['oldrod', 'fishing_old', RATES.rod], ['goodrod', 'fishing_good', RATES.rod], ['superrod', 'fishing_super', RATES.rod]] as const;
  const out: AreaWild[][] = [];
  for (const entry of source.json<{ encounters: WildArea[] }>(FILES.wild).encounters) {
    out[constants.get(entry.area) ?? 0] = methods.map(([name, method, rate]) => ({
      method, rate, usual: hours(entry[name].mons, (mons) => mons.map(mon)),
      bonus: entry[name].bonus_mons.map((bonus) => ({ needs: bonus.conditions.map((c) => ({ type: (constants.get(c.object_type) ?? 0) as AreaObjectType, level: c.count })), mons: hours(bonus, mon) })),
    }));
  }
  return out;
};

/** Las reglas de la zona. `section`: su sitio en el mapa de la región; `flag`: el nombre de la bandera de cada llamada. */
export const safariAreas = (source: HeartGoldSource, map: string, section: string, scripts: SafariAreasConfig['scripts'], flag: (call: string) => string): SafariAreasConfig => {
  const constants = constantsOf(source);
  return {
    map, kinds: constants.get('NUM_SAFARI_ZONE_AREAS') ?? 0, starts: readAreaSets(source), most: constants.get('SAFARI_ZONE_MAX_OBJECTS') ?? 0,
    objects: extractObjects(source).objects, lots: LOTS, order: ORDER, growth: GROWTH, waitMinutes: WAIT, section, tests: ['geodude', 'sandshrew'], story: 'VAR_UNK_4057',
    calls: { test: flag('test'), first: flag('first'), more: flag('more'), last: flag('last'), all: flag('all'), news: flag('news') }, changed: 'FLAG_UNK_99D', scripts,
  };
};

/** Lo que hace falta de quien saca los mapas: las casillas de un trozo y pintarlas en la hoja. */
export interface BlockPainter {
  /** Las casillas de un sitio. */
  tiles(place: Place, frame: Frame): readonly MapTile[];
  /** Pinta las filas de un sitio, desde la `from`, y devuelve sus números en la hoja. */
  paint(place: Place, tiles: readonly MapTile[], from: number): number[];
  /** ¿Tapa en algo al jugador ese metatile? */
  covers(id: number): boolean;
}

/** Dónde se puede poner algo en una zona: una letra por casilla con su altura, mayúscula en el agua. */
export const groundOf = (world: HeartGoldWorld, land: number, tiles: readonly MapTile[]): string => {
  const { behaviors, plates } = world.land(land);
  const half = (LAND_SIZE * UNITS) / 2;
  const heights = tiles.map((_, i) => Math.round(groundUnder(plates, (i % LAND_SIZE) * UNITS + UNITS / 2 - half, Infinity, Math.floor(i / LAND_SIZE) * UNITS + UNITS / 2 - half) ?? 0));
  // Las alturas que hay, de menor a mayor: a cada una, su letra.
  const levels = [...new Set(heights)].sort((a, b) => a - b);
  return tiles.map(({ collision, elevation }, i) => {
    if (collision !== 0) return '.';
    const letter = String.fromCharCode(97 + levels.indexOf(heights[i] ?? 0));
    return elevation === 1 ? letter.toUpperCase() : FREE.has(behaviors[i] ?? 0) ? letter : '.';
  }).join('');
};

/** Las doce zonas ya dibujadas, y lo que cambia en sus últimas filas según lo que tengan debajo. */
export const blocksOf = (world: HeartGoldWorld, place: Place, painter: BlockPainter): MapBlocks => {
  const matrix = world.matrix(place.matrix);
  const count = constantsOf(world.source).get('NUM_SAFARI_ZONE_AREAS') ?? 0;
  /** Un sitio de una zona sola, con otra cosa debajo y, si se dice, otra zona a los dos lados. */
  const alone = (land: number, below: number, beside = NO_LAND): Place => {
    const name = `safari_${land}_${below}_${beside}`;
    world.invent(name, { width: 3, height: 2, headers: null, lands: [beside, land, beside, NO_LAND, below, NO_LAND] });
    return { name, header: place.header, matrix: name, column: 1, row: 0, columns: 1, rows: 1 };
  };
  const frame: Frame = { x: LAND_SIZE, z: 0, width: LAND_SIZE, height: LAND_SIZE };
  // Lo que hay debajo de los huecos de abajo, que no cambia.
  const fixed = Array.from({ length: COLUMNS }, (_, c) => matrix.lands[(place.row + ROWS) * matrix.width + place.column + c] ?? NO_LAND);
  const known: MapTile[] = [];
  const index = new Map<string, number>();
  const seams: Record<string, readonly number[]> = {};
  const sides: { readonly left: Record<string, readonly number[]>; readonly right: Record<string, readonly number[]> } = { left: {}, right: {} };
  const blocks = Array.from({ length: count }, (_, area): MapBlock => {
    const land = FIRST_LAND + area;
    const tiles = painter.tiles(alone(land, land), frame);
    const metatileIds = painter.paint(alone(land, land), tiles, 0);
    // Con cada cosa que puede tener debajo, solo se dibujan las últimas filas.
    const usual = metatileIds.slice(-SEAM * LAND_SIZE).join();
    for (const [name, below] of [...Array.from({ length: count }, (_, b) => [String(b), FIRST_LAND + b] as const), ...[...new Set(fixed)].map((id) => [`land${id}`, id] as const)]) {
      const seam = painter.paint(alone(land, below), tiles, LAND_SIZE - SEAM);
      if (seam.join() !== usual) seams[`${area}/${name}`] = seam;
    }
    // Con cada zona pegada a los lados, solo cambian la primera columna y la última.
    for (let other = 0; other < count; other++) {
      const joined = painter.paint(alone(land, land, FIRST_LAND + other), tiles, 0);
      for (const [name, at] of [['left', 0], ['right', LAND_SIZE - 1]] as const) {
        /** Los números de esa columna. */
        const column = (ids: readonly number[]): number[] => Array.from({ length: LAND_SIZE }, (_, row) => ids[row * LAND_SIZE + at] ?? 0);
        if (column(joined).join() !== column(metatileIds).join()) sides[name][`${area}/${other}`] = column(joined);
      }
    }
    return {
      metatileIds,
      tiles: tiles.map((tile) => {
        const key = JSON.stringify(tile);
        if (!index.has(key)) index.set(key, known.push(tile) - 1);
        return index.get(key) ?? 0;
      }),
      ground: groundOf(world, land, tiles),
    };
  });
  const used = new Set([...blocks.flatMap((b) => b.metatileIds), ...[seams, sides.left, sides.right].flatMap((one) => Object.values(one).flat())]);
  return {
    size: LAND_SIZE, tiles: known, blocks, seams, sides, covers: [...used].filter((id) => painter.covers(id)).sort((a, b) => a - b),
    spots: Array.from({ length: COLUMNS * ROWS }, (_, i) => ({ x: (i % COLUMNS) * LAND_SIZE, y: Math.floor(i / COLUMNS) * LAND_SIZE, below: i + COLUMNS < COLUMNS * ROWS ? i + COLUMNS : `land${fixed[i % COLUMNS]}` })),
  };
};

/** Los textos: los nombres de las zonas y de los objetos, y los de las dos pantallas. */
export const safariTexts = (bank: (id: string) => readonly string[], fit: (raw: string) => string): Record<string, string> => {
  const [board, objects] = [bank('0429'), bank('0430')];
  // Aquí no hay cuadro de diálogo que suba los renglones: son saltos de línea.
  const line = (raw: string): string => fit(raw).replace(/\\[nl]/g, '\n');
  /** Unos textos seguidos, numerados desde cero. */
  const numbered = (key: string, list: readonly string[], from: number, count: number): [string, string][] => list.slice(from, from + count).map((raw, i) => [`${key}.${i}`, line(raw)]);
  const said = { what: 0, which: 1, where: 2, removed: 3, back: 4, quit: 6, swap: 7, sort: 8 };
  const list = { place: 0, left: 2, full: 3, space: 4, land: 5, water: 6 };
  return {
    ...Object.fromEntries([...numbered('safariAreas', board, 16, 12), ...numbered('safariObjects', objects, 14, 24), ...numbered('safariObjects.about', objects, 38, 24)]),
    ...Object.fromEntries(Object.entries(said).map(([id, n]) => [`safariBoard.${id}`, line(board[n] ?? '')])),
    ...Object.fromEntries(Object.entries(list).map(([id, n]) => [`safariList.${id}`, line(objects[n] ?? '')])),
  };
};

/** Los dibujos de las dos pantallas: el tablero verde con sus seis huecos, el de madera y las miniaturas de las zonas. */
export const safariPictures = (source: HeartGoldSource): Picture[] => {
  const files = source.narc(FILES.screens).map(unpackLz);
  const file = (n: number): Buffer => files[n] ?? Buffer.alloc(0);
  const picture = (name: string, { width, height, rgba }: Texture): Picture => ({ path: `safari/${name}.png`, png: encodeRgba(width, height, rgba) });
  // Las miniaturas, en dos filas de seis.
  const icons = Array.from({ length: 12 }, (_, i) => drawCell({ tiles: file(18 + i), palette: file(15), cells: file(16) }, 0, 64));
  const strip = new Uint8Array(64 * 6 * 64 * 2 * 4);
  icons.forEach(({ rgba }, i) => {
    for (let y = 0; y < 64; y++) strip.set(rgba.subarray(y * 64 * 4, (y + 1) * 64 * 4), ((Math.floor(i / 6) * 64 + y) * 384 + (i % 6) * 64) * 4);
  });
  const screen = (palette: number, tiles: number, map: number): Texture => paintScreen({ palette: file(palette), tiles: file(tiles), screen: file(map) });
  return [picture('board', cut(screen(5, 6, 10), 8, 0, 240, 160)), picture('wood', cut(screen(5, 6, 7), 8, 0, 240, 160)), picture('list', cut(screen(0, 1, 2), 8, 0, 240, 160)), picture('areas', { width: 384, height: 128, rgba: strip })];
};
