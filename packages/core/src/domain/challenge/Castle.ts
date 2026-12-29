import type { PokemonData } from '../pokemon/PokemonInstance';
import { NO_STATUS } from '../pokemon/StatusCondition';

/** Lo que se da al entrar en una ronda, y lo que cuesta pasar un combate sin luchar. */
export const CASTLE_START = 10;
export const CASTLE_PASS = 50;
/** Lo más que se guarda. */
const MOST = 9999;
/** Suma puntos sin pasarse. */
export const addCastlePoints = (points: number, more: number): number => Math.max(0, Math.min(MOST, points + more));

/** Los PP que le quedan a un equipo. */
export const ppLeft = (party: readonly PokemonData[]): number => party.reduce((n, mon) => n + mon.moves.reduce((m, slot) => m + slot.pp, 0), 0);

/**
 * Los puntos que deja un combate (BattleCastleData_CalcEarnedPoints): por cada uno en pie, por cómo le quedan los PS, por estar sano, por los
 * PP que se han gastado y por los rivales a los que se les subió el nivel.
 */
export const castleEarned = (party: readonly PokemonData[], startPp: number, raised: number): number => {
  const standing = party.filter((mon) => mon.currentHp > 0);
  const health = (mon: PokemonData): number => (mon.currentHp === mon.stats.hp ? 3 : mon.currentHp >= Math.floor(mon.stats.hp / 2) ? 2 : 1);
  const spent = startPp - ppLeft(party);
  const thrifty = spent <= 5 ? 8 : spent <= 10 ? 6 : spent <= 15 ? 4 : 0;
  const points = standing.reduce((n, mon) => n + 3 + health(mon) + (mon.status.kind === 'none' ? 1 : 0), 0) + thrifty + raised * 7;
  return Math.max(1, points);
};

/** Los que han caído vuelven con un PS, y todos sin problemas de estado (BattleCastle_ReviveParty). */
export const castleRevive = (party: readonly PokemonData[]): PokemonData[] => party.map((mon) => ({ ...mon, currentHp: Math.max(1, mon.currentHp), status: NO_STATUS }));

/** Los tres mostradores: curar, alquilar y averiguar. Lo que cuesta subir cada uno al rango 2 y al 3. */
export const CASTLE_COUNTERS = { heal: 0, rent: 1, scout: 2 } as const;
const RANK_PRICES: readonly (readonly number[])[] = [[100, 100], [100, 150], [50, 50]];
/** Lo que cuesta subir ese mostrador, o `null` si ya no sube más. */
export const rankPrice = (counter: number, rank: number): number | null => RANK_PRICES[counter]?.[rank - 1] ?? null;

/** Lo que cuesta curar, por lo que se cura y el rango que pide. */
export const HEAL_PRICES = { hp: { rank: 1, price: 10 }, pp: { rank: 2, price: 8 }, all: { rank: 3, price: 12 } } as const;
/** Lo que cuesta saber del rival y cambiarle el nivel, con el rango que pide. */
export const SCOUT_PRICES = { identity: { rank: 1, price: 1 }, summary: { rank: 1, price: 2 }, moves: { rank: 3, price: 5 }, level: { rank: 2, price: 1 } } as const;
/** Lo que se le sube o se le baja el nivel. */
export const LEVEL_STEP = 5;

/** Lo que se alquila: qué es, a cuánto y desde qué rango. */
export interface CastleItem { readonly item: string; readonly price: number; readonly rank: number }
