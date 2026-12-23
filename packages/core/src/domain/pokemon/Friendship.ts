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
  /** Objeto equipado que aumenta la amistad (Cascabel Alivio): x1,5 en las subidas. */
  readonly friendshipBoost?: boolean;
  /** Ball de lujo (ITEM_FRIENDSHIP_LUXURY_BONUS). */
  readonly luxuryBall?: string;
}

/** AdjustFriendship de pokemon.c (la probabilidad del paseo la decide quien llama). */
export const adjustFriendship = (mon: PokemonData, event: FriendshipEvent, ctx: FriendshipContext = {}): PokemonData => {
  const level = mon.friendship > 199 ? 2 : mon.friendship > 99 ? 1 : 0;
  const mod = MODIFIERS[event][level];
  // CalculateFriendshipBonuses.
  let bonus = mod > 0 && ctx.friendshipBoost ? Math.floor((150 * mod) / 100) : mod;
  if (mod !== 0) {
    if (ctx.luxuryBall && mon.caughtBall === ctx.luxuryBall) bonus += 1;
    if (ctx.mapSection && mon.met?.mapSection === ctx.mapSection) bonus += 1;
  }
  const friendship = Math.max(0, Math.min(MAX_FRIENDSHIP, mon.friendship + bonus));
  return friendship === mon.friendship ? mon : { ...mon, friendship };
};

/** Cambio de amistad de un objeto (hierbas y polvos medicinales: [baja, media, alta] según la amistad actual). */
export const itemFriendship = (mon: PokemonData, change: readonly [number, number, number]): PokemonData => {
  const level = mon.friendship > 199 ? 2 : mon.friendship > 99 ? 1 : 0;
  const friendship = Math.max(0, Math.min(MAX_FRIENDSHIP, mon.friendship + (change[level] ?? 0)));
  return friendship === mon.friendship ? mon : { ...mon, friendship };
};

/** GetMonAffectionHearts (B_AFFECTION_MECHANICS): de 0 a 5 corazones según la amistad. */
export const affectionHearts = (friendship: number): number =>
  friendship >= MAX_FRIENDSHIP ? 5 : friendship >= 220 ? 4 : friendship >= 180 ? 3 : friendship >= 130 ? 2 : friendship >= 80 ? 1 : 0;
