import { isNightLight, nightLightsOf } from '../lib/nightLights';
import { parseJascPal } from '../lib/pal';
import type { Rgb } from '../lib/png';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type {
  Direction, TimeOfDay, EncounterMethod, EncounterTable, MapConnection, MapEvent, MapId, MapLayoutVariant, MetatileChange, MapTile, MetatileInfo, TileBehavior, Warp, WorldMapData,
} from '@pokejs/core';
import { initialFacingOf, npcMovementOf } from '@pokejs/core';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeBinary, writeCompactJson, writeJson } from '../lib/io';
import { constToId, itemAliases } from '../lib/names';
import { TileAnimations } from '../lib/tileAnimations';
import { tileCycles } from '../lib/tileCycles';
import { composeTilesets, METATILE_SIZE, TilesetCatalog, type ComposedTileset, EMERALD_SIZES, FRLG_SIZES, LAYER_COVERED, LAYER_NORMAL } from '../lib/tileset';
import { DoorCatalog } from '../lib/doors';
import { INITIAL_SCOPE, SOURCE_PATHS, type SourceVersion } from '../config';
import { SHARED_TRAINER_SCRIPTS } from './trainers';
import { exclusiveSpecies, isOfVersion, shareSlots, type RawZone } from '../lib/sharedEncounters';
import { breathe } from '../lib/breathe';
import { hillTrainerId, readFacilityClasses, readTrainerHill } from '../lib/trainerHill';

const allMapScriptsCache = new Map<string, string>();
/** Todos los scripts.inc de data/maps juntos (para las etiquetas que están en el fichero de otro mapa). */
function allMapScripts(dir: string): string {
  let text = allMapScriptsCache.get(dir);
  if (text === undefined) {
    text = readdirSync(dir)
      .map((m) => join(dir, m, 'scripts.inc'))
      .filter((f) => existsSync(f))
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n\n');
    allMapScriptsCache.set(dir, text);
  }
  return text;
}

// ---- formatos JSON de pokeemerald (data/maps/*/map.json, layouts.json, wild_encounters.json) ----
interface RawObject { type?: 'object'; local_id?: string; graphics_id: string; x: number; y: number; movement_type: string; trainer_type: string; trainer_sight_or_berry_tree_id: string; script: string; flag?: string; movement_range_x?: number; movement_range_y?: number }
/** Un objeto de un mapa vecino que se ve desde este (OBJ_KIND_CLONE). */
interface RawClone { type: 'clone'; graphics_id: string; x: number; y: number; target_local_id: string; target_map: string }
interface RawMap {
  shared_events_map?: string;
  id: string; name: string; layout: string; music: string; weather: string; region_map_section?: string; show_map_name?: boolean; map_type?: string; battle_scene?: string; requires_flash?: boolean; allow_escaping?: boolean; allow_cycling?: boolean; allow_running?: boolean;
  connections: { map: string; offset: number; direction: string }[] | null;
  object_events: (RawObject | RawClone)[];
  warp_events: { x: number; y: number; dest_map: string; dest_warp_id: string }[];
  coord_events: { type: string; x: number; y: number; var?: string; var_value?: string; script?: string; weather?: string }[];
  bg_events: { type: string; x: number; y: number; script?: string; player_facing_dir?: string; secret_base_id?: string; item?: string; flag?: string; quantity?: number; underfoot?: boolean }[];
}
interface RawLayout { id: string; width: number; height: number; primary_tileset: string; secondary_tileset: string; blockdata_filepath: string; border_filepath?: string; layout_version?: string }
interface RawEncounters {
  wild_encounter_groups: {
    fields?: { type: string; encounter_rates: number[]; groups?: Record<string, number[]> }[];
    encounters: RawZone[];
  }[];
}

const MAPGRID_UNDEFINED = 0x3ff;

