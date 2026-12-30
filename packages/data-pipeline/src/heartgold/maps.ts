/** Un mapa de HeartGold entero, tal como lo lee el motor: su JSON, sus capas de Tiled y su hoja de casillas. */
import type { EncounterTable, MapConnection, MapEvent, MapId, MapTile, TileBehavior, WorldMapData } from '@pokejs/core';
import { BEHAVIORS, elevationOf } from './behaviors';
import { deckOf, raiseBridges, waterNear } from './bridges';
import { eventConstants } from './scripts';
import { eventsOf, type EventFile, type Pickups } from './events';
import { frameOf, isOutside, reachable, type Frame } from './frame';
import type { MapHeader } from './headers';
import { MACHINE_VARS, RIDE_SCRIPT } from './ids';
import { LAND_SIZE, UNITS } from './land';
import { machinesOf, type MachineSheet, type MapMachines } from './machines';
import type { Place } from './matrix';
import { mapName } from './names';
import type { ScriptRefs } from './refs';
import type { Scenery } from './scenery';
import { columnsFor, MetatileBook, splitTile, tileMoments, type PieceAnimation } from './tiles';
import { SAFARI_MAP, blocksOf, extractObjects, hasSafari, readAreaWild, type BlockPainter } from './safariZone';
import type { HeartGoldWorld, Side } from './world';
import type { View } from './project';

/** Comportamientos que ya sacan del mapa por sí solos; en una salida con otro, se sale al pisarla. */
const LEAVES: ReadonlySet<TileBehavior> = new Set<TileBehavior>(['door', 'arrow_warp', 'warp_pad', 'stairs_up_left', 'stairs_up_right']);

const SIDES: readonly Side[] = ['up', 'down', 'left', 'right'];

const MAP_TYPES: Readonly<Record<string, string>> = {
  MAP_TYPE_INTERIOR: 'indoor', MAP_TYPE_CAVE: 'underground', MAP_TYPE_ROUTE: 'route', MAP_TYPE_CITY_TOWN: 'town', MAP_TYPE_UNDERGROUND: 'underground',
};

/** El tiempo de cada mapa (`weather` de la cabecera) en el motor. */
const WEATHER: Readonly<Record<string, string>> = { 1: 'rain', 5: 'snow' };
/** El `weather` de las cuevas a oscuras, que piden Destello. */
const DARK = '11';
/** El gimnasio de Iris, a oscuras (GymmickInit_Ecruteak): alumbran las médium que llevan una vela, y lo que alumbra cada una (gym04spot), en puntos. */
const CANDLELIT = { code: 'T27GYM0101', lights: { itako: 40 } } as const;
/** Las luces de un mapa a oscuras por el código de su cabecera, o nada si se ve entero. */
export const lightsOf = (code: string): Pick<WorldMapData, 'lights'> => (code === CANDLELIT.code ? { lights: CANDLELIT.lights } : {});

/** Los fondos de combate que no se deducen de la casilla: los de la Liga. */
const BATTLE_SCENES: ReadonlySet<string> = new Set(['BATTLE_BG_WILL', 'BATTLE_BG_KOGA', 'BATTLE_BG_BRUNO', 'BATTLE_BG_KAREN', 'BATTLE_BG_LANCE']);

/** Lo que hace falta de todo el juego para sacar un mapa. */
export interface MapContext {
  readonly world: HeartGoldWorld;
  readonly scenery: Scenery;
  readonly refs: ScriptRefs;
  readonly pickups: Pickups;
  readonly encounters: ReadonlyMap<string, readonly EncounterTable[]>;
  /** El nombre de cada zona (`MAPSEC_*`). */
  readonly sections: ReadonlyMap<string, string>;
  /** El nombre de una música del original en el juego. */
  readonly music: (constant: string) => string | null;
  readonly warn: (message: string) => void;
}

/** Un mapa sacado. */
export interface ExtractedMap {
  readonly data: WorldMapData;
  readonly tiled: unknown;
  readonly sheet: ReturnType<MetatileBook['sheet']>;
  /** Lo que se mueve en la hoja. */
  readonly animations: readonly PieceAnimation[];
  /** Las láminas de sus mecanismos. */
  readonly machineSheets: readonly MachineSheet[];
}

/** El fichero de eventos de una cabecera. */
export const eventFile = (header: MapHeader): string => `files/fielddata/eventdata/zone_event/${(header.fields['eventsBank'] ?? '').replace(/^NARC_zone_event_/, '').replace(/_bin$/, '')}.json`;

/** La lava del gimnasio de Endrino. */
const LAVA = 44;

