import type { Direction } from './Direction';

/**
 * Comportamientos de celda relevantes para la jugabilidad.
 * Se derivan de los MB_* de pokeemerald (include/constants/metatile_behaviors.h)
 * en el data-pipeline; el dominio solo conoce esta versión simplificada.
 */
export const TILE_BEHAVIORS = [
  'normal',
  'tall_grass',
  /** Hierba con ceniza (MB_ASHGRASS): tiene encuentros y se limpia al pisarla (STEP_CB_ASH). */
  'ash_grass',
  'long_grass',
  'sand',
  /** Arena que guarda las huellas (MB_FOOTPRINTS). */
  'footprints',
  'deep_sand',
  'puddle',
  'shallow_water',
  'deep_water',
  /** Un estanque (MB_POND_WATER). */
  'pond_water',
  /** Agua profunda en la que se puede bucear (MB_DEEP_WATER…). */
  'dive_water',
  'waterfall',
  /** Fondo marino: algas (con encuentros) y casillas en las que no se puede emerger. */
  'seaweed',
  'no_surfacing',
  /** Algas en las que no se puede emerger (MB_SEAWEED_NO_SURFACING): con encuentros. */
  'seaweed_no_surfacing',
  /** Agua en la que se bucea sin encuentros (MB_SOOTOPOLIS_DEEP_WATER). */
  'calm_dive_water',
  'ice',
  /** Hielo fino que se agrieta al pisarlo y agrietado que se rompe (gimnasio de Arrecípolis). */
  'thin_ice',
  'cracked_ice',
  /** Puentes de Fortree (bajan al pisarlos) y troncos flotantes de Pacifidlog (se hunden). */
  'fortree_bridge',
  'log_top',
  'log_bottom',
  'log_left',
  'log_right',
  /** Movimientos forzados: corrientes, flechas de andar, deslizarse, giros y el suelo resbaladizo de la Casa Trampa. */
  'current_south',
  'current_north',
  'current_west',
  'current_east',
  'walk_south',
  'walk_north',
  'walk_west',
  'walk_east',
  'slide_south',
  'slide_north',
  'slide_west',
  'slide_east',
  'spin_right',
  'spin_left',
  'spin_up',
  'spin_down',
  'trick_house_slippery',
  'ledge_south',
  'ledge_north',
  'ledge_east',
  'ledge_west',
  'door',
  'stairs',
  /** Escalones de roca en la calle: con `overworld.slowStairs` se va más despacio. */
  'rock_stairs',
  /** Pared que se sube con Treparrocas. */
  'rock_climb',
  'warp_pad',
  /** Baldosa de teletransporte que conserva los objetos del mapa (DoMossdeepGymWarp): se vuelve al mismo mapa. */
  'teleport_warp',
  'ash_warp',
  'geyser_warp',
  /** Alfombra de salida: se activa al empujar contra el borde estando encima. */
  'arrow_warp',
  'counter',
  'pc',
  'sign',
  'bookshelf',
  'picture_bookshelf',
  'pokecenter_bookshelf',
  'television',
  'region_map',
  'running_shoes_manual',
  'vase',
  'trash_can',
  'shop_shelf',
  'blueprint',
  'questionnaire',
  'pokemart_sign',
  'pokemon_center_sign',
  'cave',
  /** Suelo agrietado: se hunde al pisarlo (salvo con la Bici Carrera a toda velocidad) y su agujero. */
  'cracked_floor',
  'cracked_floor_hole',
  /** Cuesta de barro (solo la sube la Bici Carrera a toda velocidad) y cuesta con baches (Bici Acrobática). */
  'muddy_slope',
  'bumpy_slope',
  /** Bajada del Camino Bici: con la Bici Acrobática quieta, se rueda hacia abajo. */
  'cycling_road_pull_down',
  /** Raíles: solo con la Bici Acrobática dando saltitos, en su dirección. */
  'vertical_rail',
  'horizontal_rail',
  'isolated_vertical_rail',
  'isolated_horizontal_rail',
  /** Bases secretas: el hueco donde se usa Poder Secreto y la entrada ya abierta (MB_SECRET_BASE_SPOT_*). */
  'secret_base_spot',
  'secret_base_door',
  /** Dentro de la base (MB_SECRET_BASE_*): el PC, las paredes y las casillas de los adornos. */
  'secret_base_pc',
  'pokeblock_feeder',
  'secret_base_register_pc',
  'secret_base_wall',
  'secret_base_north_wall',
  'secret_base_scenery',
  'secret_base_trainer_spot',
  'secret_base_decoration',
  'secret_base_decoration_base',
  'holds_small_decoration',
  'holds_large_decoration',
  'secret_base_balloon',
  'secret_base_impassable',
  'secret_base_glitter_mat',
  'secret_base_jump_mat',
  'secret_base_spin_mat',
  'secret_base_sound_mat',
  'secret_base_breakable_door',
  'secret_base_sand_ornament',
  'secret_base_hole',
  'secret_base_tv_shield',
  'secret_base_poster',
  /** Sin correr ni bici (MB_NO_RUNNING, aguas termales…). */
  'no_running',
  'unknown',
] as const;
export type TileBehavior = (typeof TILE_BEHAVIORS)[number];

/**
 * Casillas con las que se interactúa (GetInteractedMetatileScript de
 * field_control_avatar.c): script común que se lanza y, si hace falta,
 * hacia dónde debe mirar el jugador.
 */
