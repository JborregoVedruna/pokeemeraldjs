import type { PokemonData } from '../pokemon/PokemonInstance';
import type { MovementStep } from '../scripting/Movement';
import type { Direction } from './Direction';
import type { TilePositionData } from './TilePosition';
import { LEDGE_DIRECTIONS, type TileBehavior } from './TileBehavior';
import type { TimeOfDay } from './TimeOfDay';

/** Los once ánimos con los que contesta el Pokémon que sigue al jugador (FOLLOWER_EMOTION_*). */
export const FOLLOWER_EMOTIONS = ['happy', 'neutral', 'sad', 'upset', 'angry', 'pensive', 'love', 'surprise', 'curious', 'music', 'poisoned'] as const;
export type FollowerEmotion = (typeof FOLLOWER_EMOTIONS)[number];

/** Una condición de un mensaje (MATCH_*): `not` la invierte (MATCH_NOT_*). */
export type FollowerCondition =
  | { readonly kind: 'species'; readonly species: string; readonly not?: true }
  | { readonly kind: 'types'; readonly types: readonly string[]; readonly not?: true }
  | { readonly kind: 'status'; readonly status: string }
  | { readonly kind: 'map_section'; readonly section: string }
  | { readonly kind: 'map'; readonly map: string }
  /** El Pokémon está encima de una de estas casillas. */
  | { readonly kind: 'on_tile'; readonly behaviors: readonly string[] }
  | { readonly kind: 'weather'; readonly weathers: readonly string[] }
  | { readonly kind: 'music'; readonly music: string }
  | { readonly kind: 'time'; readonly time: TimeOfDay }
  /** Hay una casilla así en cruz, a `distance` o menos: hacia allí mira. */
  | { readonly kind: 'near_tile'; readonly behavior: string; readonly distance: number };

/** Un mensaje: la clave de su texto (strings-en.json) y el script que lo enseña (sin él, el de su ánimo). */
export interface FollowerMessage {
  readonly text: string;
  readonly script?: string;
}
export interface FollowerConditionalMessage {
  readonly texts: readonly string[];
  readonly script?: string;
  readonly emotion: FollowerEmotion;
  readonly weight: number;
  /** Basta con que se cumpla una condición (si no, todas). */
  readonly any?: true;
  readonly conditions: readonly FollowerCondition[];
}

/** Lo que el juego dice de quien sigue al jugador. */
export interface FollowersConfig {
  /** Con qué número de objeto lo citan los scripts: el Pokémon y el personaje. */
  readonly localId: number;
  readonly npcLocalId: number;
  /** Trae sus propias escenas al hablarle (FollowerTalkData), en vez de los mensajes de aquí. */
  readonly scenes?: true;
  /** El script al hablarle. */
  readonly script: string;
  /** Flag que lo esconde mientras se está en un mapa (los gimnasios con piezas que giran). */
  readonly hideFlag: string;
  /** En interiores solo salen los que caben en un sprite de este tamaño. */
  readonly indoorMaxSize: number;
  /** Los mensajes de siempre por ánimo: cuántos entran al azar (los demás los elige una condición de `special`). */
  readonly messages: Readonly<Record<FollowerEmotion, { readonly script: string; readonly random: number; readonly list: readonly FollowerMessage[] }>>;
  readonly conditional: readonly FollowerConditionalMessage[];
  /** Los que elige el código: su ánimo y su lugar en `messages`. */
  readonly special: Readonly<Record<'goodWeather' | 'veryLowHp' | 'veryLowHp2' | 'lowHp' | 'gymAdvantage' | 'gymDisadvantage', { readonly emotion: FollowerEmotion; readonly index: number }>>;
  readonly goodWeather: string;
  /** Las canciones de los gimnasios y el tipo de cada uno por su zona. */
  readonly gymMusic: readonly string[];
  readonly gymTypes: Readonly<Record<string, string>>;
  /** Las zonas (MAPSEC_*) en su orden: su número es el lugar que ocupan. */
  readonly mapSections: readonly string[];
  /** La forma de cada especie con cada clima ('none': con los demás). */
  readonly weatherForms: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** Con uno de estos movimientos o habilidades, de vez en cuando toma el aspecto de un salvaje de la zona. */
  readonly copycats: { readonly moves: readonly string[]; readonly abilities: readonly string[]; readonly odds: number };
  readonly transformSound: string;
  /** El gráfico de un personaje según cómo va el jugador (gFollowerNPCAlternateSprites). */
  readonly npcSprites: Readonly<Record<string, Readonly<Partial<Record<'mach_bike' | 'acro_bike' | 'surf' | 'underwater', string>>>>>;
}

