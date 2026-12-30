import { tablesAt, type EncounterTime } from './EncounterRules';
import { withSwarm } from './Swarms';
import type { TimeOfDay } from './TimeOfDay';
import type { NpcMovement } from './NpcMovement';
import type { Brand } from '../../shared/Brand';
import type { Direction } from './Direction';
import type { SpeciesId } from '../pokemon/Species';
import { Collision, type Elevation, type TileBehavior } from './TileBehavior';
import { TilePosition, type TilePositionData } from './TilePosition';

export type MapId = Brand<string, 'MapId'>;
/** Marca un texto como identificador de mapa. */
export const MapId = (value: string): MapId => value as MapId;

export interface MapTile {
  readonly collision: Collision;
  readonly elevation: Elevation;
  readonly behavior: TileBehavior;
}

export interface Warp {
  readonly at: TilePositionData;
  readonly destinationMap: MapId;
  /** Índice del warp de destino (equivale a dest_warp_id en map.json). */
  readonly destinationWarpId: number;
}

export interface MapConnection {
  readonly direction: Direction;
  readonly mapId: MapId;
  /** Desplazamiento en tiles a lo largo del borde (offset de map.json). */
  readonly offset: number;
}

export type EncounterMethod = 'land' | 'water' | 'rock_smash' | 'fishing_old' | 'fishing_good' | 'fishing_super'
  /** Los que solo salen buscándolos (hidden_mons, el DexNav); su tasa dice dónde: 0 en tierra, 1 en el agua. */
  | 'hidden'
  /** Los que caen de un árbol al sacudirlo (`ShakeTrees.ts`): no van en las tablas del mapa. */
  | 'shake_tree';

export interface EncounterSlot {
  readonly speciesId: SpeciesId;
  readonly minLevel: number;
  readonly maxLevel: number;
  /** Peso relativo del slot (pokeemerald usa tablas de porcentajes fijos por índice). */
  readonly weight: number;
}

export interface EncounterTable {
  readonly method: EncounterMethod;
  /** Solo a esta hora (`encounters.byTime`). */
  readonly time?: TimeOfDay;
  /** Tasa base de encuentro (encounter_rate en wild_encounters.json). */
  readonly rate: number;
  readonly slots: readonly EncounterSlot[];
  /** Con una emisión de la radio puesta, qué especie va en cada hueco que cambia (por su puesto). */
  readonly broadcasts?: Readonly<Record<string, Readonly<Record<number, SpeciesId>>>>;
}

export interface MapObjectEvent {
  readonly kind: 'npc' | 'item_ball' | 'trainer';
  readonly localId: number;
  /** Nombre simbólico (LOCALID_*) con el que lo citan los scripts, si lo tiene. */
  readonly localIdName?: string;
  /** Árbol de bayas (MOVEMENT_TYPE_BERRY_TREE_GROWTH): número de árbol BERRY_TREE_*. */
  readonly berryTreeId?: number;
  /** Árbol que da frutos cada día: su número en `GameConfig.fruitTrees`. */
  readonly fruitTreeId?: number;
  /** Estado del árbol (solo en el mapa "efectivo" de la sesión): baya plantada y etapa. */
  readonly berryTree?: { readonly item: string; readonly stage: number } | null;
  /** El objeto que hay en una Poké Ball del suelo (ITEM_*) y cuántos. */
  readonly item?: { readonly id: string; readonly quantity: number };
  readonly at: TilePositionData;
  readonly graphicsId: string;
  /**
   * Con graphicsId var_N: el valor de VAR_OBJ_GFX_ID_N cuando se creó el objeto (tras ON_TRANSITION, o con addobject).
   * Como en el original, ocultarlo y volver a mostrarlo (hideobjectat / showobjectat) no lo cambia.
   */
  readonly gfxValue?: number;
  /** Su cercado: se mueve por él aunque sean casillas macizas para el jugador (los que se dejan en la guardería). */
  readonly pen?: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
  /** Una estatua: el dibujo de siempre, en piedra. */
  readonly stone?: boolean;
  readonly facing: Direction;
  readonly scriptId: string | null;
  readonly trainerId?: string;
  readonly sightRange?: number;
  /** TRAINER_TYPE_SEE_ALL_DIRECTIONS / TRAINER_TYPE_BURIED: ve en las cuatro direcciones (sur, norte, oeste, este). */
  /** Una roca que, si cae por un agujero, aparece en el piso de abajo: la flag que la escondía allí. */
  readonly revealFlag?: string;
  readonly seesAllDirections?: boolean;
  /** Flag que, si está activada, oculta el objeto (campo "flag" de map.json). */
  readonly hideFlag?: string;
  /** Movimiento autónomo (si no tiene, se queda quieto mirando a `facing`). */
  readonly movement?: NpcMovement;
  /** Cuántas casillas puede alejarse de su posición original al deambular. */
  readonly range?: { readonly x: number; readonly y: number };
  /** Entrenador escondido hasta que ve al jugador: bajo la ceniza, o detrás de un árbol o de una roca pintados. */
  readonly disguise?: 'buried' | 'tree' | 'mountain';
  /** Objetos de referencia para los scripts que no se dibujan (MOVEMENT_TYPE_INVISIBLE). */
  readonly invisible?: boolean;
  /** Quien sigue al jugador (no le corta el paso): su Pokémon o un personaje. */
  readonly follower?: 'pokemon' | 'npc';
  /** Un salvaje a la vista (VisibleWildService): chocar con él empieza el combate. */
  readonly wild?: true;
  /** Va montado en el agua sobre un Pokémon (el acompañante, con Surf). */
  readonly onSurfBlob?: true;
}