/** Mapas -> data/maps/<Nombre>.json (WorldMapData) + assets/maps/<Nombre>.tmj (Tiled) + tileset compuesto. */
export const mapsExtractor: Extractor = {
  name: 'maps',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source, state } = ctx;
    const root = source.root;
    const warnings: string[] = [];
    const outputs: string[] = [];

    const mapNames = indexMapNames(root);
    const layouts = (JSON.parse(source.read(SOURCE_PATHS.layoutsJson)) as { layouts: RawLayout[] }).layouts;
    const encounters = JSON.parse(source.read(SOURCE_PATHS.wildEncounters)) as RawEncounters;
    const behaviors = behaviorNames(source.read(SOURCE_PATHS.metatileBehaviors));
    // SECRET_BASE_<TIPO><N>_<M> -> su número (include/constants/secret_bases.h).
    const secretBaseIds = new Map([...source.read('include/constants/secret_bases.h').matchAll(/#define\s+(SECRET_BASE_\w+_\d+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]));
    const catalog = new TilesetCatalog(source);
    const composed = new Map<string, { key: string; tileset: ComposedTileset }>();

    // #define METATILE_* (metatile_labels.h): los nombres que usan los scripts.
    const metatileLabels = new Map<string, number>();
    for (const m of source.read('include/constants/metatile_labels.h').matchAll(/#define\s+(METATILE_\w+)\s+(0x[0-9a-fA-F]+|\d+)/g)) {
      if (m[1] && m[2]) metatileLabels.set(m[1], Number(m[2]));
    }
    // Nombres de las zonas (MAPSEC_* -> "PETALBURG CITY") para el cartel al entrar.
    // BERRY_TREE_* -> número de árbol (include/constants/berry.h).
    const aliases = itemAliases(ctx.source.read('include/constants/items.h'));
    const berryTreeIds = new Map(
      [...source.read('include/constants/berry.h').matchAll(/#define\s+(BERRY_TREE_\w+)\s+(\d+)/g)].map((m) => [m[1] ?? '', Number(m[2])]),
    );
    const regionNames = new Map(
      (JSON.parse(source.read('src/data/region_map/region_map_sections.json')) as { map_sections: { id: string; name: string }[] }).map_sections.map(
        (m) => [m.id, m.name] as const,
      ),
    );
    // Hierba que siega Corte (SetCutGrassMetatile de fldeff_cut.c): metatile -> metatile segado.
    // BattleSetup_GetEnvironmentId: los mapas que son de arena enteros.
    const sandyMaps = new Set([...source.read('src/battle_setup.c').matchAll(/mapNum == MAP_NUM\((MAP_\w+)\)\)\s*return BATTLE_ENVIRONMENT_SAND;/g)].map((m) => m[1] ?? ''));
    const cutTable = new Map<number, number>();
    {
      const cut = source.read('src/fldeff_cut.c');
      const body = /static void SetCutGrassMetatile\(s16 x, s16 y\)\s*\{([\s\S]*?)\n\}/.exec(cut)?.[1] ?? '';
      let pending: number[] = [];
      for (const m of body.matchAll(/case\s+(METATILE_\w+):|MapGridSetMetatileIdAt\(x, y, (METATILE_\w+)\)/g)) {
        if (m[1]) {
          const id = metatileLabels.get(m[1]);
          if (id !== undefined) pending.push(id);
        } else if (m[2]) {
          const to = metatileLabels.get(m[2]);
          if (to !== undefined) for (const from of pending) cutTable.set(from, to);
          pending = [];
        }
      }
      if (cutTable.size === 0) warnings.push('No se encontró la tabla de hierba de Corte (fldeff_cut.c)');
    }

    const sizes = source.version === 'firered' ? FRLG_SIZES : EMERALD_SIZES;
    const doorCatalog = new DoorCatalog(source, catalog, metatileLabels, sizes);
    const animations = new TileAnimations(root);
    const composeFor = (layout: RawLayout, palette?: { index: number; colors: readonly Rgb[] }): ComposedTileset =>
      composeTilesets(root, catalog.resolve(layout.primary_tileset), catalog.resolve(layout.secondary_tileset), {
        sizes, timeline: animations.of(layout.primary_tileset, layout.secondary_tileset, sizes), cycles: tileCycles(source, layout.secondary_tileset), ...(palette ? { palette } : {}),
      });
    /** Escribe la imagen del tileset y, si algo se mueve, cómo (al lado, con el mismo nombre). */
    const writeTileset = (key: string, tileset: ComposedTileset): void => {
      const file = join(ctx.assetsDir, 'tilesets', `${key}.png`);
      writeBinary(file, tileset.png);
      outputs.push(file);
      if (!moves(tileset)) return;
      const data = join(ctx.assetsDir, 'tilesets', `${key}.json`);
      writeCompactJson(data, { animations: tileset.animations, ...(Object.keys(tileset.cycles).length > 0 ? { cycles: tileset.cycles } : {}) }, 2);
      outputs.push(data);
    };
    /** Tileset compuesto (compartido entre mapas con el mismo par primario/secundario). */
    const composedFor = (layout: RawLayout): { key: string; tileset: ComposedTileset } => {
      const pairKey = `${layout.primary_tileset}+${layout.secondary_tileset}`;
      let entry = composed.get(pairKey);
      if (!entry) {
        const key = `${constToId(layout.primary_tileset, 'gTileset_')}-${constToId(layout.secondary_tileset, 'gTileset_')}`;
        const tileset = composeFor(layout);
        writeTileset(key, tileset);
        entry = { key, tileset };
        composed.set(pairKey, entry);
      }
      return entry;
    };

    /** Celdas de un layout (map.bin) con el tileset compuesto: colisión, comportamiento, metatile y capas. */
    const readGrid = (layout: RawLayout, override?: Buffer) => {
      const tileset = composedFor(layout).tileset;
      const blocks = override ?? readFileSync(join(root, layout.blockdata_filepath));
        const tiles: MapTile[] = [];
        const metatileIds: number[] = [];
        const below: number[] = [];
        const above: number[] = [];
        const cutGrass: MetatileChange[] = [];
        for (let i = 0; i < layout.width * layout.height; i++) {
          const v = blocks.readUInt16LE(i * 2);
          const metatile = v & 0x3ff;
          const collision = (v >> 10) & 0x3;
          const elevation = (v >> 12) & 0xf;
          const valid = metatile !== MAPGRID_UNDEFINED && metatile < tileset.metatileCount;
          const mb = valid ? behaviors[(tileset.attributes[metatile] ?? 0) & sizes.behaviorMask] ?? 'MB_NORMAL' : 'MB_INVALID';
          tiles.push({ collision: collision !== 0 || !valid ? 1 : 0, elevation, behavior: valid ? toBehavior(mb) : 'unknown' });
          metatileIds.push(metatile);
          // Solo hierba de verdad (MetatileBehavior_IsCuttableGrass): los ids de metatile de otros tilesets secundarios se repiten.
          const cutTo = valid && /^MB_(TALL_GRASS|LONG_GRASS|ASHGRASS)$/.test(mb) ? cutTable.get(metatile) : undefined;
          if (cutTo !== undefined) cutGrass.push({ x: i % layout.width, y: Math.floor(i / layout.width), metatile: cutTo, impassable: false });
          below.push(valid ? metatile * 2 + 1 : 0);
          above.push(valid && tileset.hasAbove[metatile] ? metatile * 2 + 2 : 0);
        }

        return { tiles, metatileIds, below, above, cutGrass };
    };

    // La Colina Entrenador (trainer_hill.h): los pisos de cada modo de reto y sus entrenadores.
    const hillModes = readTrainerHill(source);
    const facilityClasses = readFacilityClasses(source);
    const HILL_DIRS: Record<string, Direction> = { DIR_SOUTH: 'down', DIR_NORTH: 'up', DIR_WEST: 'left', DIR_EAST: 'right' };

    const sharedTrainers = source.read(SHARED_TRAINER_SCRIPTS[source.version]).replace(/\r/g, '');
    for (const name of INITIAL_SCOPE.maps) {
      await breathe();
      const own = JSON.parse(source.read(`${SOURCE_PATHS.mapsDir}/${name}/map.json`)) as RawMap;
      // shared_events_map: los salones de cada categoría de concurso llevan los objetos y warps de ContestHall.
      const shared = own.shared_events_map ? (JSON.parse(source.read(`${SOURCE_PATHS.mapsDir}/${own.shared_events_map}/map.json`)) as RawMap) : own;
      // Los mapas sin conexiones traen null (o 0, los de Kanto).
      const raw: RawMap = { ...own, connections: Array.isArray(own.connections) ? own.connections : null, object_events: shared.object_events, warp_events: shared.warp_events, coord_events: shared.coord_events, bg_events: shared.bg_events };
      const rawLayout = layouts.find((l) => l.id === raw.layout);
      if (!rawLayout) throw new Error(`${name}: layout ${raw.layout} no encontrado`);
      // GenerateBattlePyramidFloorLayout: el piso de la Pirámide es de 4×4 cuadros de 8×8 (los BATTLE_PYRAMID_SQUARE*);
      // aquí, de 32×32 con los 16 en orden, y el motor lo arma de verdad al entrar.
      const pyramidFloor = raw.layout === 'LAYOUT_BATTLE_FRONTIER_BATTLE_PYRAMID_FLOOR';
      const layout: RawLayout = pyramidFloor ? { ...rawLayout, width: rawLayout.width * 4, height: rawLayout.height * 4 } : rawLayout;
      const pyramidBlocks = pyramidFloor ? (() => {
        const out = Buffer.alloc(layout.width * layout.height * 2);
        for (let i = 0; i < 16; i++) {
          const sq = layouts.find((l) => l.id === `LAYOUT_BATTLE_PYRAMID_SQUARE${String(i + 1).padStart(2, '0')}`);
          if (!sq) continue;
          const b = readFileSync(join(root, sq.blockdata_filepath));
          for (let y = 0; y < sq.height; y++) for (let x = 0; x < sq.width; x++) {
            out.writeUInt16LE(b.readUInt16LE((y * sq.width + x) * 2), (((Math.floor(i / 4) * sq.height) + y) * layout.width + (i % 4) * sq.width + x) * 2);
          }
        }
        return out;
      })() : undefined;

      const entry = composedFor(layout);
      const { tileset } = entry;

      // map.bin: u16 por celda (bits 0-9 metatile, 10-11 colisión, 12-15 elevación).
      const grid = readGrid(layout, pyramidBlocks);
      const { tiles, metatileIds, below, above, cutGrass } = grid;
      // border.bin: los 2×2 metatiles que se repiten fuera del mapa (GetBorderBlockAt de fieldmap.c).
      const borderFile = layout.border_filepath ? join(root, layout.border_filepath) : null;
      const borderBlocks = borderFile && existsSync(borderFile) ? readFileSync(borderFile) : null;
      const border = borderBlocks && borderBlocks.length >= 8 ? [0, 1, 2, 3].map((i) => borderBlocks.readUInt16LE(i * 2) & 0x3ff) : null;
      // Metatiles que pueden poner los scripts de este mapa (setmetatile y specials que cambian casillas).
      const scriptMetatiles = new Set<number>();
      const mapScripts = existsSync(join(root, SOURCE_PATHS.mapsDir, name, 'scripts.inc')) ? readFileSync(join(root, SOURCE_PATHS.mapsDir, name, 'scripts.inc'), 'utf8') : '';
      for (const m of mapScripts.matchAll(/\b(METATILE_\w+)\b/g)) {
        const id = metatileLabels.get(m[1] ?? '');
        if (id !== undefined) scriptMetatiles.add(id);
      }
      const isIndoor = raw.map_type === 'MAP_TYPE_INDOOR';
      // Teles: las enciende y apaga el motor (UpdateTVScreensOnMap, TurnOn/OffTVScreen).
      const hasTv = tiles.some((t) => t.behavior === 'television');
      // Suelo agrietado: los agujeros en los que se convierte (STEP_CB_CRACKED_FLOOR).
      const cracked = tiles.some((t) => t.behavior === 'cracked_floor') ? ['METATILE_Cave_CrackedFloor_Hole', 'METATILE_Pacifidlog_SkyPillar_CrackedFloor_Hole'] : [];
      for (const label of [...(SPECIAL_METATILES[name] ?? []), ...(isIndoor ? PC_METATILES : []), ...(hasTv ? ['METATILE_Building_TV_On', 'METATILE_Building_TV_Off'] : []), ...cracked]) {
        const id = metatileLabels.get(label);
        if (id !== undefined) scriptMetatiles.add(id);
      }
      for (const c of cutGrass) scriptMetatiles.add(c.metatile);
      if (tiles.some((t) => t.behavior === 'up_escalator' || t.behavior === 'down_escalator')) {
        const wanted = source.version === 'firered' ? /^METATILE_PokemonCenterFrlg_Escalator/ : /^METATILE_PokemonCenter_Escalator/;
        for (const [label, id] of metatileLabels) if (wanted.test(label)) scriptMetatiles.add(id);
      }
      // Bases secretas: las entradas abiertas y cerradas en los mapas con huecos (sSecretBaseEntranceMetatiles) y,
      // dentro de una base, todos los metatiles de su tileset secundario (los adornos y el PC), con su capa.
      const isSecretBase = raw.map_type === 'MAP_TYPE_SECRET_BASE';
      if ((raw.bg_events ?? []).some((b) => b.type === 'secret_base')) {
        for (const label of SECRET_BASE_ENTRANCE_METATILES) {
          const id = metatileLabels.get(label);
          if (id !== undefined) scriptMetatiles.add(id);
        }
      }
      const metatiles: Record<string, MetatileInfo> = {};
      for (const base of scriptMetatiles) {
        // Las puertas ocupan dos filas: también el metatile de debajo (METATILE_ROW_WIDTH = 8).
        for (const id of [base, base + 8]) {
          if (id >= tileset.metatileCount) continue;
          const mb = behaviors[(tileset.attributes[id] ?? 0) & sizes.behaviorMask] ?? 'MB_NORMAL';
          metatiles[String(id)] = { behavior: toBehavior(mb), above: tileset.hasAbove[id] ?? false };
        }
      }
      if (isSecretBase) {
        for (let id = NUM_METATILES_IN_PRIMARY; id < tileset.metatileCount; id++) {
          const attr = tileset.attributes[id] ?? 0;
          const mb = behaviors[attr & 0xff] ?? 'MB_NORMAL';
          // Atributos de metatile: comportamiento en los bits 0-7 y tipo de capa en los 12-15.
          metatiles[String(id)] = { behavior: toBehavior(mb), above: tileset.hasAbove[id] ?? false, layer: (attr >> 12) & 0xf };
        }
      }

      const resolveMap = (constant: string): string => {
        const n = mapNames.get(constant);
        if (!n && constant !== 'MAP_DYNAMIC') warnings.push(`${name}: mapa destino desconocido ${constant}`);
        return n ?? constant;
      };
      const warps: Warp[] = (raw.warp_events ?? []).map((w) => ({
        at: { x: w.x, y: w.y },
        destinationMap: resolveMap(w.dest_map) as Warp['destinationMap'],
        // WARP_ID_DYNAMIC (MAP_DYNAMIC): el destino lo pone setdynamicwarp.
        destinationWarpId: Number.isFinite(Number(w.dest_warp_id)) ? Number(w.dest_warp_id) : 0,
      }));
      const connections: MapConnection[] = (raw.connections ?? [])
        .filter((c) => ['up', 'down', 'left', 'right'].includes(c.direction))
        .map((c) => ({ direction: c.direction as Direction, mapId: resolveMap(c.map) as MapConnection['mapId'], offset: c.offset }));
      for (const w of warps) if (w.destinationMap !== 'MAP_DYNAMIC' && !(INITIAL_SCOPE.maps as readonly string[]).includes(w.destinationMap)) warnings.push(`${name}: warp a ${w.destinationMap} (no exportado todavía)`);

      // Entrenador de cada script: el primer trainerbattle* tras su etiqueta en scripts.inc.
      const scriptsFile = join(ctx.source.root, SOURCE_PATHS.mapsDir, name, 'scripts.inc');
      const scriptsText = existsSync(scriptsFile) ? readFileSync(scriptsFile, 'utf8') : '';
      const trainerOf = (label: string): string | undefined => {
        // Algunos mapas tienen sus scripts en el fichero de otro (el sótano del gimnasio de Lavacalda, en el del 1F).
        const text = scriptsText.includes(`${label}::`) ? scriptsText : `${allMapScripts(join(ctx.source.root, SOURCE_PATHS.mapsDir))}\n\n${sharedTrainers}`;
        const start = text.indexOf(`${label}::`);
        if (start < 0) return undefined;
        const end = text.indexOf('\n\n', start);
        const body = text.slice(start, end < 0 ? undefined : end);
        // trainerbattle_lavaridge lleva delante el local id del entrenador.
        return /^\s*trainerbattle\w*\s+(?:LOCALID_\w+\s*,\s*)?(TRAINER_\w+)/m.exec(body)?.[1];
      };
      // Los clonados toman todo de su objeto (también la flag que lo esconde) menos el sitio; desde aquí no se les habla ni se les pelea.
      const objects = (raw.object_events ?? []).map((o): RawObject => {
        if (o.type !== 'clone') return o;
        const target = (JSON.parse(source.read(`${SOURCE_PATHS.mapsDir}/${resolveMap(o.target_map)}/map.json`)) as RawMap).object_events.find((t): t is RawObject => t.type !== 'clone' && t.local_id === o.target_local_id);
        if (!target) throw new Error(`${name}: el objeto clonado ${o.target_local_id} no está en ${o.target_map}`);
        const { local_id: _own, ...look } = target;
        return { ...look, x: o.x, y: o.y, script: '0x0', trainer_type: 'TRAINER_TYPE_NONE' };
      });
      const events: MapEvent[] = [
        ...objects.map((o, index): MapEvent => {
          const trainerId = o.script ? trainerOf(o.script) : undefined;
          const isTrainer = o.trainer_type !== 'TRAINER_TYPE_NONE' && !/^FLAG_/.test(o.trainer_type);
          const movement = npcMovementOf(o.movement_type);
          const kind = isTrainer ? 'trainer' : /ITEM_BALL/.test(o.graphics_id) ? 'item_ball' : 'npc';
          return {
            kind,
            localId: index + 1,
            ...(o.local_id ? { localIdName: o.local_id } : {}),
            at: { x: o.x, y: o.y },
            graphicsId: constToId(o.graphics_id, 'OBJ_EVENT_GFX_'),
            facing: initialFacingOf(o.movement_type),
            scriptId: o.script && o.script !== '0x0' ? o.script : null,
            ...(isTrainer ? { sightRange: Number(o.trainer_sight_or_berry_tree_id) || 0 } : {}),
            // TRAINER_TYPE_SEE_ALL_DIRECTIONS y TRAINER_TYPE_BURIED ven en las cuatro direcciones.
            ...(o.trainer_type === 'TRAINER_TYPE_SEE_ALL_DIRECTIONS' || o.trainer_type === 'TRAINER_TYPE_BURIED' ? { seesAllDirections: true } : {}),
            // Los objetos del suelo llevan el suyo en este campo y cuántos son en el del movimiento (item_ball.c).
            ...(/^ITEM_/.test(String(o.trainer_sight_or_berry_tree_id ?? '')) ? { item: { id: aliases.get(String(o.trainer_sight_or_berry_tree_id)) ?? String(o.trainer_sight_or_berry_tree_id), quantity: Math.max(1, Math.min(99, o.movement_range_x ?? 0)) } } : {}),
            ...(isTrainer && trainerId ? { trainerId } : {}),
            // Las rocas que caen al piso de abajo llevan aquí la flag que las esconde allí (GetBoulderRevealFlagByLocalIdAndMap).
            ...(/^FLAG_/.test(o.trainer_type) ? { revealFlag: o.trainer_type } : {}),
            ...(o.flag && o.flag !== '0' ? { hideFlag: o.flag } : {}),
            ...(movement ? { movement } : {}),
            // sMovementTypeHasRange: quien anda tiene siempre al menos una casilla de margen a cada lado.
            ...(movement && /^(wander|patrol|copy)$/.test(movement.kind) ? { range: { x: Math.max(1, o.movement_range_x ?? 0), y: Math.max(1, o.movement_range_y ?? 0) } } : {}),
            ...(/_(TREE_DISGUISE|MOUNTAIN_DISGUISE|BURIED)$/.test(o.movement_type) ? { disguise: (o.movement_type.endsWith('BURIED') ? 'buried' : o.movement_type.includes('TREE') ? 'tree' : 'mountain') as 'buried' | 'tree' | 'mountain' } : {}),
            ...(o.movement_type === 'MOVEMENT_TYPE_INVISIBLE' ? { invisible: true } : {}),
            ...(o.graphics_id === 'OBJ_EVENT_GFX_APRICORN_TREE' ? { fruitTreeId: Number(o.trainer_sight_or_berry_tree_id) || 0 } : {}),
            ...(o.movement_type === 'MOVEMENT_TYPE_BERRY_TREE_GROWTH' ? { berryTreeId: berryTreeIds.get(o.trainer_sight_or_berry_tree_id) ?? (Number(o.trainer_sight_or_berry_tree_id) || 0) } : {}),
          };
        // Las luces de la noche no son personajes: van aparte (nightLights).
        }).filter((_, index) => !isNightLight(objects[index]!.graphics_id)),
        ...(raw.coord_events ?? [])
          .filter((c) => c.type === 'trigger' && c.script)
          .map((c): MapEvent => ({
            kind: 'coord_trigger',
            at: { x: c.x, y: c.y },
            scriptId: c.script ?? '',
            ...(c.var ? { condition: { variable: c.var, value: Number(c.var_value ?? 0) } } : {}),
          })),
        ...(raw.coord_events ?? [])
          .filter((c) => c.type === 'weather' && c.weather)
          .map((c): MapEvent => ({ kind: 'weather_trigger', at: { x: c.x, y: c.y }, weather: constToId(c.weather ?? '', 'COORD_EVENT_WEATHER_') })),
        ...(raw.bg_events ?? [])
          .filter((b) => b.type === 'secret_base' && b.secret_base_id && secretBaseIds.has(b.secret_base_id))
          .map((b): MapEvent => ({ kind: 'secret_base', at: { x: b.x, y: b.y }, baseId: secretBaseIds.get(b.secret_base_id ?? '') ?? 0 })),
        ...(raw.bg_events ?? [])
          .filter((b) => b.type === 'hidden_item' && b.item)
          .map((b): MapEvent => ({
            kind: 'hidden_item', at: { x: b.x, y: b.y }, scriptId: 'EventScript_HiddenItemScript', item: b.item ?? '', flag: b.flag ?? '',
            quantity: b.quantity ?? 1, ...(b.underfoot ? { underfoot: true } : {}),
          })),
        ...(raw.bg_events ?? [])
          .filter((b) => b.type === 'sign')
          .map((b): MapEvent => ({
            kind: 'sign',
            at: { x: b.x, y: b.y },
            scriptId: b.script ?? null,
            facing: facingFromBg(b.player_facing_dir),
          })),
      ];

      // setmaplayoutindex LAYOUT_*: los layouts por los que los scripts cambian el de este mapa (mismo tamaño).
      const variantGrids = new Map<string, { layout: RawLayout; below: number[]; above: number[] }>();
      const layoutVariants: Record<string, MapLayoutVariant> = {};
      // InitTrainerTowerFloor: los de cada clase de reto (LAYOUT_TRAINER_TOWER_1F_DOUBLES…).
      const towerLayouts = /^LAYOUT_TRAINER_TOWER_\dF$/.test(raw.layout) ? ['', '_DOUBLES', '_KNOCKOUT'].map((kind) => `setmaplayoutindex ${raw.layout}${kind}`).join('\n') : '';
      for (const m of `${mapScripts}\n${towerLayouts}`.matchAll(/setmaplayoutindex\s+(LAYOUT_\w+)/g)) {
        const layoutId = m[1] ?? '';
        if (layoutVariants[layoutId]) continue;
        const other = layouts.find((l) => l.id === layoutId);
        if (!other || other.width !== layout.width || other.height !== layout.height) {
          warnings.push(`${name}: layout ${layoutId} no encontrado o de otro tamaño`);
          continue;
        }
        const g = readGrid(other);
        variantGrids.set(layoutId, { layout: other, below: g.below, above: g.above });
        layoutVariants[layoutId] = {
          tiles: g.tiles,
          metatileIds: g.metatileIds,
          ...(g.cutGrass.length > 0 ? { cutGrass: g.cutGrass } : {}),
          tiledAsset: `maps/${name}__${constToId(layoutId, 'LAYOUT_')}.tmj`,
        };
      }

      // GenerateTrainerHillFloorLayout + LoadTrainerHillObjectEventTemplates: en los pisos de la Colina, una variante
      // por modo (HILL_<MODO>) con las cinco primeras filas del layout y los 16×16 del piso (metatile + 512, colisión
      // de su bit, elevación 3) y los dos entrenadores (en y + 5, mirando a su lado y con su alcance).
      const hillFloor = /^LAYOUT_TRAINER_HILL_(\d)F$/.exec(raw.layout);
      if (hillFloor) {
        const floorIndex = Number(hillFloor[1]) - 1;
        const base = readFileSync(join(root, layout.blockdata_filepath));
        for (const mode of hillModes) {
          const floor = mode.floors[floorIndex];
          if (!floor) continue;
          const metatileBin = readFileSync(join(root, floor.metatileFile));
          const collisionBin = readFileSync(join(root, floor.collisionFile));
          const blocks = Buffer.from(base);
          for (let y = 0; y < 16; y++) {
            const row = collisionBin.readUInt16LE(y * 2);
            for (let x = 0; x < 16; x++) {
              const metatile = (metatileBin[y * 16 + x] ?? 0) + NUM_METATILES_IN_PRIMARY;
              const impassable = (row >> (15 - x)) & 1;
              blocks.writeUInt16LE(metatile | (impassable << 10) | (3 << 12), ((y + 5) * layout.width + x) * 2);
            }
          }
          const key = `HILL_${mode.mode}`;
          const g = readGrid(layout, blocks);
          variantGrids.set(key, { layout, below: g.below, above: g.above });
          const trainerEvents: MapEvent[] = floor.trainers.map((t, i) => ({
            kind: 'trainer',
            localId: i + 1,
            at: { x: floor.trainerCoords[i]?.x ?? 0, y: (floor.trainerCoords[i]?.y ?? 0) + 5 },
            graphicsId: facilityClasses.get(t.facilityClass)?.gfx ?? 'boy_1',
            facing: HILL_DIRS[floor.trainerDirections[i] ?? ''] ?? 'down',
            scriptId: 'TrainerHill_EventScript_TrainerBattle',
            trainerId: hillTrainerId(mode.mode, floorIndex, i),
            sightRange: floor.trainerRanges[i] ?? 0,
          }));
          layoutVariants[key] = {
            tiles: g.tiles,
            metatileIds: g.metatileIds,
            tiledAsset: `maps/${name}__hill_${mode.mode.toLowerCase()}.tmj`,
            events: trainerEvents,
          };
        }
      }

      const tables = encounterTables(encounters, raw.id, source.version);
      const sets = encounterSets(encounters, raw.id, source.version);
      for (const t of [...tables, ...(sets.encounterSets?.tables.flat() ?? [])]) {
        for (const s of t.slots) {
          const constant = `SPECIES_${s.speciesId.toUpperCase()}`;
          state.requiredSpecies.add(constant);
        }
      }

      // Las puertas que se abren al pasar, de las que hay en el mapa o puede poner un guion.
      const doors = doorCatalog.of(layout.primary_tileset, layout.secondary_tileset, new Set([...metatileIds, ...scriptMetatiles, ...Object.values(layoutVariants).flatMap((v) => v.metatileIds)]));
      for (const { art, png } of doors.values()) {
        const file = join(ctx.assetsDir, art.image);
        if (!outputs.includes(file)) {
          writeBinary(file, png);
          outputs.push(file);
        }
      }

      const data: WorldMapData = {
        id: name as WorldMapData['id'],
        name,
        width: layout.width,
        height: layout.height,
        tiles,
        warps,
        connections,
        encounters: tables,
        ...sets,
        events,
        music: raw.music ? raw.music.toLowerCase() : null,
        ...(Object.keys(metatiles).length > 0 ? { metatiles } : {}),
        metatileIds,
        ...(doors.size > 0 ? { doors: Object.fromEntries([...doors].map(([id, door]) => [String(id), door.art])) } : {}),
        ...(border ? { border } : {}),
        regionName: raw.region_map_section ? (regionNames.get(raw.region_map_section) ?? null) : null,
        showMapName: raw.show_map_name ?? false,
        ...(raw.region_map_section ? { regionMapSection: raw.region_map_section } : {}),
        ...(objects.some((o) => isNightLight(o.graphics_id)) ? { nightLights: nightLightsOf(objects) } : {}),
        ...(raw.map_type ? { mapType: constToId(raw.map_type, 'MAP_TYPE_') } : {}),
        // Escena de combate del mapa (gimnasio, Alto Mando…) para el fondo del combate.
        ...(sandyMaps.has(raw.id) ? { sandyBattles: true as const } : {}),
        ...(raw.battle_scene && raw.battle_scene !== 'MAP_BATTLE_SCENE_NORMAL' ? { battleScene: constToId(raw.battle_scene, 'MAP_BATTLE_SCENE_') } : {}),
        // Buceo: conexiones "dive" (bajar) y "emerge" (subir) a la misma casilla de otro mapa.
        ...diveLinks(raw, resolveMap),
        ...(raw.requires_flash ? { requiresFlash: true } : {}),
        ...(raw.allow_escaping ? { allowEscaping: true } : {}),
        ...(raw.allow_cycling ? { allowCycling: true } : {}),
        ...(raw.allow_running === false ? { allowRunning: false } : {}),
        ...(cutGrass.length > 0 ? { cutGrass } : {}),
        weather: raw.weather ? constToId(raw.weather, 'WEATHER_') : null,
        tiledAsset: `maps/${name}.tmj`,
        ...(Object.keys(layoutVariants).length > 0 ? { layouts: layoutVariants } : {}),
      };
      const dataFile = join(ctx.dataDir, 'maps', `${name}.json`);
      writeJson(dataFile, data);
      outputs.push(dataFile);

      const tmjFile = join(ctx.assetsDir, 'maps', `${name}.tmj`);
      writeJson(tmjFile, toTiled(data, entry.key, tileset, below, above));
      outputs.push(tmjFile);
      // Los 8 pisos de la Pirámide: la paleta 6 de gBattlePyramidFloor_Pal (pyramid_floor.pal, 16 colores por piso).
      if (pyramidFloor) {
        const pal = parseJascPal(readFileSync(join(root, 'graphics/battle_frontier/pyramid_floor.pal'), 'utf8'));
        for (let f = 0; f * 16 < pal.length; f++) {
          const ts = composeFor(layout, { index: 6, colors: pal.slice(f * 16, f * 16 + 16) });
          const key = `${entry.key}__pyramid${f}`;
          writeTileset(key, ts);
          const file = join(ctx.assetsDir, 'maps', `${name}__floor${f}.tmj`);
          writeJson(file, toTiled(data, key, ts, below, above));
          outputs.push(file);
        }
      }
      // Variantes del mapa (setmaplayoutindex de sus scripts): sus celdas y su .tmj.
      for (const [layoutId, variant] of Object.entries(data.layouts ?? {})) {
        const file = join(ctx.assetsDir, 'maps', variant.tiledAsset.replace(/^maps\//, ''));
        const vGrid = variantGrids.get(layoutId);
        if (!vGrid) continue;
        writeJson(file, toTiled({ ...data, tiles: variant.tiles }, composedFor(vGrid.layout).key, composedFor(vGrid.layout).tileset, vGrid.below, vGrid.above));
        outputs.push(file);
      }
    }

    return { name: 'maps', outputs, count: INITIAL_SCOPE.maps.length, warnings };
  },
};

/**
 * MAP_ROUTE101 -> "Route101". Se deduce del nombre de carpeta (map_groups.json) y
 * solo se abre el map.json correspondiente para confirmarlo; leer los ~500 map.json
 * es lento en discos de red.
 */
const indexMapNames = (root: string): { get(constant: string): string | undefined } => {
  const dir = join(root, SOURCE_PATHS.mapsDir);
  const groups = JSON.parse(readFileSync(join(dir, 'map_groups.json'), 'utf8')) as Record<string, string[]> & { group_order: string[] };
  const names = groups.group_order.flatMap((g) => groups[g] ?? []);
  const guess = new Map(names.map((n) => [`MAP_${n.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase()}`, n]));
  const idOf = (name: string): string | undefined => {
    const file = join(dir, name, 'map.json');
    return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { id: string }).id : undefined;
  };
  const cache = new Map<string, string>();
  return {
    get(constant) {
      const hit = cache.get(constant);
      if (hit) return hit;
      const candidate = guess.get(constant);
      let found = candidate && idOf(candidate) === constant ? candidate : undefined;
      if (!found) found = readdirSync(dir).find((n) => idOf(n) === constant);
      if (found) cache.set(constant, found);
      return found;
    },
  };
};

/** enum { MB_NORMAL, MB_SECRET_BASE_WALL, ... } -> nombre por índice. */
const behaviorNames = (header: string): string[] => {
  const body = header.slice(header.indexOf('{') + 1, header.indexOf('}'));
  return body
    .replace(/\/\/[^\n]*/g, '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^MB_\w+$/.test(s));
};

/** A qué mapa se llega buceando y a cuál saliendo a la superficie. */
const diveLinks = (raw: RawMap, resolveMap: (m: string) => string): { diveMap?: MapId; emergeMap?: MapId } => {
  const link = (direction: string): MapId | undefined => {
    const c = (raw.connections ?? []).find((x) => x.direction === direction);
    return c ? (resolveMap(c.map) as MapId) : undefined;
  };
  const dive = link('dive');
  const emerge = link('emerge');
  return { ...(dive ? { diveMap: dive } : {}), ...(emerge ? { emergeMap: emerge } : {}) };
};

/** El comportamiento de una casilla (`MB_*`) con el nombre que usa el motor. */
export const toBehavior = (mb: string): TileBehavior => {
  const direct: Record<string, TileBehavior> = {
    MB_TALL_GRASS: 'tall_grass',
    MB_ASHGRASS: 'ash_grass',
    MB_LONG_GRASS: 'long_grass',
    MB_SHORT_GRASS: 'short_grass',
    MB_INDOOR_ENCOUNTER: 'indoor_encounter',
    MB_MOUNTAIN_TOP: 'mountain_top',
    MB_SAND: 'sand',
    MB_FOOTPRINTS: 'footprints',
    MB_POND_WATER: 'pond_water',
    MB_DEEP_SAND: 'deep_sand',
    MB_PUDDLE: 'puddle',
    MB_SHALLOW_WATER: 'shallow_water',
    MB_SHOAL_CAVE_ENTRANCE: 'shallow_water_exit_south',
    MB_STAIRS_OUTSIDE_ABANDONED_SHIP: 'shallow_water_exit_north',
    MB_BRIDGE_OVER_OCEAN: 'bridge_ocean',
    MB_BRIDGE_OVER_POND_LOW: 'bridge_pond_low',
    MB_BRIDGE_OVER_POND_MED: 'bridge_pond_med',
    MB_BRIDGE_OVER_POND_MED_EDGE_1: 'bridge_pond_med',
    MB_BRIDGE_OVER_POND_MED_EDGE_2: 'bridge_pond_med',
    MB_BRIDGE_OVER_POND_HIGH: 'bridge_pond_high',
    MB_BRIDGE_OVER_POND_HIGH_EDGE_1: 'bridge_pond_high',
    MB_BRIDGE_OVER_POND_HIGH_EDGE_2: 'bridge_pond_high',
    MB_REFLECTION_UNDER_BRIDGE: 'reflection_under_bridge',
    MB_WATERFALL: 'waterfall',
    MB_ICE: 'ice',
    MB_THIN_ICE: 'thin_ice',
    MB_FORTREE_BRIDGE: 'swaying_bridge',
    MB_PACIFIDLOG_VERTICAL_LOG_TOP: 'log_top',
    MB_PACIFIDLOG_VERTICAL_LOG_BOTTOM: 'log_bottom',
    MB_PACIFIDLOG_HORIZONTAL_LOG_LEFT: 'log_left',
    MB_PACIFIDLOG_HORIZONTAL_LOG_RIGHT: 'log_right',
    // Movimientos forzados (sForcedMovementTestFuncs de field_player_avatar.c).
    MB_SOUTHWARD_CURRENT: 'current_south',
    MB_NORTHWARD_CURRENT: 'current_north',
    MB_WESTWARD_CURRENT: 'current_west',
    MB_EASTWARD_CURRENT: 'current_east',
    MB_WALK_SOUTH: 'walk_south',
    MB_WALK_NORTH: 'walk_north',
    MB_WALK_WEST: 'walk_west',
    MB_WALK_EAST: 'walk_east',
    MB_SLIDE_SOUTH: 'slide_south',
    MB_SLIDE_NORTH: 'slide_north',
    MB_SLIDE_WEST: 'slide_west',
    MB_SLIDE_EAST: 'slide_east',
    MB_SPIN_RIGHT: 'spin_right',
    MB_SPIN_LEFT: 'spin_left',
    MB_SPIN_UP: 'spin_up',
    MB_SPIN_DOWN: 'spin_down',
    MB_STOP_SPINNING: 'stop_spinning',
    MB_UP_ESCALATOR: 'up_escalator',
    MB_DOWN_ESCALATOR: 'down_escalator',
    MB_AQUA_HIDEOUT_WARP: 'spin_warp',
    MB_MT_PYRE_HOLE: 'floor_hole',
    MB_STRENGTH_BUTTON: 'strength_button',
    MB_SIGNPOST: 'signpost',
    MB_FAST_WATER: 'fast_water',
    MB_CYCLING_ROAD_WATER: 'fast_water',
    MB_FOOD: 'food', MB_IMPRESSIVE_MACHINE: 'impressive_machine', MB_BLUEPRINTS: 'blueprints', MB_VIDEO_GAME: 'video_game', MB_BURGLARY: 'burglary',
    MB_TRAINER_TOWER_MONITOR: 'tower_monitor', MB_COMPUTER: 'computer', MB_CABINET: 'cabinet', MB_KITCHEN: 'kitchen', MB_DRESSER: 'dresser', MB_SNACKS: 'snacks',
    MB_PAINTING: 'painting', MB_POWER_PLANT_MACHINE: 'power_machine', MB_TELEPHONE: 'telephone', MB_ADVERTISING_POSTER: 'advertising_poster',
    MB_FOOD_SMELLS_TASTY: 'tasty_food', MB_CUP: 'cup', MB_BLINKING_LIGHTS: 'blinking_lights', MB_NEATLY_LINED_UP_TOOLS: 'lined_up_tools',
    MB_CABLE_CLUB_WIRELESS_MONITOR: 'wireless_monitor', MB_BATTLE_RECORDS: 'battle_records', MB_INDIGO_PLATEAU_SIGN_1: 'indigo_sign_1', MB_INDIGO_PLATEAU_SIGN_2: 'indigo_sign_2',
    MB_TRICK_HOUSE_PUZZLE_8_FLOOR: 'trick_house_slippery',
    MB_CRACKED_ICE: 'cracked_ice',
    MB_JUMP_SOUTH: 'ledge_south',
    MB_JUMP_NORTH: 'ledge_north',
    MB_JUMP_EAST: 'ledge_east',
    MB_JUMP_WEST: 'ledge_west',
    MB_COUNTER: 'counter',
    MB_PC: 'pc',
    MB_TELEVISION: 'television',
    MB_REGION_MAP: 'region_map',
    MB_RUNNING_SHOES_INSTRUCTION: 'running_shoes_manual',
    MB_PICTURE_BOOK_SHELF: 'picture_bookshelf',
    MB_BOOKSHELF: 'bookshelf',
    MB_POKEBLOCK_FEEDER: 'pokeblock_feeder',
    MB_POKEMON_CENTER_BOOKSHELF: 'pokecenter_bookshelf',
    MB_VASE: 'vase',
    MB_TRASH_CAN: 'trash_can',
    MB_SHOP_SHELF: 'shop_shelf',
    MB_BLUEPRINT: 'blueprint',
    MB_QUESTIONNAIRE: 'questionnaire',
    MB_POKEMART_SIGN: 'pokemart_sign',
    MB_POKEMON_CENTER_SIGN: 'pokemon_center_sign',
    MB_CAVE: 'cave',
    MB_CRACKED_FLOOR: 'cracked_floor',
    MB_CRACKED_FLOOR_HOLE: 'cracked_floor_hole',
    MB_MUDDY_SLOPE: 'muddy_slope',
    MB_BUMPY_SLOPE: 'bumpy_slope',
    MB_CYCLING_ROAD_PULL_DOWN: 'cycling_road_pull_down',
    MB_CYCLING_ROAD_PULL_DOWN_GRASS: 'cycling_road_pull_down_grass',
    MB_VERTICAL_RAIL: 'vertical_rail',
    MB_HORIZONTAL_RAIL: 'horizontal_rail',
    MB_ISOLATED_VERTICAL_RAIL: 'isolated_vertical_rail',
    MB_ISOLATED_HORIZONTAL_RAIL: 'isolated_horizontal_rail',
    MB_NO_RUNNING: 'no_running',
    MB_HOT_SPRINGS: 'hot_springs',
  };
  // Los lados cerrados, las escaleras de lado y las que cambian de mapa.
  const side = /^MB_IMPASSABLE_(\w+)$/.exec(mb);
  if (side?.[1]) return `impassable_${side[1].toLowerCase()}` as TileBehavior;
  const slanted = /^MB_SIDEWAYS_STAIRS_(LEFT|RIGHT)_SIDE(_TOP|_BOTTOM)?$/.exec(mb);
  if (slanted) return `side_stairs_${(slanted[1] ?? '').toLowerCase()}${(slanted[2] ?? '').toLowerCase()}` as TileBehavior;
  const stair = /^MB_(UP|DOWN)_(LEFT|RIGHT)_STAIR_WARP$/.exec(mb);
  if (stair) return `stairs_${(stair[1] ?? '').toLowerCase()}_${(stair[2] ?? '').toLowerCase()}` as TileBehavior;
  const hit = direct[mb];
  if (hit) return hit;
  // Bases secretas (antes que las reglas generales: MB_SECRET_BASE_BREAKABLE_DOOR no es una puerta de warp).
  if (/^MB_SECRET_BASE_SPOT_\w+_OPEN$/.test(mb)) return 'secret_base_door';
  if (/^MB_SECRET_BASE_SPOT_/.test(mb)) return 'secret_base_spot';
  const secretBase: Record<string, TileBehavior> = {
    MB_SECRET_BASE_PC: 'secret_base_pc',
    MB_SECRET_BASE_REGISTER_PC: 'secret_base_register_pc',
    MB_SECRET_BASE_WALL: 'secret_base_wall',
    MB_SECRET_BASE_NORTH_WALL: 'secret_base_north_wall',
    MB_SECRET_BASE_SCENERY: 'secret_base_scenery',
    MB_SECRET_BASE_TRAINER_SPOT: 'secret_base_trainer_spot',
    MB_SECRET_BASE_DECORATION: 'secret_base_decoration',
    MB_SECRET_BASE_DECORATION_BASE: 'secret_base_decoration_base',
    MB_HOLDS_SMALL_DECORATION: 'holds_small_decoration',
    MB_HOLDS_LARGE_DECORATION: 'holds_large_decoration',
    MB_SECRET_BASE_BALLOON: 'secret_base_balloon',
    MB_SECRET_BASE_IMPASSABLE: 'secret_base_impassable',
    MB_SECRET_BASE_GLITTER_MAT: 'secret_base_glitter_mat',
    MB_SECRET_BASE_JUMP_MAT: 'secret_base_jump_mat',
    MB_SECRET_BASE_SPIN_MAT: 'secret_base_spin_mat',
    MB_SECRET_BASE_SOUND_MAT: 'secret_base_sound_mat',
    MB_SECRET_BASE_BREAKABLE_DOOR: 'secret_base_breakable_door',
    MB_SECRET_BASE_SAND_ORNAMENT: 'secret_base_sand_ornament',
    MB_SECRET_BASE_HOLE: 'secret_base_hole',
    MB_SECRET_BASE_TV_SHIELD: 'secret_base_tv_shield',
    MB_SECRET_BASE_POSTER: 'secret_base_poster',
  };
  if (secretBase[mb]) return secretBase[mb];
  // Agua en la que se bucea (MetatileBehavior_IsDiveable) y fondo marino.
  if (mb === 'MB_DEEP_WATER' || mb === 'MB_INTERIOR_DEEP_WATER') return 'dive_water';
  if (mb === 'MB_SOOTOPOLIS_DEEP_WATER') return 'calm_dive_water';
  if (mb === 'MB_NO_SURFACING') return 'no_surfacing';
  if (mb === 'MB_SEAWEED_NO_SURFACING') return 'seaweed_no_surfacing';
  if (mb === 'MB_SEAWEED') return 'seaweed';
  // Resto del agua navegable (TILE_FLAG_SURFABLE): océano, estanques, corrientes, agua rápida…
  if (/WATER|CURRENT/.test(mb) && !/SHALLOW|PUDDLE|DOOR|ARROW_WARP|SPLASH/.test(mb)) return 'deep_water';
  if (/DOOR/.test(mb)) return 'door';
  if (mb === 'MB_ROCK_STAIRS') return 'rock_stairs';
  if (mb === 'MB_ROCK_CLIMB') return 'rock_climb';
  if (/STAIR/.test(mb)) return 'stairs';
  if (/ARROW_WARP/.test(mb)) return 'arrow_warp';
  if (mb === 'MB_MOSSDEEP_GYM_WARP') return 'teleport_warp';
  // Las arenas del gimnasio de Lavaridge: las que se tragan al jugador y las que lo lanzan hacia arriba.
  if (mb === 'MB_LAVARIDGE_GYM_1F_WARP') return 'ash_warp';
  if (mb === 'MB_LAVARIDGE_GYM_B1F_WARP') return 'geyser_warp';
  if (/WARP/.test(mb)) return 'warp_pad';
  if (/SIGN/.test(mb)) return 'sign';
  if (/BOOKSHELF/.test(mb)) return 'bookshelf';
  return 'normal';
};

/** Entradas de las bases secretas, cerradas y abiertas (sSecretBaseEntranceMetatiles de secret_base.c). */
const SECRET_BASE_ENTRANCE_METATILES = [
  'METATILE_General_SecretBase_TreeLeft', 'METATILE_General_SecretBase_VineLeft',
  'METATILE_General_SecretBase_TreeRight', 'METATILE_General_SecretBase_VineRight',
  'METATILE_General_RedCaveIndent', 'METATILE_General_RedCaveOpen',
  'METATILE_General_YellowCaveIndent', 'METATILE_General_YellowCaveOpen',
  'METATILE_General_BlueCaveIndent', 'METATILE_General_BlueCaveOpen',
  'METATILE_Fallarbor_BrownCaveIndent', 'METATILE_Fallarbor_BrownCaveOpen',
  'METATILE_Fortree_SecretBase_Shrub', 'METATILE_Fortree_SecretBase_ShrubOpen',
];
/** Primer metatile del tileset secundario (NUM_METATILES_IN_PRIMARY). */
const NUM_METATILES_IN_PRIMARY = 512;

/** Metatiles que ponen specials en C (no aparecen en los scripts). */
/** Pantallas de PC encendida/apagada (DoPCTurnOnEffect): pueden aparecer en cualquier interior. */
const PC_METATILES = [
  'METATILE_Building_PC_On', 'METATILE_Building_PC_Off',
  'METATILE_BrendansMaysHouse_BrendanPC_On', 'METATILE_BrendansMaysHouse_BrendanPC_Off',
  'METATILE_BrendansMaysHouse_MayPC_On', 'METATILE_BrendansMaysHouse_MayPC_Off',
] as const;

const SPECIAL_METATILES: Readonly<Record<string, readonly string[]>> = {
  PetalburgCity_Gym: [0, 1, 2, 3, 4].map((i) => `METATILE_PetalburgGym_SlidingDoor_Frame${i}`),
  // SootopolisGymIcePerStepCallback: el hielo agrietado y el roto.
  SootopolisCity_Gym_1F: ['METATILE_SootopolisGym_Ice_Cracked', 'METATILE_SootopolisGym_Ice_Broken'],
  // PacifidlogBridgePerStepCallback y FortreeBridgePerStepCallback: los troncos y los puentes.
  PacifidlogTown: ['Floating', 'HalfSubmerged', 'Submerged'].flatMap((s) => ['HorizontalLeft', 'HorizontalRight', 'VerticalBottom', 'VerticalTop'].map((p) => `METATILE_Pacifidlog_${s}Logs_${p}`)),
  FortreeCity: ['BridgeOverGrass_Lowered', 'BridgeOverGrass_Raised', 'BridgeOverTrees_Lowered', 'BridgeOverTrees_Raised'].map((n) => `METATILE_Fortree_${n}`),
};

/** Desde dónde hay que mirar un cartel. */
const facingFromBg = (dir: string | undefined): Direction | 'any' => {
  if (!dir || /ANY/.test(dir)) return 'any';
  return initialFacingOf(dir.replace('NORTH', 'UP').replace('SOUTH', 'DOWN').replace('WEST', 'LEFT').replace('EAST', 'RIGHT'));
};

const METHOD_OF: Record<string, EncounterMethod> = {
  land_mons: 'land',
  water_mons: 'water',
  rock_smash_mons: 'rock_smash',
  hidden_mons: 'hidden',
};
const ROD_METHOD: Record<string, EncounterMethod> = { old_rod: 'fishing_old', good_rod: 'fishing_good', super_rod: 'fishing_super' };

/** La variable que elige las tablas de los mapas que tienen varias (GetCurrentMapWildMonHeaderId: solo la Cueva Cambiante). */
export const ENCOUNTER_SET_VARIABLE = 'VAR_ALTERING_CAVE_WILD_SET';

/** Las otras tablas de un mapa que tiene varias a la misma hora (gAlteringCave2…), o nada si solo tiene una. */
const encounterSets = (data: RawEncounters, mapConstant: string, version: SourceVersion): Pick<WorldMapData, 'encounterSets'> => {
  // Todas las del mapa sin hora, en su orden; en Kanto, las de Rojo Fuego (las de Verde Hoja van con la suya).
  const labels = data.wild_encounter_groups
    .flatMap((group) => group.encounters)
    .filter((e) => e.map === mapConstant && !(version === 'firered' && isOfVersion(e, 'LeafGreen')))
    .map((e) => String(e['base_label'] ?? ''))
    .filter((label) => !/_(Morning|Day|Evening|Night)$/.test(label));
  if (labels.length < 2) return {};
  // Cada una se lee como si fuera la única del mapa; la primera ya está en `encounters`.
  const tables = labels.slice(1).map((label) => encounterTables({
    ...data,
    wild_encounter_groups: data.wild_encounter_groups.map((group) => ({ ...group, encounters: group.encounters.filter((e) => e.map !== mapConstant || [label, label.replace(/FireRed$/, 'LeafGreen')].includes(String(e['base_label']))) })),
  }, mapConstant, version));
  return { encounterSets: { variable: ENCOUNTER_SET_VARIABLE, tables } };
};

/** Los encuentros salvajes de un mapa. */
const encounterTables = (data: RawEncounters, mapConstant: string, version: SourceVersion): EncounterTable[] => {
  const tables: EncounterTable[] = [];
  for (const group of data.wild_encounter_groups) {
    const fields = group.fields ?? [];
    // Rojo Fuego: sus zonas, con los exclusivos de Verde Hoja al 50 % en el hueco en el que salen allí.
    const kanto = version === 'firered';
    const exclusive = kanto ? exclusiveSpecies(group.encounters, 'FireRed', 'LeafGreen') : new Set<string>();
    const twin = kanto ? group.encounters.find((e) => e.map === mapConstant && isOfVersion(e, 'LeafGreen')) : undefined;
    // Las variantes por hora llevan sufijo en su base_label (gRoute101_Night): la primera sin sufijo y una por hora.
    const timeOf = (e: RawEncounters['wild_encounter_groups'][number]['encounters'][number]): TimeOfDay | undefined =>
      /_(Morning|Day|Evening|Night)$/.exec(String(e['base_label'] ?? ''))?.[1]?.toLowerCase() as TimeOfDay | undefined;
    const seen = new Set<string>();
    const entries = group.encounters.filter((e) => e.map === mapConstant && !(kanto && isOfVersion(e, 'LeafGreen'))).filter((e) => {
      const key = timeOf(e) ?? '';
      return !seen.has(key) && !!seen.add(key);
    });
    if (entries.length === 0) continue;
    for (const entry of entries) for (const field of fields) {
      const time = timeOf(entry);
      const raw = entry[field.type];
      if (!raw || typeof raw === 'string') continue;
      const other = twin?.[field.type];
      const slotsOf = (indices: readonly number[]): EncounterTable['slots'] =>
        shareSlots(raw.mons, other && typeof other === 'object' ? other.mons : [], exclusive, indices, field.encounter_rates).map((m) => ({
          speciesId: constToId(m.species, 'SPECIES_') as EncounterTable['slots'][number]['speciesId'],
          minLevel: m.min_level,
          maxLevel: m.max_level,
          weight: m.weight,
        }));
      if (field.groups) {
        for (const [rod, indices] of Object.entries(field.groups)) {
          const method = ROD_METHOD[rod];
          if (method) tables.push({ method, ...(time ? { time } : {}), rate: raw.encounter_rate, slots: slotsOf(indices) });
        }
      } else {
        const method = METHOD_OF[field.type];
        if (method) tables.push({ method, ...(time ? { time } : {}), rate: raw.encounter_rate, slots: slotsOf(raw.mons.map((_, i) => i)) });
      }
    }
    break;
  }
  return tables;
};

/** Donde se refleja la gente o se hacen ondas (MetatileBehavior_IsReflective). */
const REFLECTIVE: ReadonlySet<TileBehavior> = new Set<TileBehavior>(['pond_water', 'puddle', 'ice', 'calm_dive_water', 'reflection_under_bridge']);

/** ¿Se mueve algo en ese tileset? */
const moves = (tileset: ComposedTileset): boolean => tileset.animations.length > 0 || Object.keys(tileset.cycles).length > 0;

/** Tilemap ortogonal de Tiled 1.10 con tileset embebido y capas below/above/events. */
const toTiled = (map: WorldMapData, tilesetKey: string, ts: ComposedTileset, below: number[], above: number[]) => {
  let objectId = 1;
  const props = (o: Record<string, string | number | boolean | null | undefined>) =>
    Object.entries(o)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([name, value]) => ({ name, type: typeof value === 'number' ? 'int' : typeof value === 'boolean' ? 'bool' : 'string', value }));
  // Lo que tapa los reflejos y las ondas del agua: lo que va en BG2 (todo el metatile si es NORMAL; la mitad de arriba si es
  // COVERED). Solo en los mapas donde los hay.
  const covers = map.tiles.some((t) => REFLECTIVE.has(t.behavior));
  const cover = !covers ? null : below.map((gid) => {
    const metatile = Math.floor((gid - 1) / 2);
    const type = ((ts.attributes[metatile] ?? 0) >> 12) & 0xf;
    return gid === 0 ? 0 : type === LAYER_NORMAL ? gid : type === LAYER_COVERED && ts.hasCover[metatile] ? gid + 1 : 0;
  });
  const object = (type: string, x: number, y: number, properties: Record<string, string | number | boolean | null | undefined>) => ({
    id: objectId++, name: type, type, x: x * METATILE_SIZE, y: y * METATILE_SIZE,
    width: METATILE_SIZE, height: METATILE_SIZE, rotation: 0, visible: true, properties: props(properties),
  });
  const objects = [
    ...map.warps.map((w, i) => object('warp', w.at.x, w.at.y, { index: i, destinationMap: w.destinationMap, destinationWarpId: w.destinationWarpId })),
    ...map.events.map((e) => object(e.kind, e.at.x, e.at.y, {
      ...('scriptId' in e ? { scriptId: e.scriptId } : {}),
      ...('weather' in e ? { weather: e.weather } : {}),
      ...('localId' in e ? { localId: e.localId, graphicsId: e.graphicsId, facing: e.facing } : {}),
      ...('condition' in e && e.condition ? { variable: e.condition.variable, value: e.condition.value } : {}),
    })),
  ];
  const layer = (id: number, name: string, data: number[]) => ({
    id, name, type: 'tilelayer', width: map.width, height: map.height, x: 0, y: 0, opacity: 1, visible: true, data,
  });
  return {
    type: 'map', version: '1.10', tiledversion: '1.10.2', orientation: 'orthogonal', renderorder: 'right-down',
    infinite: false, width: map.width, height: map.height, tilewidth: METATILE_SIZE, tileheight: METATILE_SIZE,
    nextlayerid: cover ? 5 : 4, nextobjectid: objectId,
    properties: props({ mapId: map.id, music: map.music, weather: map.weather }),
    layers: [
      layer(1, 'below', below),
      layer(2, 'above', above),
      ...(cover ? [layer(4, 'cover', cover)] : []),
      { id: 3, name: 'events', type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true, objects },
    ],
    tilesets: [{
      firstgid: 1, name: tilesetKey, image: `../tilesets/${tilesetKey}.png`,
      imagewidth: ts.imageWidth, imageheight: ts.imageHeight, tilewidth: METATILE_SIZE, tileheight: METATILE_SIZE,
      tilecount: ts.tileCount, columns: ts.columns, margin: 0, spacing: 0,
      // Dónde está lo que se mueve (TileAnimator del motor).
      ...(moves(ts) ? { properties: props({ animations: `../tilesets/${tilesetKey}.json` }) } : {}),
    }],
  };
};