/** Las casillas de un mapa: si se pasa, su altura y qué hace. Dentro, solo se pasa por lo que se puede alcanzar (`open`). En una puerta se entra aunque el original la tenga cerrada. */
const tilesOf = (world: HeartGoldWorld, place: Place, frame: Frame, exits: ReadonlySet<string>, open: ReadonlySet<string> | null): MapTile[] => {
  const matrix = world.matrix(place.matrix);
  return Array.from({ length: frame.width * frame.height }, (_, i) => {
    const [x, z] = [frame.x + (i % frame.width), frame.z + Math.floor(i / frame.width)];
    const tile = world.tile(matrix, x, z);
    const own = BEHAVIORS[tile?.behavior ?? 0] ?? 'normal';
    const exit = exits.has(`${x},${z}`);
    // En la lava no se pisa: solo se cruza en una plataforma.
    const blocked = !exit && (tile?.behavior === LAVA || (tile?.blocked ?? true) || (open !== null && open.size > 0 && !open.has(`${x},${z}`)));
    const behavior = exit && !LEAVES.has(own) ? 'warp_pad' : own;
    return { collision: blocked ? 1 : 0, elevation: elevationOf(tile?.behavior ?? 0, blocked), behavior } as MapTile;
  });
};

/** Lo que se ve más allá del mapa: fuera, el trozo de 2×2 cerrado que más se repite en la orilla (árboles, rocas o agua); dentro, negro. */
export const borderOf = (tiles: readonly MapTile[], ids: readonly number[], width: number, height: number, outside: boolean): number[] => {
  if (!outside) return [0, 0, 0, 0];
  const seen = new Map<string, number>();
  const RING = 4;
  for (let y = 0; y + 1 < height; y += 2) for (let x = 0; x + 1 < width; x += 2) {
    if (x >= RING && y >= RING && x < width - RING && y < height - RING) continue;
    const four = [y * width + x, y * width + x + 1, (y + 1) * width + x, (y + 1) * width + x + 1];
    if (four.some((i) => tiles[i]?.collision === 0)) continue;
    const key = four.map((i) => ids[i] ?? 0).join(',');
    if (key !== '0,0,0,0') seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  const most = [...seen].sort((a, b) => b[1] - a[1])[0];
  return most ? most[0].split(',').map(Number) : [0, 0, 0, 0];
};

/** El mapa de Tiled: sus dos capas y la hoja. */
export const tiledOf = (id: string, frame: Frame, ids: readonly number[], book: MetatileBook, sheet: ReturnType<MetatileBook['sheet']>): unknown => {
  const layer = (n: number, name: string, data: readonly number[]): unknown => ({ id: n, name, type: 'tilelayer', width: frame.width, height: frame.height, x: 0, y: 0, opacity: 1, visible: true, data });
  return {
    type: 'map', version: '1.10', tiledversion: '1.10.2', orientation: 'orthogonal', renderorder: 'right-down', infinite: false,
    width: frame.width, height: frame.height, tilewidth: UNITS, tileheight: UNITS, nextlayerid: 4, nextobjectid: 1, properties: [{ name: 'mapId', type: 'string', value: id }],
    layers: [
      layer(1, 'below', ids.map((m) => m * 2 + 1)),
      layer(2, 'above', ids.map((m) => (book.covers(m) ? m * 2 + 2 : 0))),
      { id: 3, name: 'events', type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true, objects: [] },
    ],
    tilesets: [{
      firstgid: 1, name: id, image: `../tilesets/${id}.png`, imagewidth: sheet.width, imageheight: sheet.height, tilewidth: UNITS, tileheight: UNITS,
      tilecount: sheet.count, columns: columnsFor(sheet.count), margin: 0, spacing: 0,
      // Lo que se mueve va en un fichero junto a la imagen.
      ...(book.animations().length > 0 ? { properties: [{ name: 'animations', type: 'string', value: `../tilesets/${id}.json` }] } : {}),
    }],
  };
};

/** Desde dónde se mira lo que se pisa: las salidas, la gente y las casillas que hacen algo (a unas se llega en una plataforma). */
export const startsOf = (file: EventFile): { readonly x: number; readonly z: number }[] => [...(file.warps ?? []), ...(file.objects ?? []), ...(file.coords ?? [])];

/** Los botones de las plataformas: al pisar la casilla de un viaje, sale. Los demás mecanismos ya tienen su guion en el mapa. */
const buttonsOf = (machines: MapMachines | null, events: readonly MapEvent[]): MapEvent[] => {
  // Donde ya hay algo que pisar, lo lleva su propio guion.
  const taken = new Set(events.flatMap((e) => (e.kind === 'coord_trigger' ? [`${e.at.x},${e.at.y}`] : [])));
  const cells = new Set((machines?.machines ?? []).flatMap((m) => m.places.flatMap((p) => (p.rides ?? []).map((r) => r.at.join(',')))).filter((cell) => !taken.has(cell)));
  return [...cells].map((cell) => {
    const [x, y] = cell.split(',').map(Number) as [number, number];
    return { kind: 'coord_trigger', at: { x, y }, scriptId: RIDE_SCRIPT, condition: { variable: MACHINE_VARS.always, value: 0 } };
  });
};

/** Pinta en la hoja las casillas de una vista y devuelve sus números. `flat`: las casillas antes de levantar los puentes; `left` y `top`, dónde empieza la vista. */
const paintTiles = (book: MetatileBook, view: View, flat: readonly MapTile[], tiles: readonly MapTile[], width: number, left: number, top: number): number[] => {
  const walkable = (column: number, row: number): boolean => tiles[(row - top) * width + column - left]?.collision === 0 && column >= left && column < left + width;
  return tiles.map((_, i) => {
    const [column, row] = [left + (i % width), top + Math.floor(i / width)];
    const { below, above } = splitTile(view, column, row, walkable);
    const moments = tileMoments(view, column, row, walkable);
    if (flat[i]?.elevation !== 15) return book.add(below, above, moments);
    // En un puente, lo que tapa es el tablero, que no se mueve aunque el agua de debajo sí.
    const deck = deckOf(view, column, row, below, waterNear(view, flat, width, i, left, top));
    return book.add(below, deck, moments.map((m) => ({ ...m, above: deck })));
  });
};

/** Saca el mapa de `place`. */
export const extractMap = (context: MapContext, place: Place): ExtractedMap => {
  const { world, scenery, refs, pickups, warn } = context;
  const header = world.byNumber.get(place.header);
  if (!header) throw new Error(`${place.name}: no tiene cabecera`);
  const { fields } = header;
  const outside = isOutside(world, place);
  const file = world.source.json<EventFile>(eventFile(header));
  const open = outside ? null : reachable(world, place, startsOf(file));
  const frame = frameOf(world, place, open ?? new Set());
  const warps = (file.warps ?? []).map((w) => {
    const target = world.byConstant.get(w.header);
    const dynamic = w.anchor === 256 || !target || !world.places.has(target.number);
    return { x: w.x, z: w.z, destinationMap: (dynamic ? 'MAP_DYNAMIC' : mapName(w.header)) as MapId, destinationWarpId: dynamic ? 0 : w.anchor };
  });
  const flat = tilesOf(world, place, frame, new Set(warps.map((w) => `${w.x},${w.z}`)), open);
  const tiles = raiseBridges(flat, frame.width);

  const view = scenery.draw(place);
  const [left, top] = [frame.x - place.column * LAND_SIZE, frame.z - place.row * LAND_SIZE];
  const book = new MetatileBook();
  const ids = paintTiles(book, view, flat, tiles, frame.width, left, top);
  // En la Zona Safari caben otras zonas: van en la misma hoja, cada una pintada sola.
  const safari = header.constant === SAFARI_MAP && hasSafari(world.source);
  const painter: BlockPainter = {
    tiles: (one, area) => tilesOf(world, one, area, new Set(), null),
    paint: (one, own, from) => paintTiles(book, scenery.draw(one, from), own.slice(from * LAND_SIZE), own.slice(from * LAND_SIZE), LAND_SIZE, 0, 0),
    covers: (id) => book.covers(id),
  };
  const blocks = safari ? blocksOf(world, place, painter) : null;
  const sheet = book.sheet();

  const connections = !outside ? [] : SIDES.flatMap((direction): MapConnection[] => {
    const next = world.neighbours(place, direction)[0];
    return next ? [{ direction, mapId: next.place.name as MapId, offset: next.offset }] : [];
  });
  const section = fields['mapsec'] ?? '';
  const mapType = MAP_TYPES[fields['mapType'] ?? ''] ?? 'indoor';
  const scene = fields['battleBg'] ?? '';
  const machines = machinesOf(world, place, frame);
  const events = eventsOf(file, frame, refs, pickups, (m) => warn(`${place.name}: ${m}`), eventConstants(world.source, /zone_event\/\d+_(\w+)\.json$/.exec(eventFile(header))?.[1] ?? ''));
  const data: WorldMapData = {
    id: place.name as MapId, name: place.name, width: frame.width, height: frame.height, tiles,
    warps: warps.map((w) => ({ at: { x: w.x - frame.x, y: w.z - frame.z }, destinationMap: w.destinationMap, destinationWarpId: w.destinationWarpId })),
    connections, encounters: context.encounters.get((fields['wildEncounterBank'] ?? '').replace(/^ENCDATA_/, '')) ?? [],
    events: [...events, ...buttonsOf(machines, events)],
    ...(blocks ? { blocks, blockWild: readAreaWild(world.source) } : {}),
    ...(machines?.machines.length ? { machines: machines.machines } : {}), ...(machines?.flashes ? { flashes: machines.flashes } : {}),
    music: context.music(fields['dayMusicId'] ?? ''), metatileIds: ids, border: borderOf(tiles, ids, frame.width, frame.height, outside),
    regionName: context.sections.get(section) ?? null, showMapName: mapType !== 'indoor', regionMapSection: section, mapType,
    ...(BATTLE_SCENES.has(scene) ? { battleScene: scene.replace(/^BATTLE_BG_/, '').toLowerCase() } : {}),
    allowCycling: fields['bikeAllowed'] === 'TRUE', allowRunning: true, allowEscaping: fields['escapeRopeAllowed'] === 'TRUE',
    weather: WEATHER[fields['weather'] ?? ''] ?? 'none', ...(fields['weather'] === DARK ? { requiresFlash: true } : {}), ...lightsOf(header.code),
    tiledAsset: `maps/${place.name}.tmj`,
  };
  return { data, machineSheets: [...(machines?.sheets ?? []), ...(safari ? extractObjects(world.source).sheets : [])], tiled: tiledOf(place.name, frame, ids, book, sheet), sheet, animations: book.animations() };
};