export const BEHAVIOR_SCRIPTS: Readonly<Partial<Record<TileBehavior, { readonly script: string; readonly facing?: 'up' }>>> = {
  television: { script: 'EventScript_TV', facing: 'up' },
  pc: { script: 'EventScript_PC' },
  region_map: { script: 'EventScript_RegionMap' },
  running_shoes_manual: { script: 'EventScript_RunningShoesManual' },
  picture_bookshelf: { script: 'EventScript_PictureBookShelf' },
  bookshelf: { script: 'EventScript_BookShelf' },
  pokecenter_bookshelf: { script: 'EventScript_PokemonCenterBookShelf' },
  vase: { script: 'EventScript_Vase' },
  trash_can: { script: 'EventScript_EmptyTrashCan' },
  shop_shelf: { script: 'EventScript_ShopShelf' },
  blueprint: { script: 'EventScript_Blueprint' },
  questionnaire: { script: 'EventScript_Questionnaire' },
  pokemart_sign: { script: 'Common_EventScript_ShowPokemartSign', facing: 'up' },
  pokemon_center_sign: { script: 'Common_EventScript_ShowPokemonCenterSign', facing: 'up' },
};

/** Hacia dónde se salta cada bordillo. */
export const LEDGE_DIRECTIONS: Partial<Record<TileBehavior, Direction>> = { ledge_south: 'down', ledge_north: 'up', ledge_east: 'right', ledge_west: 'left' };

/** Agua por la que se navega con Surf (TILE_FLAG_SURFABLE). */
export const isSurfable = (behavior: TileBehavior): boolean =>
  behavior === 'deep_water' || behavior === 'pond_water' || behavior === 'dive_water' || behavior === 'calm_dive_water' || behavior === 'waterfall' ||
  behavior === 'seaweed' || behavior === 'no_surfacing' || behavior === 'seaweed_no_surfacing' ||
  behavior === 'current_south' || behavior === 'current_north' || behavior === 'current_west' || behavior === 'current_east';

/**
 * Movimiento forzado de una casilla (sForcedMovementTestFuncs / sForcedMovementFuncs de field_player_avatar.c):
 * hacia dónde empuja ('moving' = hacia donde se iba), cuántos fotogramas dura el paso y si se anima.
 * Corrientes: PlayerRideWaterCurrent (MOVE_SPEED_FAST_2, 6 fotogramas). Hielo y suelo resbaladizo: ForcedMovement_Slip
 * (PlayerWalkFast con disableAnim). Flechas de andar: PlayerWalkNormal. Deslizarse: PlayerSlide (MOVE_SPEED_FASTEST).
 */
export const forcedMovementFor = (behavior: TileBehavior): { readonly direction: Direction | 'moving'; readonly frames: number; readonly still: boolean } | null => {
  switch (behavior) {
    case 'trick_house_slippery':
    case 'ice':
      return { direction: 'moving', frames: 8, still: true };
    case 'walk_south': return { direction: 'down', frames: 16, still: false };
    case 'walk_north': return { direction: 'up', frames: 16, still: false };
    case 'walk_west': return { direction: 'left', frames: 16, still: false };
    case 'walk_east': return { direction: 'right', frames: 16, still: false };
    case 'current_south': return { direction: 'down', frames: 6, still: false };
    case 'current_north': return { direction: 'up', frames: 6, still: false };
    case 'current_west': return { direction: 'left', frames: 6, still: false };
    case 'current_east': return { direction: 'right', frames: 6, still: false };
    case 'slide_south': return { direction: 'down', frames: 2, still: true };
    case 'slide_north': return { direction: 'up', frames: 2, still: true };
    case 'slide_west': return { direction: 'left', frames: 2, still: true };
    case 'slide_east': return { direction: 'right', frames: 2, still: true };
    default: return null;
  }
};

/** Agua en la que se puede bucear (MetatileBehavior_IsDiveable). */
export const isDiveable = (behavior: TileBehavior): boolean => behavior === 'dive_water' || behavior === 'calm_dive_water';

/** Fondo marino desde el que no se emerge (MetatileBehavior_IsUnableToEmerge). */
export const isUnableToEmerge = (behavior: TileBehavior): boolean => behavior === 'no_surfacing' || behavior === 'seaweed_no_surfacing';

/**
 * Método de encuentro de una casilla (TILE_FLAG_HAS_ENCOUNTERS de metatile_behavior.c): el agua con encuentros (con
 * Surf, o las algas buceando) o la tierra (hierba, arena profunda, cueva, ceniza).
 */
export const wildEncounterMethod = (behavior: TileBehavior, mode: 'surf' | 'underwater' | 'land'): 'water' | 'land' | null => {
  if (mode === 'surf') return behavior === 'deep_water' || behavior === 'pond_water' || behavior === 'dive_water' ? 'water' : null;
  if (mode === 'underwater') return behavior === 'seaweed' || behavior === 'seaweed_no_surfacing' ? 'water' : null;
  return behavior === 'tall_grass' || behavior === 'ash_grass' || behavior === 'long_grass' || behavior === 'cave' || behavior === 'deep_sand' ? 'land' : null;
};

/** Capa de colisión tal y como la codifica el motor GBA (2 bits por metatile). */
export const Collision = {
  Passable: 0,
  Blocked: 1,
} as const;
export type Collision = (typeof Collision)[keyof typeof Collision];

/** Nivel de elevación (0-15) de la celda; usado para puentes y escaleras. */
export type Elevation = number;

export const isEncounterTile = (b: TileBehavior): boolean =>
  b === 'tall_grass' || b === 'ash_grass' || b === 'long_grass' || b === 'cave' || b === 'deep_water' || b === 'pond_water' || b === 'shallow_water';

export const isLedge = (b: TileBehavior): boolean => b.startsWith('ledge_');
