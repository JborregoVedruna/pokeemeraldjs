import type { TileBehavior } from '@pokejs/core';

/** Qué es cada casilla de NDS (`metatile_behavior.h`) para el motor; lo que no está es suelo normal. */
export const BEHAVIORS: Readonly<Record<number, TileBehavior>> = {
  2: 'tall_grass', 3: 'long_grass', 6: 'shake_tree', 8: 'cave', 11: 'cave',
  16: 'pond_water', 17: 'whirlpool', 19: 'waterfall', 21: 'deep_water', 22: 'puddle', 23: 'shallow_water', 29: 'puddle',
  32: 'ice', 33: 'sand', 45: 'puddle',
  48: 'impassable_east', 49: 'impassable_west', 50: 'impassable_north', 51: 'impassable_south',
  52: 'impassable_northeast', 53: 'impassable_northwest', 54: 'impassable_southeast', 55: 'impassable_southwest',
  56: 'ledge_east', 57: 'ledge_west', 58: 'ledge_north', 59: 'ledge_south',
  60: 'arrow_warp', 61: 'arrow_warp', 62: 'warp_pad',
  64: 'slide_east', 65: 'slide_west', 66: 'slide_north', 67: 'slide_south', 74: 'impassable_west_and_east',
  75: 'rock_climb', 76: 'rock_climb', 77: 'stop_spinning',
  94: 'stairs_up_right', 95: 'stairs_up_left',
  98: 'arrow_warp', 99: 'arrow_warp', 100: 'arrow_warp', 101: 'arrow_warp', 103: 'warp_pad', 105: 'door', 106: 'arrow_warp', 107: 'arrow_warp',
  108: 'arrow_warp', 109: 'arrow_warp', 110: 'arrow_warp', 111: 'arrow_warp',
  115: 'bridge_ocean', 128: 'counter', 131: 'pc', 133: 'region_map', 134: 'television', 164: 'muddy_slope', 168: 'sand',
  224: 'picture_bookshelf', 225: 'bookshelf', 226: 'bookshelf', 228: 'trash_can', 229: 'shop_shelf', 234: 'pokecenter_bookshelf', 235: 'shop_shelf', 236: 'shop_shelf',
};

/** Las casillas por las que solo se pasa navegando. */
const WATER: ReadonlySet<number> = new Set([16, 17, 19, 21, 42]);
/** Las de un puente con agua debajo: se pasa por encima y por debajo. */
const BRIDGE = 115;

/** A qué altura está la casilla para el motor, como en GBA: 1 el agua, 3 el suelo y 15 lo que tiene paso por los dos sitios. */
export const elevationOf = (behavior: number, blocked: boolean): number => (blocked ? 0 : behavior === BRIDGE ? 15 : WATER.has(behavior) ? 1 : 3);
