import type { RandomSource } from '../services/RandomSource';
import { oppositeDirection, type Direction } from './Direction';
import type { MovementSpeed, MovementStep } from '../scripting/Movement';
import type { TilePositionData } from './TilePosition';
import type { TileBehavior } from './TileBehavior';

/** Qué hace un salvaje que se ve en el mapa cuando ve al jugador (MOVEMENT_TYPE_*_OWE). */
export type WildReaction = 'wander' | 'chase' | 'flee' | 'watch' | 'approach' | 'despawn';

/** Un comportamiento (gOWESpeciesBehavior): cómo mira y cómo de deprisa va. */
export interface WildBehavior {
  readonly reaction: WildReaction;
  /** Hasta dónde ve de frente y a lo ancho, y a qué distancia deja de hacerle caso. */
  readonly viewDistance: number;
  readonly viewWidth: number;
  readonly activeDistance: number;
  readonly idleSpeed: MovementSpeed;
  readonly activeSpeed: MovementSpeed;
  /** Cuándo vuelve a lo suyo. */
  readonly calms: 'never' | 'far' | 'unseen';
}

/** Lo que el juego dice de los salvajes que se ven en el mapa (wild_encounter_ow.c). */
export interface VisibleWildConfig {
  /** Los números de objeto que usan (el primero en ocuparse, el último de la lista). */
  readonly localIds: readonly number[];
  /** El script al chocar con uno o hablarle. */
  readonly script: string;
  readonly behaviors: Readonly<Record<string, WildBehavior>>;
  /** El de las especies que no tienen uno propio, y las que sí. */
  readonly defaultBehavior: string;
  readonly species: Readonly<Record<string, string>>;
  /** Esperas entre paso y paso (fotogramas). */
  readonly delays: readonly number[];
  /** Fotogramas hasta el siguiente: como poco, y lo que suma cada uno que ya hay; y para cambiar al más viejo. */
  readonly spawn: { readonly minimum: number; readonly perActive: number; readonly replacement: number; readonly nearLand: number; readonly nearWater: number; readonly width: number; readonly height: number };
  readonly fleeTries: number;
  readonly despawnFrames: number;
  readonly sounds: { readonly notice: string; readonly jump: string; readonly shiny: string; readonly flee: string };
}

/** De dónde ha salido (enum CategoryOWE): de la tabla, del brote, de un sitio de pesca raro o un errante. */
export type WildCategory = 'wild' | 'outbreak' | 'rare_fishing' | { readonly roamer: number };

/** Un salvaje a la vista. */
export interface VisibleWild {
  readonly species: string;
  readonly level: number;
  readonly shiny: boolean;
  readonly female: boolean;
  readonly category: WildCategory;
  /** No se va aunque salga de la pantalla (los variocolor o los raros, si el juego quiere). */
  readonly keeps: boolean;
}

const DELTA: Readonly<Record<Direction, readonly [number, number]>> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** Clase de casilla para no salir de ella: tierra con encuentros, agua con encuentros o ninguna. */
export const encounterZone = (behavior: TileBehavior | null, methodOf: (b: TileBehavior) => 'land' | 'water' | null): 'land' | 'water' | null => (behavior ? methodOf(behavior) : null);

/** Lo que necesita saber para moverse. `free`: sin choques, y sin salirse de donde puede estar. */
export interface WildSurroundings {
  readonly player: TilePositionData;
  /** El jugador corre o va en bici: se le oye aunque no se le vea. */
  readonly playerRushes: boolean;
  readonly sameElevation: boolean;
  readonly free: (direction: Direction) => boolean;
  /** Lo que tiene justo delante en esa dirección es el jugador. */
  readonly facesPlayer: (direction: Direction) => boolean;
}

/** Cómo va: si ha visto al jugador, los intentos fallidos de huir y lo que falta para que salte. */
export interface WildMood {
  aware: boolean;
  stuck: number;
  jumpIn: number;
  noticedFor: number;
}
/** El ánimo de un salvaje que aún no ha visto al jugador. */
export const calmMood = (): WildMood => ({ aware: false, stuck: 0, jumpIn: 0, noticedFor: 0 });

