import type { NightLight } from '@pokejs/core';

/** Lo que se lee de un objeto del mapa para saber si es una luz. */
export interface RawLight { readonly graphics_id: string; readonly x: number; readonly y: number; readonly trainer_sight_or_berry_tree_id?: string; readonly flag?: string }

/** LIGHT_TYPE_*, por su número. */
const LOOKS = ['ball', 'center_sign', 'mart_sign'] as const;
const NAMES = ['LIGHT_TYPE_BALL', 'LIGHT_TYPE_PKMN_CENTER_SIGN', 'LIGHT_TYPE_POKE_MART_SIGN'];

/** ¿Es una luz y no un personaje? */
export const isNightLight = (graphicsId: string): boolean => graphicsId === 'OBJ_EVENT_GFX_LIGHT_SPRITE';

/** Las luces de un mapa (SpawnLightSprite): la clase va en el campo de la vista, por nombre o por número; si se pasa, la última. */
export const nightLightsOf = (objects: readonly RawLight[]): NightLight[] => objects.filter((o) => isNightLight(o.graphics_id)).map((o) => {
  const kind = String(o.trainer_sight_or_berry_tree_id ?? 0);
  const index = NAMES.includes(kind) ? NAMES.indexOf(kind) : Math.min(Number(kind) || 0, LOOKS.length - 1);
  return { at: { x: o.x, y: o.y }, look: LOOKS[index]!, ...(o.flag && o.flag !== '0' ? { hideFlag: o.flag } : {}) };
});
