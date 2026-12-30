import type { BattleStat } from '../pokemon/Stats';
import type { BattlerRef } from './BattleTypes';

/** Lo que un combate ya trae puesto al empezar: lo pide un guion (`setstartingstatus`, `settotemboost`) o el propio entrenador («Starting Status»). */
export interface BattleOpening {
  /** Los estados del campo, por el nombre de su constante sin `STARTING_STATUS_` y en minúsculas (`trick_room`, `spikes_player_l2`, `weather_rain_temporary`). */
  readonly statuses?: readonly string[];
  /** Los niveles con los que empieza cada uno (los Pokémon dominantes). */
  readonly boosts?: readonly { readonly at: BattlerRef; readonly stats: Partial<Readonly<Record<BattleStat, number>>> }[];
}

/** El nombre de un estado inicial, por su constante. */
export const openingStatus = (constant: string): string => constant.replace(/^STARTING_STATUS_/, '').toLowerCase();

/** El mismo, como se escribe en la ficha de un entrenador («Electric Terrain Temporary», «Spikes Player L2»). */
export const openingStatusOf = (words: string): string => words.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');

/** Las posiciones del original por su nombre. */
const POSITIONS: Readonly<Record<string, number>> = {
  B_POSITION_PLAYER_LEFT: 0, B_POSITION_OPPONENT_LEFT: 1, B_POSITION_PLAYER_RIGHT: 2, B_POSITION_OPPONENT_RIGHT: 3, B_BATTLER_0: 0, B_BATTLER_1: 1, B_BATTLER_2: 2, B_BATTLER_3: 3,
};
/** El número de una posición, venga por su nombre o ya como número. */
export const positionNumber = (arg: string | number | undefined): number => (typeof arg === 'string' ? POSITIONS[arg] ?? 0 : arg ?? 0);

/** Los turnos de lo que no se acaba: el fin del turno no lo descuenta o no llega a gastarlo. */
export const PERMANENT = 9999;

/** El combatiente de una posición del original (B_POSITION_*): las pares son del jugador y las dos últimas, el segundo de cada lado. */
export const battlerAtPosition = (position: number): BattlerRef => ({ side: position % 2 === 0 ? 'player' : 'opponent', slot: position >> 1 });

/** Junta lo que piden varios (el guion y cada entrenador) en uno solo; sin nada, `undefined`. */
export const joinOpenings = (...all: readonly (BattleOpening | null | undefined)[]): BattleOpening | undefined => {
  const statuses = [...new Set(all.flatMap((one) => one?.statuses ?? []))];
  const boosts = all.flatMap((one) => one?.boosts ?? []);
  return statuses.length + boosts.length > 0 ? { ...(statuses.length > 0 ? { statuses } : {}), ...(boosts.length > 0 ? { boosts } : {}) } : undefined;
};