/** El personaje que acompaña al jugador (se guarda en la partida). */
export interface NpcFollowerData {
  readonly graphicsId: string;
  readonly script: string | null;
  readonly can: Readonly<Record<NpcFollowerAbility, boolean>>;
  /** Se va si el jugador cae derrotado. */
  readonly leavesOnWhiteOut: boolean;
  /** Lucha al lado del jugador (PARTNER_*), o null. */
  readonly partner: string | null;
}
/** Lo que deja hacer mientras va con el jugador. */
export type NpcFollowerAbility = 'bike' | 'leaveRoute' | 'surf' | 'waterfall' | 'dive';

/** FNPC_*: los bits con los que un script dice lo que deja hacer. */
export const npcFollowerAbilities = (flags: number): Pick<NpcFollowerData, 'can' | 'leavesOnWhiteOut'> => ({
  can: { bike: !!(flags & 0x2), leaveRoute: !!(flags & 0x4), surf: !!(flags & 0x8), waterfall: !!(flags & 0x10), dive: !!(flags & 0x20) },
  leavesOnWhiteOut: !!(flags & 0x80),
});

/** GetFirstLiveMon: el primero del equipo que puede luchar y cumple lo que pide el juego. */
export const firstLiveMon = (party: readonly PokemonData[], allowed: (mon: PokemonData) => boolean = () => true): number =>
  party.findIndex((m) => !m.isEgg && m.currentHp > 0 && allowed(m));

/** Hacia dónde queda una casilla desde otra (null si es la misma). */
export const directionTo = (from: TilePositionData, to: TilePositionData): Direction | null => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return null;
  // GetDirectionToFace: primero el eje horizontal si es el único; si no, el vertical.
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
};

const DELTA: Readonly<Record<Direction, readonly [number, number]>> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export interface FollowStep {
  readonly step: MovementStep;
  readonly to: TilePositionData;
  readonly facing: Direction;
}

/**
 * El paso de quien sigue al jugador hacia la casilla que este acaba de dejar (FollowablePlayerMovement_Step): una casilla,
 * o un salto si hay un bordillo en medio. `facing`, si el jugador anda sin girarse (en una escena), hacia dónde mira.
 */
export const followStep = (
  from: TilePositionData, target: TilePositionData, behaviorAt: (x: number, y: number) => TileBehavior | null,
  speed: Extract<MovementStep, { kind: 'walk' }>['speed'],
): FollowStep | null => {
  const direction = directionTo(from, target);
  if (!direction) return null;
  const [dx, dy] = DELTA[direction];
  const next = { x: from.x + dx, y: from.y + dy };
  const behavior = behaviorAt(next.x, next.y);
  if (behavior && LEDGE_DIRECTIONS[behavior] === direction) return { step: { kind: 'jump', direction, distance: 2 }, to: { x: next.x + dx, y: next.y + dy }, facing: direction };
  return { step: { kind: 'walk', direction, speed }, to: next, facing: direction };
};

/** Lo que miran los mensajes del Pokémon que sigue al jugador. */
export interface FollowerSituation {
  readonly mon: PokemonData;
  readonly species: string;
  readonly types: readonly string[];
  readonly at: TilePositionData;
  readonly map: string;
  readonly mapSection: string | null;
  readonly weather: string;
  readonly music: string | null;
  readonly time: TimeOfDay;
  readonly naturalLight: boolean;
  readonly behaviorAt: (x: number, y: number) => string | null;
  /** Lo que le hace un ataque de ese tipo. */
  readonly effectiveness: (type: string) => number;
  readonly poisonHeals: boolean;
}

/** FindMetatileBehaviorWithinRange: en cruz, primero abajo, luego arriba, derecha e izquierda. */
const lookFor = (s: FollowerSituation, behavior: string, distance: number): Direction | null => {
  for (const d of ['down', 'up', 'right', 'left'] as const) {
    for (let i = 1; i <= distance; i++) if (s.behaviorAt(s.at.x + DELTA[d][0] * i, s.at.y + DELTA[d][1] * i) === behavior) return d;
  }
  return null;
};