/** ¿Está visible el objeto para el jugador? (Los ocultos ni se dibujan, ni bloquean, ni se habla con ellos.) */
export const isObjectVisible = (event: MapEvent, flags: { hasFlag(flag: string): boolean }): boolean =>
  !('hideFlag' in event && event.hideFlag !== undefined && flags.hasFlag(event.hideFlag));

export interface MapTriggerEvent {
  readonly kind: 'coord_trigger';
  readonly at: TilePositionData;
  readonly scriptId: string;
  /** Variable/valor que activa el disparador (como en coord_events de pokeemerald). */
  readonly condition?: { readonly variable: string; readonly value: number };
}

export interface MapSignEvent {
  readonly kind: 'sign';
  readonly at: TilePositionData;
  readonly scriptId: string | null;
  readonly facing?: Direction | 'any';
}

/** Objeto escondido (bg_events de tipo hidden_item): se recoge pulsando A delante, y lo encuentra el Zahorí. */
export interface MapHiddenItemEvent {
  readonly kind: 'hidden_item';
  readonly at: TilePositionData;
  readonly scriptId: string | null;
  /** Constante del objeto (ITEM_*) y cuántos hay. */
  readonly item: string;
  readonly quantity: number;
  /** La que se activa al recogerlo. */
  readonly flag: string;
  /** Solo se encuentra al pisarlo, no al pulsar A. */
  readonly underfoot?: boolean;
}

/** Casilla que cambia el clima al pisarla (coord_events de tipo weather). */
export interface MapWeatherTriggerEvent {
  readonly kind: 'weather_trigger';
  readonly at: TilePositionData;
  readonly weather: string;
}

/**
 * Hueco donde se puede hacer una base secreta (bg_events de tipo secret_base): se usa Poder Secreto mirando hacia
 * él (hacia arriba) y, si es la base del jugador, se entra empujando contra la entrada abierta.
 */
export interface MapSecretBaseEvent {
  readonly kind: 'secret_base';
  readonly at: TilePositionData;
  /** SECRET_BASE_*_N: el mapa de la base es baseId / 10 (su grupo); las unidades distinguen el sitio. */
  readonly baseId: number;
}

export type MapEvent = MapObjectEvent | MapTriggerEvent | MapSignEvent | MapHiddenItemEvent | MapWeatherTriggerEvent | MapSecretBaseEvent;

/** Representación serializable producida por el data-pipeline. */
export interface MetatileInfo {
  readonly behavior: TileBehavior;
  readonly above: boolean;
  /** METATILE_LAYER_TYPE_* (0 normal, 1 cubierto, 2 partido): los adornos que no son de suelo pisable lo usan. */
  readonly layer?: number;
}

/** Cambio de una casilla por un script (setmetatile): nuevo metatile y si se puede pisar. */
export interface MetatileChange {
  readonly x: number;
  readonly y: number;
  readonly metatile: number;
  readonly impassable: boolean;
  /** Elevación nueva (MapGridSetMetatileEntryAt: la tarima y el tobogán de las bases secretas). */
  readonly elevation?: number;
}

