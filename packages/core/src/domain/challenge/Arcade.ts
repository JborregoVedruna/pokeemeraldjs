import type { PokemonData } from '../pokemon/PokemonInstance';
import type { MajorStatus } from '../pokemon/StatusCondition';
import type { ChallengeData, ChallengeRival, Dice } from './Challenge';

/** Las casillas del tablero. */
export const ARCADE_PANELS = 16;
/** Los efectos, por su número: del 0 al 8 caen sobre el rival y del 9 al 17 sobre el jugador, en el mismo orden. */
export const ARCADE_EVENT = { hp: 0, poison: 1, paralysis: 2, burn: 3, sleep: 4, freeze: 5, berry: 6, item: 7, level: 8, sun: 18, rain: 19, sand: 20, hail: 21, fog: 22, trickRoom: 23, faster: 24, slower: 25, random: 26, swap: 27, points: 28, skip: 29, nothing: 30, morePoints: 31 } as const;
/** Cuántos efectos hay, y cuántos caen sobre cada equipo. */
const EVENTS = 32;
const PER_SIDE = 9;

/** De quién es cada efecto: 0 del rival, 1 del jugador, 2 de los dos y 3 especial (BattleArcade_GetEventColor). */
export const eventColor = (event: number): number => (event < PER_SIDE ? 0 : event < PER_SIDE * 2 ? 1 : event < 27 ? 2 : 3);

/** Cómo quedó el equipo en el último combate (BattleArcade_GetWonBattlePoints): caídos, con mal estado, y la ronda. */
export const conditionPoints = (party: readonly PokemonData[], round: number): number => {
  const fallen = party.filter((mon) => mon.currentHp === 0).length;
  const sick = party.filter((mon) => mon.status.kind !== 'none').length;
  const rounds = [[3, 10], [5, 6], [7, 4], [9, 2]] as const;
  return ([6, 4, 2, 0][fallen] ?? 0) + ([8, 6, 4, 0][sick] ?? 0) + (rounds.find(([top]) => round < top)?.[1] ?? 0);
};

/** Qué efectos pueden salir en esa ronda y ese combate de la ronda. */
const pool = (data: ChallengeData, round: number, battle: number): number[] => {
  const bit = 1 << Math.min(round, 6);
  // Los especiales, además, solo en algunos combates de la ronda.
  const special: readonly number[] = [27, 24, 25, 26, 28, 29, 31];
  return Array.from({ length: EVENTS }, (_, event) => event).filter((event) => {
    if (!((data.arcade.rounds[event] ?? 0) & bit)) return false;
    const row = special.indexOf(event);
    return row < 0 || !!((data.arcade.streaks[row] ?? 0) & (1 << battle % 7));
  });
};

/** Las dieciséis casillas de un tablero: primero de quién es y luego cuál (BattleArcadeGameBoard_FillPanels). */
export const arcadeBoard = (data: ChallengeData, round: number, battle: number, points: number, dice: Dice): number[] => {
  const events = pool(data, round, battle);
  const row = data.arcade.thresholds.findIndex((least) => points >= least);
  const odds = data.arcade.odds[row < 0 ? data.arcade.thresholds.length : row] ?? [];
  return Array.from({ length: ARCADE_PANELS }, () => {
    let roll = dice(100);
    let color = odds.findIndex((chance) => (roll -= chance) < 0);
    // Si de ese color no puede salir ninguno, se pasa al siguiente.
    for (let tries = 0; tries < 4; tries++, color = (color + 1) % 4) {
      const own = events.filter((event) => eventColor(event) === color);
      if (own.length > 0) return own[dice(own.length)] as number;
    }
    return ARCADE_EVENT.nothing;
  });
};

/** Lo que deja un efecto. */
export interface ArcadeOutcome {
  readonly party: readonly PokemonData[];
  readonly rivals: readonly ChallengeRival[];
  readonly weather?: string;
  /** No le ha hecho nada a nadie. */
  readonly missed?: boolean;
  /** Lo que se ha repartido. */
  readonly gift?: string;
}