/** IsPlayerInsideOWEActiveDistance. */
const near = (at: TilePositionData, player: TilePositionData, distance: number): boolean => {
  const dx = Math.abs(player.x - at.x);
  const dy = Math.abs(player.y - at.y);
  return dx <= distance && dy <= distance && dx + dy <= (distance * 362) >> 8;
};

/** CanAwareOWESeePlayer: en su campo de visión o, si el jugador corre, a la distancia a la que lo oye. */
export const seesPlayer = (at: TilePositionData, facing: Direction, behavior: WildBehavior, around: WildSurroundings): boolean => {
  if (behavior.reaction === 'wander') return false;
  if (around.playerRushes && near(at, around.player, behavior.activeDistance)) return true;
  const [fx, fy] = DELTA[facing];
  const dx = around.player.x - at.x;
  const dy = around.player.y - at.y;
  const ahead = dx * fx + dy * fy;
  const aside = Math.abs(dx * fy) + Math.abs(dy * fx);
  return ahead >= 0 && ahead <= behavior.viewDistance && aside <= (behavior.viewWidth - 1) / 2 && around.sameElevation;
};

/** DetermineObjectEventDirectionFromObject: hacia dónde queda el jugador (el eje más largo; igualados, el vertical). */
const towards = (from: TilePositionData, to: TilePositionData): Direction => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
};

/** DirectionOfOWEToPlayerFromCollision: bloqueado, tira por el otro eje. */
const around = (at: TilePositionData, facing: Direction, s: WildSurroundings, random: RandomSource): Direction => {
  const sides: readonly [Direction, Direction] = facing === 'up' || facing === 'down' ? ['left', 'right'] : ['up', 'down'];
  const d = facing === 'up' || facing === 'down' ? s.player.x - at.x : s.player.y - at.y;
  if (d !== 0) return d < 0 ? sides[0] : sides[1];
  const first = sides[random.nextInt(2)]!;
  return s.free(first) ? first : s.free(oppositeDirection(first)) ? oppositeDirection(first) : facing;
};

/** Lo que hace un salvaje a la vista en su turno. `wait`: fotogramas hasta el siguiente (sin él, al acabar los pasos). */
export type WildTurn =
  | { readonly kind: 'steps'; readonly steps: readonly MovementStep[]; readonly wait?: number; readonly sound?: 'notice' | 'jump' }
  | { readonly kind: 'despawn' };

