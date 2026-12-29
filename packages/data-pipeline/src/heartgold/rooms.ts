/**
 * Las salas del Frente Batalla. En el original no son mapas del campo, sino pantallas pintadas de una pieza (a/1/8/3) con sus propios guiones;
 * aquí cada una es un mapa pequeño, con su gente escondida hasta que su guion la saca.
 */
import type { MapEvent, MapId, MapTile, WorldMapData } from '@pokejs/core';
import { UNITS } from './land';
import { unpackLz } from './lz';
import { tiledOf, type ExtractedMap } from './maps';
import { ROOM_SCRIPTS, isPlayerSprite, readRoomScript, roomVariable, type RoomPerson, type RoomScript } from './roomScripts';
import type { HeartGoldSource } from './source';
import type { ChallengeFacility } from '@pokejs/core';
import { MetatileBook } from './tiles';

/** Las pantallas: su dibujo, sus casillas y su paleta. */
const PICTURES = 'a/1/8/3';
/** Dónde empieza lo que cuenta en cada clase de fichero, detrás de su cabecera. */
const AT = { tiles: 0x30, colors: 0x28, size: 0x18, cells: 0x24 } as const;
/** Lado de una pieza de dibujo, y los colores de cada paleta. */
const PIECE = 8;
const COLORS = 256;

/** Una capa: qué pantalla, con qué casillas y qué colores. */
type Layer = readonly [screen: number, tiles: number, colors: number];

/** Una sala, como la cuenta sFrontierMapParams (frontier_map_params.c). */
export interface Room {
  /** Con qué número la llaman los guiones. */
  readonly mode: number;
  readonly facility: ChallengeFacility;
  readonly script: number;
  readonly messages: string;
  readonly music: string;
  readonly back: Layer;
  readonly front?: Layer;
  /** Cuánto se corre el dibujo a la derecha para que la gente caiga en el centro de una casilla, y cuánto hacia abajo sus pies. */
  readonly shift: number;
  readonly drop: number;
}

/** Las salas en las que se juega; las demás son para mirar récords o no se usan. */
export const ROOMS: readonly Room[] = [
  { mode: 3, facility: 'factory', script: 1, messages: '0195', music: 'seq_gs_bf_factory', back: [2, 0, 148], front: [3, 0, 148], shift: 8, drop: 0 },
  { mode: 4, facility: 'factory', script: 1, messages: '0195', music: 'seq_gs_bf_factory', back: [1, 0, 148], shift: 8, drop: 0 },
  { mode: 5, facility: 'tower', script: 6, messages: '0096', music: 'seq_gs_battletower', back: [54, 49, 160], front: [55, 49, 160], shift: 0, drop: 0 },
  { mode: 6, facility: 'tower', script: 7, messages: '0096', music: 'seq_gs_battletower', back: [51, 49, 160], front: [52, 49, 160], shift: 0, drop: 0 },
  { mode: 7, facility: 'tower', script: 8, messages: '0097', music: 'seq_gs_battletower', back: [53, 49, 160], shift: 8, drop: 8 },
  { mode: 8, facility: 'tower', script: 9, messages: '0098', music: 'seq_gs_battletower', back: [50, 49, 160], shift: 8, drop: 8 },
  { mode: 9, facility: 'hall', script: 3, messages: '0441', music: 'seq_gs_bf_stage', back: [17, 16, 151], shift: 8, drop: 0 },
  { mode: 10, facility: 'hall', script: 3, messages: '0441', music: 'seq_gs_bf_stage', back: [20, 14, 150], shift: 8, drop: 0 },
  { mode: 11, facility: 'castle', script: 0, messages: '0032', music: 'seq_gs_bf_castle', back: [26, 25, 154], shift: 8, drop: 0 },
  { mode: 12, facility: 'castle', script: 0, messages: '0032', music: 'seq_gs_bf_castle', back: [30, 29, 159], front: [33, 29, 159], shift: 8, drop: 0 },
  { mode: 13, facility: 'castle', script: 0, messages: '0032', music: 'seq_gs_bf_castle', back: [28, 27, 155], shift: 8, drop: 0 },
  { mode: 15, facility: 'arcade', script: 2, messages: '0426', music: 'seq_gs_bf_roulette', back: [59, 60, 162], shift: 8, drop: 0 },
  { mode: 16, facility: 'arcade', script: 2, messages: '0426', music: 'seq_gs_bf_roulette', back: [56, 58, 161], shift: 8, drop: 0 },
];