/** CheckMsgCondition: true o false, o hacia dónde queda la casilla que buscaba. */
const matches = (c: FollowerCondition, s: FollowerSituation): boolean | Direction => {
  switch (c.kind) {
    case 'species': return (c.species === s.species) !== !!c.not;
    case 'types': return c.types.some((t) => s.types.includes(t)) !== !!c.not;
    case 'status': return s.mon.status.kind === c.status;
    case 'map_section': return s.mapSection === c.section;
    case 'map': return s.map === c.map;
    case 'on_tile': return c.behaviors.includes(s.behaviorAt(s.at.x, s.at.y) ?? '');
    case 'weather': return c.weathers.includes(s.weather);
    case 'music': return s.music === c.music;
    case 'time': return s.time === c.time && s.naturalLight && ['none', 'sunny_clouds', 'sunny'].includes(s.weather);
    case 'near_tile': return lookFor(s, c.behavior, c.distance) ?? false;
  }
};

export interface FollowerReply {
  readonly emotion: FollowerEmotion;
  readonly text: string;
  readonly script: string;
  /** Hacia dónde está lo que mira (VAR_RESULT, para el script que lo gira). */
  readonly looksAt: Direction | null;
}

/** GetFollowerAction: qué contesta el Pokémon que sigue al jugador. `random(n)`: de 0 a n - 1. */
export const followerReply = (config: FollowersConfig, s: FollowerSituation, random: (n: number) => number): FollowerReply => {
  const weights: Record<FollowerEmotion, number> = { happy: 10, neutral: 15, sad: 5, upset: 15, angry: 15, pensive: 15, love: 0, surprise: 10, curious: 10, music: 15, poisoned: 0 };
  if (s.mon.friendship > 80) Object.assign(weights, { happy: 20, upset: 5, angry: 5, love: 20, music: 20 });
  if (s.mon.friendship > 170) Object.assign(weights, { happy: 30, love: 30 });
  const special: { emotion: FollowerEmotion; index: number }[] = [];
  if (s.weather === config.goodWeather) special.push(config.special.goodWeather);
  const hp = Math.floor((s.mon.currentHp * 100) / Math.max(1, s.mon.stats.hp));
  if (hp < 20) {
    weights.sad = 30;
    special.push(config.special.veryLowHp, config.special.veryLowHp2);
  }
  if (hp < 50 || s.mon.status.kind === 'paralysis') {
    weights.sad = 30;
    special.push(config.special.lowHp);
  }
  const gym = s.music && config.gymMusic.includes(s.music) && s.mapSection ? config.gymTypes[s.mapSection] : undefined;
  if (gym) {
    const effect = s.effectiveness(gym);
    if (effect <= 0.5) special.push(config.special.gymAdvantage);
    else if (effect >= 2) special.push(config.special.gymDisadvantage);
  }
  // RandomWeightedIndex.
  let roll = random(Object.values(weights).reduce((a, b) => a + b, 0));
  let emotion = FOLLOWER_EMOTIONS.find((e) => (roll -= weights[e]) < 0) ?? 'neutral';
  if ((s.mon.status.kind === 'poison' || s.mon.status.kind === 'toxic') && !s.poisonHeals) emotion = 'poisoned';

  let index = random(config.messages[emotion].random);
  // Uno de los especiales de ese ánimo (la mitad de las veces), todos con la misma probabilidad.
  if (random(2) === 1) {
    let seen = 1;
    for (const e of special) if (e.emotion === emotion && random(seen++) === 0) index = e.index;
  }
  // La otra mitad de las veces, uno de los que piden una condición.
  let picked: FollowerConditionalMessage | null = null;
  let looksAt: Direction | null = null;
  if (random(2) === 1) {
    let seen = 1;
    for (const m of config.conditional) {
      let here: Direction | null = null;
      const check = (c: FollowerCondition): boolean => {
        const result = matches(c, s);
        if (typeof result === 'string') here = result;
        return result !== false;
      };
      if (!(m.any ? m.conditions.some(check) : m.conditions.every(check))) continue;
      if (here) looksAt = here;
      if (random(0x10000) < Math.floor(0x10000 / seen++) * m.weight) picked = m;
    }
  }
  if (picked) {
    return { emotion: picked.emotion, text: picked.texts[random(picked.texts.length)] ?? '', script: picked.script ?? config.messages[picked.emotion].script, looksAt };
  }
  const pool = config.messages[emotion];
  const message = pool.list[index] ?? pool.list[0]!;
  return { emotion, text: message.text, script: message.script ?? pool.script, looksAt };
};