/** Un turno de un salvaje a la vista (MovementType_OverworldWildEncounter_*). Cambia `mood`. */
export const visibleWildTurn = (
  at: TilePositionData, facing: Direction, behavior: WildBehavior, mood: WildMood, s: WildSurroundings, config: Pick<VisibleWildConfig, 'delays' | 'fleeTries' | 'despawnFrames'>,
  options: { readonly fleeDespawn: boolean; readonly stays: boolean }, random: RandomSource,
): WildTurn => {
  const walk = (direction: Direction, speed: MovementSpeed): MovementStep => ({ kind: 'walk', direction, speed });
  const mark = (direction: Direction): MovementStep => ({ kind: 'walk_in_place', direction, speed: 'normal' });
  const distance = Math.max(Math.abs(s.player.x - at.x), Math.abs(s.player.y - at.y));
  const nextTo = distance <= 1 && (s.player.x === at.x || s.player.y === at.y);
  const toPlayer = towards(at, s.player);

  // Ha dejado de hacerle caso.
  if (mood.aware && behavior.calms !== 'never' && !(behavior.calms === 'unseen' ? seesPlayer(at, facing, behavior, s) : near(at, s.player, behavior.activeDistance))) Object.assign(mood, calmMood());
  if (!mood.aware) {
    if (seesPlayer(at, facing, behavior, s)) {
      Object.assign(mood, { aware: true, stuck: 0, noticedFor: 0, jumpIn: 16 + random.nextInt(49) });
      const curious = behavior.reaction === 'watch' || behavior.reaction === 'approach';
      const face: MovementStep = { kind: 'face', direction: behavior.reaction === 'flee' ? oppositeDirection(toPlayer) : toPlayer };
      if (nextTo && behavior.reaction !== 'flee' && behavior.reaction !== 'despawn') return { kind: 'steps', steps: [face] };
      return { kind: 'steps', steps: [face, { kind: 'emote', emote: curious ? 'question' : 'exclamation' }], ...(curious ? {} : { sound: 'notice' as const }) };
    }
    // WanderAround: tres de cada cuatro veces gira a un lado; si no puede andar, solo mira.
    const wait = config.delays[random.nextInt(config.delays.length)] ?? 64;
    const sideways: readonly Direction[] = facing === 'up' || facing === 'down' ? ['left', 'right'] : ['up', 'down'];
    const direction = random.nextInt(4) !== 0 ? sideways[random.nextInt(2)]! : facing;
    return { kind: 'steps', steps: [s.free(direction) ? walk(direction, behavior.idleSpeed) : { kind: 'face', direction }], wait };
  }

  switch (behavior.reaction) {
    case 'watch':
      return { kind: 'steps', steps: [mark(toPlayer)] };
    case 'despawn': {
      // Se queda mirándolo un momento y se va.
      if (mood.noticedFor >= config.despawnFrames && !options.stays) return { kind: 'despawn' };
      const frames = 15;
      mood.noticedFor += frames;
      return { kind: 'steps', steps: [{ kind: 'face', direction: toPlayer }], wait: frames };
    }
    case 'flee': {
      if (options.fleeDespawn && mood.stuck >= config.fleeTries && !options.stays) return { kind: 'despawn' };
      const away = oppositeDirection(toPlayer);
      if (s.free(away)) {
        mood.stuck = 0;
        return { kind: 'steps', steps: [walk(away, behavior.activeSpeed)] };
      }
      const turn = around(at, away, s, random);
      const other = turn === away ? turn : oppositeDirection(turn);
      if (s.free(other)) {
        mood.stuck = 0;
        return { kind: 'steps', steps: [walk(other, behavior.activeSpeed)] };
      }
      mood.stuck += 1;
      return { kind: 'steps', steps: [mark(away)] };
    }
    case 'approach': {
      const even = Math.abs(s.player.x - at.x) === Math.abs(s.player.y - at.y);
      if (distance <= 1) {
        // Demasiado cerca: retrocede.
        const away = oppositeDirection(toPlayer);
        if (s.free(away)) return { kind: 'steps', steps: [walk(away, behavior.activeSpeed)] };
        const turn = around(at, away, s, random);
        const other = s.player.x !== at.x && s.player.y !== at.y ? oppositeDirection(turn) : turn;
        return { kind: 'steps', steps: [s.free(other) ? walk(other, behavior.activeSpeed) : mark(away)] };
      }
      if (distance === 2 && !even) {
        // A dos casillas se queda, y de vez en cuando salta.
        if (mood.jumpIn-- > 0) return { kind: 'steps', steps: [mark(toPlayer)] };
        mood.jumpIn = 16 + random.nextInt(49);
        return { kind: 'steps', steps: [{ kind: 'face', direction: toPlayer }, { kind: 'jump', direction: toPlayer, distance: 0 }], sound: 'jump' };
      }
      mood.jumpIn = 16 + random.nextInt(49);
      break;
    }
    default:
      break;
  }
  // A por el jugador: si lo tiene delante, choca con él (y empieza el combate).
  if (s.free(toPlayer) || s.facesPlayer(toPlayer)) return { kind: 'steps', steps: [walk(toPlayer, behavior.activeSpeed)] };
  const turn = around(at, toPlayer, s, random);
  return { kind: 'steps', steps: [s.free(turn) ? walk(turn, behavior.activeSpeed) : mark(toPlayer)] };
};

/** TrySelectTileForOWE: una casilla al azar de la pantalla que no esté pegada al jugador, relativa a él. */
export const spawnOffset = (spawn: VisibleWildConfig['spawn'], water: boolean, random: RandomSource): { readonly dx: number; readonly dy: number } => {
  const close = water ? spawn.nearWater : spawn.nearLand;
  const axis = (total: number): number => {
    const n = random.nextInt(total - 2 * close) - ((total - 1) / 2 - close);
    return n < 0 ? n - close : n + close;
  };
  return { dx: axis(spawn.width), dy: axis(spawn.height) };
};
