import type { PokemonData } from './PokemonInstance';

/** Sucesos que cambian la amistad (FRIENDSHIP_EVENT_* de pokemon.h). */
export type FriendshipEvent =
  | 'grow_level'
  | 'vitamin'
  | 'battle_item'
  | 'league_battle'
  | 'learn_tmhm'
  | 'walking'
  | 'faint_small'
  | 'faint_field_poison'
  | 'faint_large'
  | 'massage';

export const MAX_FRIENDSHIP = 255;

/** sFriendshipEventModifiers: cambio según la amistad actual (0-99, 100-199, 200+). */
const MODIFIERS: Readonly<Record<FriendshipEvent, readonly [number, number, number]>> = {
  grow_level: [5, 3, 2],
  vitamin: [5, 3, 2],
  battle_item: [1, 1, 0],
  league_battle: [3, 2, 1],
  learn_tmhm: [1, 1, 0],
  walking: [1, 1, 1],
  faint_small: [-1, -1, -1],
  faint_field_poison: [-5, -5, -10],
  faint_large: [-5, -5, -10],
  massage: [3, 3, 3],
};

export interface FriendshipContext {
  /** Zona del mapa actual: +1 si es donde se conoció (ITEM_FRIENDSHIP_MAPSEC_BONUS). */
  readonly mapSection?: string | null;
  /** Los objetos que, equipados, aumentan la amistad (HOLD_EFFECT_FRIENDSHIP_UP, el Cascabel Alivio): x1,5 en las subidas. */
  readonly soothing?: ReadonlySet<string>;
}

/** La Ball cuyos Pokémon se encariñan antes (ITEM_FRIENDSHIP_LUXURY_BONUS). */
const LUXURY_BALL = 'luxury_ball';

/** Los objetos del catálogo que, equipados, aumentan la amistad. */
export const soothingItems = (items: Iterable<{ readonly id: string; readonly holdEffect?: string }>): ReadonlySet<string> =>
  new Set([...items].filter((item) => item.holdEffect === 'friendship_up').map((item) => String(item.id)));

/** CalculateFriendshipBonuses: lo que sube o baja de verdad, con su objeto, su Ball y si está donde lo conociste. */
const withBonuses = (mon: PokemonData, change: number, ctx: FriendshipContext): number => {
  // Lo que no cambia nada tampoco recibe los añadidos.
  if (change === 0) return 0;
  // El objeto solo cuenta en las subidas; la Ball y el sitio, siempre.
  let total = change > 0 && mon.heldItemId && ctx.soothing?.has(String(mon.heldItemId)) ? Math.floor((150 * change) / 100) : change;
  if (mon.caughtBall === LUXURY_BALL) total += 1;
  if (ctx.mapSection && mon.met?.mapSection === ctx.mapSection) total += 1;
  return total;
};

/** AdjustFriendship de pokemon.c (la probabilidad del paseo la decide quien llama). */
export const adjustFriendship = (mon: PokemonData, event: FriendshipEvent, ctx: FriendshipContext = {}): PokemonData => {
  const level = mon.friendship > 199 ? 2 : mon.friendship > 99 ? 1 : 0;
  const mod = MODIFIERS[event][level];
  // Un huevo no tiene amistad: ese número son los ciclos que le faltan.
  if (mon.isEgg) return mon;
  const friendship = Math.max(0, Math.min(MAX_FRIENDSHIP, mon.friendship + withBonuses(mon, mod, ctx)));
  return friendship === mon.friendship ? mon : { ...mon, friendship };
};

/** Cambio de amistad de un objeto (hierbas y polvos medicinales: [baja, media, alta] según la amistad actual). */
export const itemFriendship = (mon: PokemonData, change: readonly [number, number, number], ctx: FriendshipContext = {}): PokemonData => {
  const level = mon.friendship > 199 ? 2 : mon.friendship > 99 ? 1 : 0;
  const friendship = Math.max(0, Math.min(MAX_FRIENDSHIP, mon.friendship + withBonuses(mon, change[level] ?? 0, ctx)));
  return friendship === mon.friendship ? mon : { ...mon, friendship };
};

/** GetMonAffectionHearts (B_AFFECTION_MECHANICS): de 0 a 5 corazones según la amistad. */
export const affectionHearts = (friendship: number): number =>
  friendship >= MAX_FRIENDSHIP ? 5 : friendship >= 220 ? 4 : friendship >= 180 ? 3 : friendship >= 130 ? 2 : friendship >= 80 ? 1 : 0;