/** El nombre de su mapa. */
export const roomMap = (mode: number): string => `ChallengeRoom${mode}`;
/** ¿Es una de ellas? */
export const isRoomMap = (name: string): boolean => /^ChallengeRoom\d+$/.test(name);
/** Por dónde se entra en el guion de una sala. */
export const roomLabel = (script: number, mark: string): string => `Room${script}_${mark}`;
/** La bandera que esconde a cada persona de una sala. */
export const personFlag = (id: number): string => `FLAG_HIDE_CHALLENGE_PERSON_${id}`;
/** Su número en el mapa: el jugador es el 255 y nadie puede ser el 0. */
export const personId = (id: number): number => id + 1;
/** La variable que dice el dibujo de quien no lo tiene fijo. */
export const lookVariable = (sprite: number): string => `VAR_OBJ_GFX_ID_${(sprite & 0xf).toString(16).toUpperCase()}`;
/** Si un dibujo lo dice una variable. */
const isVariable = (sprite: number): boolean => sprite >= 0x8000;

/** La casilla de alguien: sus coordenadas son el centro de su dibujo, y en el motor manda dónde pisa. */
export const roomSpot = (room: Pick<Room, 'shift' | 'drop'>, person: Pick<RoomPerson, 'x' | 'y'>): { readonly x: number; readonly y: number } => ({
  x: Math.floor((person.x + room.shift) / UNITS), y: Math.floor((person.y + room.drop - UNITS) / UNITS),
});

/** Los guiones de las salas, ya leídos, con su número. */
export const readRooms = (source: HeartGoldSource): ReadonlyMap<number, RoomScript> => {
  const files = source.narc(ROOM_SCRIPTS);
  return new Map([...new Set(ROOMS.map((room) => room.script))].map((n) => [n, readRoomScript(files[n] as Buffer)] as const));
};

/** La Torre pide el dibujo del jugador (0) y el de su aliado (1) con la misma acción. */
export const isOwnLook = (op: string, args: readonly string[]): boolean => op === 'TowerAction' && args[0] === '55' && args[1] === '0';
/** Las variables en las que un guion guarda el dibujo del jugador: quien lo lleva es él. */
export const playerLooks = (script: RoomScript): ReadonlySet<string> =>
  new Set(script.blocks.flatMap((block) => block.commands.flatMap(({ op, args }) => (op === 'GetPlayerSpriteId' ? [args[0] ?? ''] : isOwnLook(op, args) ? [args.at(-1) ?? ''] : []))));

/** ¿Es el jugador? O lleva su dibujo por una variable, o es el dibujo del jugador y se ve (cuando no se ve, es la cámara). */
export const isPlayer = (person: RoomPerson, looks: ReadonlySet<string>): boolean =>
  (isVariable(person.sprite) && !isPlayerSprite(person.sprite) && looks.has(roomVariable(person.sprite))) || (isPlayerSprite(person.sprite) && person.visible);
/** ¿Es la cámara? */
export const isCamera = (person: RoomPerson): boolean => isPlayerSprite(person.sprite) && !person.visible;

