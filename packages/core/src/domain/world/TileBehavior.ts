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
  /** Hierba corta: solo tapa los pies (MB_SHORT_GRASS). */
  'short_grass',
  /** Suelo de interior con encuentros (MB_INDOOR_ENCOUNTER: Malvalanova, el Barco Abandonado). */
  'indoor_encounter',
  /** Cumbre (MB_MOUNTAIN_TOP): solo cambia el fondo de los combates. */
  'mountain_top',
  'sand',
  /** Arena que guarda las huellas (MB_FOOTPRINTS). */
  'footprints',
  'deep_sand',
  'puddle',
  'shallow_water',
  /** Agua poco profunda que además saca del mapa hacia el sur (entrada de la Cueva Cardumen) o hacia el norte (Barco Abandonado). */
  'shallow_water_exit_south',
  'shallow_water_exit_north',
  'hot_springs',
  /** Puentes sobre el agua: el reflejo cae más abajo cuanto más altos (MetatileBehavior_GetBridgeType). */
  'bridge_ocean',
  'bridge_pond_low',
  'bridge_pond_med',
  'bridge_pond_high',
  /** Agua que refleja a quien pasa por el puente de encima (MB_REFLECTION_UNDER_BRIDGE). */
  'reflection_under_bridge',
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
  'swaying_bridge',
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
  /** Donde dejan de dar vueltas las flechas de girar (MB_STOP_SPINNING). */
  'stop_spinning',
  'trick_house_slippery',
  /** No se entra ni se sale por ese lado (MB_IMPASSABLE_*). */
  'impassable_north',
  'impassable_south',
  'impassable_east',
  'impassable_west',
  'impassable_northeast',
  'impassable_northwest',
  'impassable_southeast',
  'impassable_southwest',
  'impassable_south_and_north',
  'impassable_west_and_east',
  /** Escaleras de lado: se suben y bajan en diagonal (MB_SIDEWAYS_STAIRS_*). */
  'side_stairs_right',
  'side_stairs_left',
  'side_stairs_right_top',
  'side_stairs_left_top',
  'side_stairs_right_bottom',
  'side_stairs_left_bottom',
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
  /** Remolino: navegando no se pasa si no es con un movimiento. */
  'whirlpool',
  /** Árbol que se sacude de un cabezazo. */
  'shake_tree',
  /** Escaleras que cambian de mapa empujando hacia ese lado (MB_UP_RIGHT_STAIR_WARP…) y escaleras mecánicas. */
  'stairs_up_right',
  'stairs_up_left',
  'stairs_down_right',
  'stairs_down_left',
  'up_escalator',
  'down_escalator',
  /** Baldosa que lleva a otro sitio: se llega girando desde arriba (MB_AQUA_HIDEOUT_WARP). */
  'spin_warp',
  /** Agujero por el que se cae (MB_MT_PYRE_HOLE); también las rocas que se empujan. */
  'floor_hole',
  /** Botón que se aprieta con una roca (MB_STRENGTH_BUTTON). */
  'strength_button',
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
  /** Cartel que se lee solo con andar hacia él (MB_SIGNPOST). */
  'signpost',
  /** Corriente demasiado fuerte: no se puede entrar con Surf desde tierra (MB_FAST_WATER). */
  'fast_water',
  // Muebles y máquinas que solo hay en Kanto: cada uno con su frase.
  'food', 'impressive_machine', 'blueprints', 'video_game', 'burglary', 'tower_monitor', 'computer', 'cabinet', 'kitchen', 'dresser', 'snacks', 'painting',
  'power_machine', 'telephone', 'advertising_poster', 'tasty_food', 'cup', 'blinking_lights', 'lined_up_tools', 'wireless_monitor', 'battle_records',
  'indigo_sign_1', 'indigo_sign_2',
  'cave',
  /** Suelo agrietado: se hunde al pisarlo (salvo con la Bici Carrera a toda velocidad) y su agujero. */
  'cracked_floor',
  'cracked_floor_hole',
  /** Cuesta de barro (solo la sube la Bici Carrera a toda velocidad) y cuesta con baches (Bici Acrobática). */
  'muddy_slope',
  'bumpy_slope',
  /** Bajada del Camino Bici: con la Bici Acrobática quieta, se rueda hacia abajo. */
  'cycling_road_pull_down',
  /** La misma bajada, con hierba alta. */
  'cycling_road_pull_down_grass',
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
export type BehaviorScripts = Readonly<Partial<Record<TileBehavior, { readonly script: string; readonly facing?: 'up' }>>>;
export const BEHAVIOR_SCRIPTS: BehaviorScripts = {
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

/** La puerta de adorno que se rompe tampoco deja pasar de lado (MetatileBehavior_IsEastBlocked…). */
const BLOCKED: Readonly<Record<Direction, ReadonlySet<TileBehavior>>> = {
  right: new Set<TileBehavior>(['impassable_east', 'impassable_northeast', 'impassable_southeast', 'impassable_west_and_east', 'secret_base_breakable_door']),
  left: new Set<TileBehavior>(['impassable_west', 'impassable_northwest', 'impassable_southwest', 'impassable_west_and_east', 'secret_base_breakable_door']),
  up: new Set<TileBehavior>(['impassable_north', 'impassable_northeast', 'impassable_northwest', 'impassable_south_and_north']),
  down: new Set<TileBehavior>(['impassable_south', 'impassable_southeast', 'impassable_southwest', 'impassable_south_and_north']),
};
const OPPOSITE: Readonly<Record<Direction, Direction>> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** IsMetatileDirectionallyImpassable: no se sale por ese lado de la casilla en la que se está o no se entra así en la otra. */
export const isDirectionBlocked = (from: TileBehavior, to: TileBehavior, direction: Direction): boolean => BLOCKED[direction].has(from) || BLOCKED[OPPOSITE[direction]].has(to);

/** Hacia dónde hay que empujar en cada escalera que cambia de mapa (IsDirectionalStairWarpMetatileBehavior). */
export const STAIR_WARP_DIRECTIONS: Partial<Record<TileBehavior, 'left' | 'right'>> = { stairs_up_right: 'right', stairs_down_right: 'right', stairs_up_left: 'left', stairs_down_left: 'left' };

/** Los carteles que se leen con solo andar hacia ellos (GetFacingSignpostType). */
export const SIGNPOSTS: ReadonlySet<TileBehavior> = new Set<TileBehavior>(['pokemon_center_sign', 'pokemart_sign', 'signpost']);

/** ¿Es una escalera lateral de ese lado? */
const isSide = (behavior: TileBehavior, side: 'left' | 'right'): boolean => behavior.startsWith(`side_stairs_${side}`);

/**
 * Las escaleras de lado (GetCollisionAtCoords y GetSidewaysStairsCollision): cuánto sube o baja además el paso (-1 una fila arriba),
 * o que no se puede. `blocked`: si a esa casilla no se podría ir andando recto. Null si no pinta nada.
 */
export const sideStairsStep = (from: TileBehavior, to: TileBehavior, direction: Direction, blocked: boolean): { readonly dy: -1 | 0 | 1 } | 'blocked' | null => {
  if (!from.startsWith('side_stairs_') && !to.startsWith('side_stairs_')) return null;
  const top = (b: TileBehavior): boolean => b.startsWith('side_stairs_') && b.endsWith('_top');
  const bottom = (b: TileBehavior): boolean => b.startsWith('side_stairs_') && b.endsWith('_bottom');
  const horizontal = direction === 'left' || direction === 'right';
  if ((to === 'side_stairs_left_top' && direction === 'right') || (to === 'side_stairs_right_top' && direction === 'left')) return 'blocked';
  if (to === 'side_stairs_right_bottom' && (direction === 'right' || direction === 'down')) return 'blocked';
  if (to === 'side_stairs_left_bottom' && (direction === 'left' || direction === 'down')) return 'blocked';
  if (direction === 'up' && top(from)) return 'blocked';
  if (direction === 'down' && !top(from) && top(to)) return 'blocked';
  if (direction === 'up' && !bottom(from) && bottom(to)) return 'blocked';
  const straight = blocked ? ('blocked' as const) : null;
  if (!horizontal && blocked) return 'blocked';
  // De un lado y del otro: hacia arriba al subir y hacia abajo al bajar.
  const slope = (side: 'left' | 'right'): { dy: -1 | 0 | 1 } => ({ dy: !horizontal ? 0 : (direction === 'right') === (side === 'left') ? -1 : 1 });
  if (to === 'side_stairs_left' || to === 'side_stairs_left_bottom') return direction === 'left' && from !== to ? straight : slope('left');
  if (to === 'side_stairs_right' || to === 'side_stairs_right_bottom') return direction === 'right' && from !== to ? straight : slope('right');
  if (isSide(from, 'left')) return direction === 'left' && from !== to ? slope('left') : straight;
  if (isSide(from, 'right')) return direction === 'right' && from !== to ? slope('right') : straight;
  return straight;
};

/** Con quién se habla desde una escalera de lado o junto a ella: cuántas filas más arriba o más abajo está. */
export const sideStairsLook = (here: TileBehavior, front: TileBehavior, facing: Direction): -1 | 0 | 1 => {
  if (facing === 'right') return isSide(front, 'left') ? -1 : isSide(here, 'right') ? 1 : 0;
  if (facing === 'left') return isSide(front, 'right') ? -1 : isSide(here, 'left') ? 1 : 0;
  return 0;
};

/** Hacia dónde se salta cada bordillo. */
export const LEDGE_DIRECTIONS: Partial<Record<TileBehavior, Direction>> = { ledge_south: 'down', ledge_north: 'up', ledge_east: 'right', ledge_west: 'left' };

/** MetatileBehavior_IsTallGrass. */
export const isTallGrass = (b: TileBehavior): boolean => b === 'tall_grass' || b === 'cycling_road_pull_down_grass';
/** MetatileBehavior_IsShallowFlowingWater. */
export const isShallowWater = (b: TileBehavior): boolean => b === 'shallow_water' || b === 'shallow_water_exit_south' || b === 'shallow_water_exit_north';
/** MetatileBehavior_IsCyclingRoadPullDownTile. */
export const isPullDown = (b: TileBehavior): boolean => b === 'cycling_road_pull_down' || b === 'cycling_road_pull_down_grass';

/** Las salidas que se activan empujando hacia un lado concreto, aunque haya sitio para seguir (IsArrowWarpMetatileBehavior). */
export const ARROW_EXIT_DIRECTIONS: Partial<Record<TileBehavior, Direction>> = { shallow_water_exit_south: 'down', shallow_water_exit_north: 'up' };

/** ¿Es un puente sobre el agua (MetatileBehavior_IsBridgeOverWater)? */
export const isWaterBridge = (behavior: TileBehavior): boolean =>
  behavior === 'bridge_ocean' || behavior === 'bridge_pond_low' || behavior === 'bridge_pond_med' || behavior === 'bridge_pond_high';

/**
 * ¿Se puede pasar por debajo del puente en esa casilla? (Solo cuenta con `field.surfUnderBridges`.) Quien navega va a la altura 1:
 * entra en las suyas y en las que valen para cualquiera, 0 y 15 (IsElevationMismatchAt).
 */
export const isUnderBridge = (tile: { readonly behavior: TileBehavior; readonly elevation: number }): boolean =>
  isWaterBridge(tile.behavior) && (tile.elevation === 15 || tile.elevation === 0 || tile.elevation === 1);

/** Agua por la que se navega con Surf (TILE_FLAG_SURFABLE). */
export const isSurfable = (behavior: TileBehavior): boolean =>
  behavior === 'deep_water' || behavior === 'fast_water' || behavior === 'pond_water' || behavior === 'dive_water' || behavior === 'calm_dive_water' || behavior === 'waterfall' || behavior === 'whirlpool' ||
  behavior === 'seaweed' || behavior === 'no_surfacing' || behavior === 'seaweed_no_surfacing' ||
  behavior === 'current_south' || behavior === 'current_north' || behavior === 'current_west' || behavior === 'current_east';

/**
 * Movimiento forzado de una casilla (sForcedMovementTestFuncs / sForcedMovementFuncs de field_player_avatar.c):
 * hacia dónde empuja ('moving' = hacia donde se iba), cuántos fotogramas dura el paso y si se anima.
 * Corrientes: PlayerRideWaterCurrent (MOVE_SPEED_FAST_2, 6 fotogramas). Hielo y suelo resbaladizo: ForcedMovement_Slip
 * (PlayerWalkFast con disableAnim). Flechas de andar: PlayerWalkNormal. Deslizarse: PlayerSlide (MOVE_SPEED_FASTEST).
 */
export const forcedMovementFor = (behavior: TileBehavior): { readonly direction: Direction | 'moving'; readonly frames: number; readonly still: boolean; readonly spin?: true } | null => {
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
    // PlayerGoSpin (MOVE_SPEED_FAST_1): dando vueltas hasta chocar o llegar donde se para.
    case 'spin_down': return { direction: 'down', frames: 8, still: false, spin: true };
    case 'spin_up': return { direction: 'up', frames: 8, still: false, spin: true };
    case 'spin_left': return { direction: 'left', frames: 8, still: false, spin: true };
    case 'spin_right': return { direction: 'right', frames: 8, still: false, spin: true };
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
  if (mode === 'surf') return behavior === 'deep_water' || behavior === 'pond_water' || behavior === 'dive_water' || isWaterBridge(behavior) ? 'water' : null;
  if (mode === 'underwater') return behavior === 'seaweed' || behavior === 'seaweed_no_surfacing' ? 'water' : null;
  return isTallGrass(behavior) || behavior === 'ash_grass' || behavior === 'long_grass' || behavior === 'cave' || behavior === 'indoor_encounter' || behavior === 'deep_sand' ? 'land' : null;
};

/** Capa de colisión tal y como la codifica el motor GBA (2 bits por metatile). */
export const Collision = {
  Passable: 0,
  Blocked: 1,
} as const;
export type Collision = (typeof Collision)[keyof typeof Collision];

/** Nivel de elevación (0-15) de la celda; usado para puentes y escaleras. */
export type Elevation = number;

/** ¿Es un desnivel que se salta? */
export const isLedge = (b: TileBehavior): boolean => b.startsWith('ledge_');