/** Una puerta que se abre y se cierra (field_door.c): su dibujo, con tres fotogramas seguidos de cerrada a abierta. */
export interface DoorArt {
  readonly image: string;
  readonly sound: string;
  /** Lo que ocupa, en casillas: hacia arriba y hacia un lado de la que se pisa. */
  readonly width: 1 | 2;
  readonly height: 1 | 2;
  /** De dos hojas, y la que se pisa es la de la derecha. */
  readonly right?: true;
}

export interface WorldMapData {
  /** Las puertas que se abren, por el metatile de la casilla que se pisa. */
  readonly doors?: Readonly<Record<string, DoorArt>>;
  /** Metatile de cada casilla (bits 0-9 de map.bin), para los specials que lo leen. */
  readonly metatileIds?: readonly number[];
  /** Los 2×2 metatiles del borde (border.bin) que se ven fuera del mapa, por filas. */
  readonly border?: readonly number[];
  readonly id: MapId;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** Fila mayor: índice = y * width + x. */
  readonly tiles: readonly MapTile[];
  readonly warps: readonly Warp[];
  readonly connections: readonly MapConnection[];
  readonly encounters: readonly EncounterTable[];
  /** Otras tablas para el mismo mapa según una variable: con 0 (o fuera de la lista) valen `encounters`; con 1, la primera… */
  readonly encounterSets?: { readonly variable: string; readonly tables: readonly (readonly EncounterTable[])[] };
  readonly events: readonly MapEvent[];
  readonly music: string | null;
  readonly weather: string | null;
  /**
   * Metatiles que los scripts de este mapa pueden poner (setmetatile): comportamiento y si
   * tienen capa sobre el jugador. Clave = id del metatile.
   */
  readonly metatiles?: Readonly<Record<string, MetatileInfo>>;
  /** Oscuridad (0 = luz normal … 8 = a oscuras), como en las cuevas o el gimnasio de Dewford. */
  readonly flashLevel?: number;
  /** El radio de luz en píxeles (la Pirámide Batalla: pyramidLightRadius, en vez de los niveles del Destello). */
  readonly lightRadius?: number;
  /** Casillas cambiadas en tiempo de juego (solo en el mapa "efectivo" de la sesión). */
  readonly tileOverrides?: readonly MetatileChange[];
  /** Nombre de la zona (región del mapa: "PETALBURG CITY", "ROUTE 104"…). */
  readonly regionName?: string | null;
  /** MAPSEC_* de la zona (para el mapa de la región). */
  readonly regionMapSection?: string;
  /** Tipo de mapa: town, city, route, ocean_route, underground, indoor, underwater, secret_base… */
  readonly mapType?: string;
  /** Escena de combate del mapa (MAP_BATTLE_SCENE_*: gym, magma, sidney…); sin ella, la normal. */
  readonly battleScene?: string;
  /** Sin nada mejor, sus combates son en la arena (la Ruta 113, cubierta de ceniza). */
  readonly sandyBattles?: true;
  /** Mapa al que se baja buceando (conexión "dive") y al que se sube al emerger ("emerge"). */
  readonly diveMap?: MapId;
  readonly emergeMap?: MapId;
  /** Mapa a oscuras en el que alumbran algunos personajes: el gráfico del que lleva luz y su radio, en puntos. */
  readonly lights?: Readonly<Record<string, number>>;
  /** Mapa a oscuras hasta usar Destello (requires_flash). */
  readonly requiresFlash?: boolean;
  /** Se puede salir con Excavar o una Cuerda Huida (allow_escaping). */
  readonly allowEscaping?: boolean;
  /** Se puede ir en bici (allow_cycling) y correr (allow_running; por defecto sí). */
  readonly allowCycling?: boolean;
  readonly allowRunning?: boolean;
  /** Hierba que se puede segar con Corte: casilla y metatile segado. */
  readonly cutGrass?: readonly MetatileChange[];
  /** Si al entrar se muestra el cartel con el nombre de la zona (show_map_name). */
  readonly showMapName?: boolean;
  /** Las luces que se encienden de noche. */
  readonly nightLights?: readonly import('./NightLights').NightLight[];
  /** Lo grande que cambia de sitio (plataformas, verjas…). */
  readonly machines?: readonly import('./MapMachines').MapMachine[];
  /** Los huecos del mapa en los que el jugador elige qué va, y los Pokémon de cada trozo (`GameConfig.safari.areas`). */
  readonly blocks?: import('./MapBlocks').MapBlocks;
  readonly blockWild?: readonly (readonly import('../safari/SafariAreas').AreaWild[])[];
  /** Lo que se enciende al chocar con unas casillas o al pisarlas. */
  readonly flashes?: import('./MapMachines').TileFlashes;
  /** Ruta del tilemap compatible con Tiled que usará el renderer. */
  readonly tiledAsset: string;
  /**
   * Layouts por los que los scripts del mapa pueden cambiar el suyo al cargarlo (setmaplayoutindex): mismas medidas,
   * otras casillas y otro tilemap (la marea de una cueva, una sala limpia…).
   */
  readonly layouts?: Readonly<Record<string, MapLayoutVariant>>;
}