/** Los estados que pone, con a quién no le hacen nada. */
const STATUSES: Readonly<Record<number, { readonly status: 'poison' | 'paralysis' | 'burn' | 'sleep' | 'freeze'; readonly types: readonly string[]; readonly abilities: readonly string[]; readonly one?: boolean }>> = {
  [ARCADE_EVENT.poison]: { status: 'poison', types: ['poison', 'steel'], abilities: ['immunity'] },
  [ARCADE_EVENT.paralysis]: { status: 'paralysis', types: ['ground'], abilities: ['limber'] },
  [ARCADE_EVENT.burn]: { status: 'burn', types: ['fire'], abilities: ['water_veil'] },
  [ARCADE_EVENT.sleep]: { status: 'sleep', types: [], abilities: ['insomnia', 'vital_spirit'], one: true },
  [ARCADE_EVENT.freeze]: { status: 'freeze', types: ['ice'], abilities: ['magma_armor'], one: true },
};
/** El tiempo que pone cada efecto. */
const WEATHERS: Readonly<Record<number, string>> = { [ARCADE_EVENT.sun]: 'sun', [ARCADE_EVENT.rain]: 'rain', [ARCADE_EVENT.sand]: 'sandstorm', [ARCADE_EVENT.hail]: 'hail', [ARCADE_EVENT.fog]: 'fog', [ARCADE_EVENT.trickRoom]: 'trick_room' };
/** Los niveles que sube. */
const LEVELS = 3;

/** Lo que hay que saber de cada uno para ver si le afecta: sus tipos y su habilidad. */
export interface ArcadeBody { readonly types: readonly string[]; readonly ability: string }

/** Ese estado, puesto a un Pokémon: dormido, de dos a cinco turnos. */
export const majorStatus = (kind: string, dice: Dice): MajorStatus => (kind === 'sleep' ? { kind, turnsLeft: 2 + dice(4) } : { kind } as MajorStatus);

/** Aplica un efecto. `bodies`: los del lado al que le cae; `raise` sube de nivel a uno del jugador. */
export const applyEvent = (
  data: ChallengeData, event: number, round: number, party: readonly PokemonData[], rivals: readonly ChallengeRival[], bodies: readonly ArcadeBody[],
  raise: (mon: PokemonData, levels: number) => PokemonData, dice: Dice,
): ArcadeOutcome => {
  const mine = event >= PER_SIDE && event < PER_SIDE * 2;
  const kind = mine ? event - PER_SIDE : event;
  const weather = WEATHERS[event];
  if (weather) return { party, rivals, weather };
  if (event >= PER_SIDE * 2) return { party, rivals };

  const status = STATUSES[kind];
  if (status) {
    const safe = (body: ArcadeBody): boolean => body.types.some((t) => status.types.includes(t)) || status.abilities.includes(body.ability);
    // Dormir y congelar es a uno solo: el primero al que se le pueda, empezando por uno al azar.
    const start = dice(bodies.length);
    const order = bodies.map((_, i) => (start + i) % bodies.length).filter((i) => !safe(bodies[i] as ArcadeBody));
    const hit = new Set(status.one ? order.slice(0, 1) : order);
    return {
      party: mine ? party.map((mon, i) => (hit.has(i) ? { ...mon, status: majorStatus(status.status, dice) } : mon)) : party,
      rivals: mine ? rivals : rivals.map((r, i) => (hit.has(i) ? { ...r, status: status.status } : r)),
      ...(hit.size === 0 ? { missed: true } : {}),
    };
  }
  if (kind === ARCADE_EVENT.berry || kind === ARCADE_EVENT.item) {
    const lists = kind === ARCADE_EVENT.berry ? data.arcade.berries : data.arcade.items;
    const list = lists[round < 3 ? 0 : round < 6 ? 1 : 2] ?? [];
    const gift = list[dice(list.length)] ?? '';
    return mine ? { party: party.map((mon) => ({ ...mon, heldItemId: gift as PokemonData['heldItemId'] })), rivals, gift } : { party, rivals: rivals.map((r) => ({ ...r, item: gift })), gift };
  }
  if (kind === ARCADE_EVENT.level) return mine ? { party: party.map((mon) => raise(mon, LEVELS)), rivals } : { party, rivals: rivals.map((r) => ({ ...r, level: r.level + LEVELS })) };
  // Un quinto de los PS menos.
  return mine ? { party: party.map((mon) => ({ ...mon, currentHp: mon.stats.hp - Math.floor(mon.stats.hp * 0.2) })), rivals } : { party, rivals: rivals.map((r) => ({ ...r, hp: 80 })) };
};