/** Pinta una capa en su lienzo. Lo que no pinta queda transparente. */
export const paintLayer = (files: readonly Buffer[], [screen, tiles, colors]: Layer): { readonly width: number; readonly height: number; readonly rgba: Uint8Array } => {
  const map = files[screen] as Buffer;
  const pieces = (files[tiles] as Buffer).subarray(AT.tiles);
  const palette = (files[colors] as Buffer).subarray(AT.colors);
  const [width, height] = [map.readUInt16LE(AT.size), map.readUInt16LE(AT.size + 2)];
  const rgba = new Uint8Array(width * height * 4);
  const across = width / PIECE;
  for (let i = 0; i < across * (height / PIECE); i++) {
    // Cada casilla: qué pieza es, si va del revés y con qué paleta.
    const entry = map.readUInt16LE(AT.cells + i * 2);
    for (let p = 0; p < PIECE * PIECE; p++) {
      const [x, y] = [p % PIECE, Math.floor(p / PIECE)];
      const color = pieces[(entry & 0x3ff) * PIECE * PIECE + (entry & 0x800 ? PIECE - 1 - y : y) * PIECE + (entry & 0x400 ? PIECE - 1 - x : x)] ?? 0;
      // El primer color de una paleta no se pinta.
      if (color === 0) continue;
      const value = palette.readUInt16LE(((entry >> 12) * COLORS + color) * 2);
      const at = (Math.floor(i / across) * PIECE + y) * width * 4 + ((i % across) * PIECE + x) * 4;
      rgba.set([0, 5, 10].map((bit) => Math.round((((value >> bit) & 31) * 255) / 31)), at);
      rgba[at + 3] = 255;
    }
  }
  return { width, height, rgba };
};

/** Corta una casilla de un lienzo corrido `shift` puntos a la derecha. `solid`: lo que falte es negro. */
const cut = (layer: ReturnType<typeof paintLayer>, column: number, row: number, shift: number, solid: boolean): Uint8Array => {
  const out = new Uint8Array(UNITS * UNITS * 4);
  for (let i = 0; i < UNITS * UNITS; i++) {
    const [x, y] = [column * UNITS + (i % UNITS) - shift, row * UNITS + Math.floor(i / UNITS)];
    if (x >= 0 && x < layer.width && y < layer.height) out.set(layer.rgba.subarray((y * layer.width + x) * 4, (y * layer.width + x + 1) * 4), i * 4);
    if (solid) out[i * 4 + 3] = 255;
  }
  return out;
};

/** La gente de un guion, cada uno una vez. */
const peopleOf = (script: RoomScript): RoomPerson[] => {
  const looks = playerLooks(script);
  const all = [...script.people.values()].flat().filter((p) => !isCamera(p) && !isPlayer(p, looks));
  return [...new Map(all.map((p) => [p.id, p])).values()].sort((a, b) => a.id - b.id);
};

/** Hacia dónde mira alguien. */
const FACING = ['up', 'down', 'left', 'right'] as const;

/** Una sala hecha mapa. */
export const extractRoom = (source: HeartGoldSource, room: Room, script: RoomScript, spriteName: (n: number) => string): ExtractedMap => {
  const files = source.narc(PICTURES).map(unpackLz);
  const back = paintLayer(files, room.back);
  const front = room.front ? paintLayer(files, room.front) : null;
  // Al correrse, asoma media casilla más por la derecha.
  const [width, height] = [Math.ceil((back.width + room.shift) / UNITS), Math.ceil(back.height / UNITS)];
  const book = new MetatileBook();
  const empty = new Uint8Array(UNITS * UNITS * 4);
  const ids = Array.from({ length: width * height }, (_, i) => {
    const [x, y] = [i % width, Math.floor(i / width)];
    return book.add(cut(back, x, y, room.shift, true), front ? cut(front, x, y, room.shift, false) : empty);
  });
  const events = peopleOf(script).map((p) => ({
    kind: 'npc', localId: personId(p.id), at: roomSpot(room, p), graphicsId: isVariable(p.sprite) ? `var_${(p.sprite & 0xf).toString(16)}` : spriteName(p.sprite),
    scriptId: null, hideFlag: personFlag(p.id), movement: 'static', facing: FACING[p.facing % FACING.length],
  }) as unknown as MapEvent);
  const id = roomMap(room.mode);
  const sheet = book.sheet();
  const data = {
    id: id as MapId, name: id, width, height, tiles: ids.map((): MapTile => ({ collision: 0, elevation: 3, behavior: 'normal' }) as MapTile),
    warps: [], connections: [], encounters: [], events, music: room.music, metatileIds: ids, border: [0, 0, 0, 0], regionName: null, showMapName: false, mapType: 'indoor',
    allowCycling: false, allowRunning: true, allowEscaping: false, weather: 'none', tiledAsset: `maps/${id}.tmj`,
  } as unknown as WorldMapData;
  return { data, machineSheets: [], tiled: tiledOf(id, { x: 0, z: 0, width, height }, ids, book, sheet), sheet, animations: [] };
};