/** Un layout alternativo de un mapa (setmaplayoutindex). */
export interface MapLayoutVariant {
  readonly tiles: readonly MapTile[];
  readonly metatileIds: readonly number[];
  readonly cutGrass?: readonly MetatileChange[];
  readonly tiledAsset: string;
  /** Objetos que pone el layout (los entrenadores de un piso de la Colina Entrenador): sustituyen a los del mapa. */
  readonly events?: readonly MapEvent[];
}

const OUT_OF_BOUNDS: MapTile = { collision: Collision.Blocked, elevation: 0, behavior: 'unknown' };

/** Agregado de solo lectura con consultas espaciales. */
export class WorldMap {
  private readonly warpIndex = new Map<string, Warp>();

  constructor(readonly data: WorldMapData) {
    if (data.tiles.length !== data.width * data.height) {
      throw new RangeError(
        `Mapa ${data.id}: ${data.tiles.length} tiles para ${data.width}x${data.height}`,
      );
    }
    for (const warp of data.warps) this.warpIndex.set(key(warp.at.x, warp.at.y), warp);
  }

  /** El identificador del mapa. */
  get id(): MapId {
    return this.data.id;
  }

  /** ¿Está esa casilla dentro del mapa? */
  contains(pos: TilePosition): boolean {
    return pos.x >= 0 && pos.y >= 0 && pos.x < this.data.width && pos.y < this.data.height;
  }

  /** La casilla de esa posición; fuera del mapa, una por la que no se pasa. */
  tileAt(pos: TilePosition): MapTile {
    if (!this.contains(pos)) return OUT_OF_BOUNDS;
    return this.data.tiles[pos.y * this.data.width + pos.x] ?? OUT_OF_BOUNDS;
  }

  /** La entrada que hay en esa casilla, si la hay. */
  warpAt(pos: TilePosition): Warp | undefined {
    return this.warpIndex.get(key(pos.x, pos.y));
  }

  /** El mismo mapa con una entrada en otra casilla; si no la hay, tal cual. */
  withWarpAt(index: number, { x, y }: { readonly x: number; readonly y: number }): WorldMap {
    if (!this.data.warps[index]) return this;
    return new WorldMap({ ...this.data, warps: this.data.warps.map((warp, i) => (i === index ? { ...warp, at: { ...warp.at, x, y } } : warp)) });
  }

  /** La entrada con ese número. */
  warpById(index: number): Warp | undefined {
    return this.data.warps[index];
  }

  /** El mapa vecino por ese lado, si lo hay. */
  connection(direction: Direction): MapConnection | undefined {
    return this.data.connections.find((c) => c.direction === direction);
  }

  /** El mapa con las tablas de encuentros que le tocan según su variable (GetCurrentMapWildMonHeaderId: la Cueva Cambiante). */
  withEncounterSet(getVar: (variable: string) => number): WorldMap {
    const sets = this.data.encounterSets;
    const encounters = sets?.tables[getVar(sets.variable) - 1];
    return encounters ? new WorldMap({ ...this.data, encounters }) : this;
  }

  /** La tabla de ese método a esa hora (`encounters.byTime`; sin hora, la de siempre). */
  encounterTable(method: EncounterMethod, time: EncounterTime | null = null): EncounterTable | undefined {
    return withSwarm(tablesAt(this.data.encounters, time).find((e) => e.method === method), String(this.id), time?.swarm);
  }

  /** Los eventos de esa casilla. */
  eventsAt(pos: TilePosition): readonly MapEvent[] {
    return this.data.events.filter((e) => e.at.x === pos.x && e.at.y === pos.y);
  }
}

/** Unas coordenadas como texto, para usarlas de clave. */
const key = (x: number, y: number): string => `${x},${y}`;
