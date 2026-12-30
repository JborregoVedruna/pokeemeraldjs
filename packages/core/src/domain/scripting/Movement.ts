import type { FollowerEmotion } from '../world/Follower';
import type { InPlacePace } from '../world/NpcMovement';
import type { Direction } from '../world/Direction';

/** Paso de un movimiento scriptado (macros de data/scripts/movement.inc). */
export type MovementStep =
  /** lockAnim (MOVEMENT_ACTION_LOCK_ANIM): se desliza sin animar el sprite (las estatuas del puzle giratorio). */
  | { readonly kind: 'walk'; readonly direction: Direction; readonly speed: MovementSpeed; readonly lockAnim?: true; /** Sin agitar la hierba. */ readonly quiet?: true; readonly affine?: MovementAffine; /** El jugador, corriendo (player_run_*). */ readonly run?: true }
  /** Lo que tarda en andar una casilla a esa velocidad, sin moverse. */
  | { readonly kind: 'wait_step'; readonly speed: MovementSpeed }
  /** enter_pokeball / exit_pokeball: el Pokémon entra en su Ball o sale de ella (`fast`, si el jugador corre). */
  | { readonly kind: 'pokeball'; readonly phase: 'enter' | 'exit'; readonly ball?: string; readonly fast?: true }
  /** Cambia de aspecto a la vista (UpdateFollowerTransformEffect: se pixela y vuelve con el otro). */
  | { readonly kind: 'transform'; readonly graphicsId: string }
  /** init_affine_anim / clear_affine_anim: el sprite empieza a poder girar o vuelve a estar recto. */
  | { readonly kind: 'affine'; readonly on: boolean }
  | { readonly kind: 'walk_in_place'; readonly direction: Direction; readonly speed: MovementSpeed }
  /** lock_facing_direction / unlock_facing_direction: mientras está bloqueada, andar no cambia hacia dónde mira. */
  | { readonly kind: 'lock_facing'; readonly locked: boolean }
  /** disable_jump_landing_ground_effect / enable_…: si al caer de un salto levanta polvo, hierba o agua. */
  | { readonly kind: 'landing_effect'; readonly on: boolean }
  /** walk_diag_* (MOVEMENT_ACTION_WALK_*_DIAG_*): una casilla en diagonal. */
  | { readonly kind: 'walk_diag'; readonly dx: -1 | 1; readonly dy: -1 | 1; readonly speed: MovementSpeed }
  /** Desde ahora anda en el sitio sin parar (MOVEMENT_TYPE_WALK_IN_PLACE_* puesto por un guion). */
  | { readonly kind: 'keep_walking'; readonly pace: InPlacePace }
  /** reveal_trainer: tira el árbol o la roca con los que se tapaba. */
  | { readonly kind: 'reveal' }
  | { readonly kind: 'jump'; readonly direction: Direction; readonly distance: 0 | 1 | 2 }
  | { readonly kind: 'face'; readonly direction: Direction }
  | { readonly kind: 'face_player' }
  /** face_away_player: de espaldas al jugador (MovementAction_FaceAwayPlayer_Step0). */
  | { readonly kind: 'face_away_player' }
  /** disable_anim / restore_anim: el objeto deja de animarse al andar (inanimate) o vuelve a hacerlo. */
  | { readonly kind: 'animate'; readonly on: boolean }
  /** Un fotograma del sprite durante un tiempo y vuelta al quieto mirando abajo (nurse_joy_bow: sAnim_NurseBow). */
  | { readonly kind: 'pose'; readonly frame: number; readonly frames: number }
  /** El jugador deja sus Poké Balls sobre el mostrador (`give`) o las recoge, con sus dibujos para eso si los hay. */
  | { readonly kind: 'hand_over'; readonly give: boolean }
  | { readonly kind: 'face_original' }
  | { readonly kind: 'delay'; readonly frames: number }
  | { readonly kind: 'emote'; readonly emote: Emote }
  /** Se ve unos puntos fuera de su casilla (contados desde ella) y se queda así ese rato. */
  | { readonly kind: 'shift'; readonly x: number; readonly y: number; readonly frames: number }
  | { readonly kind: 'visibility'; readonly visible: boolean }
  /** Animación de un objeto al usar un movimiento de campo (árbol cortado, roca rota). */
  | { readonly kind: 'field_anim'; readonly anim: 'cut_tree' | 'rock_smash' }
  | { readonly kind: 'ignored'; readonly raw: string };

/** Los bocadillos sobre la cabeza: los de las escenas y los ánimos del Pokémon que sigue al jugador. */
export type Emote = 'exclamation' | 'question' | 'heart' | 'double_exclamation' | 'x' | FollowerEmotion | FollowerExtraEmote;

/** Otros ánimos, que solo trae el juego que los usa (`field_effects/emotes_extra.png`): con una gota de sudor, llorando y durmiendo. */
export const FOLLOWER_EXTRA_EMOTES = ['sweat', 'crying', 'asleep'] as const;
export type FollowerExtraEmote = (typeof FOLLOWER_EXTRA_EMOTES)[number];

/**
 * La animación afín de Groudon y Kyogre mientras andan (sAffineAnimTable_KyogreGroudon): al despertar bajan ladeándose
 * (`south_start` y luego `south`) y en Arrecípolis embisten inclinados (`attack`).
 */
export type MovementAffine = 'south_start' | 'south' | 'attack';

export type MovementSpeed = 'slow' | 'normal' | 'fast' | 'faster' | 'fastest';

const DIR = '(up|down|left|right)';

/** Traduce el nombre de la macro (walk_fast_up, delay_16…) a un paso del dominio. */
export const parseMovementStep = (raw: string): MovementStep => {
  let m = new RegExp(`^walk_in_place(?:_(slow|fast|faster|fastest))?_${DIR}$`).exec(raw);
  if (m) return { kind: 'walk_in_place', direction: m[2] as Direction, speed: (m[1] as MovementSpeed | undefined) ?? 'normal' };
  m = new RegExp(`^walk(?:_(slow|fast|faster|fastest))?_${DIR}$`).exec(raw);
  if (m) return { kind: 'walk', direction: m[2] as Direction, speed: (m[1] as MovementSpeed | undefined) ?? 'normal' };
  m = new RegExp(`^player_run_${DIR}$`).exec(raw);
  if (m) return { kind: 'walk', direction: m[1] as Direction, speed: 'fast', run: true };
  if (raw === 'lock_facing_direction' || raw === 'unlock_facing_direction') return { kind: 'lock_facing', locked: raw === 'lock_facing_direction' };
  if (raw === 'disable_jump_landing_ground_effect' || raw === 'enable_jump_landing_ground_effect') return { kind: 'landing_effect', on: raw.startsWith('enable') };
  // slide_* (InitMovementNormal a MOVE_SPEED_FASTEST, sin animación de andar).
  m = new RegExp(`^slide_${DIR}$`).exec(raw);
  if (m) return { kind: 'walk', direction: m[1] as Direction, speed: 'fastest', lockAnim: true };
  // walk_down_*_affine (InitWalkSlow) y walk_left/right_affine (MOVE_SPEED_FAST_1), con la animación afín del sprite.
  m = new RegExp(`^walk_${DIR}_(start_)?affine$`).exec(raw);
  if (m) return { kind: 'walk', direction: m[1] as Direction, speed: m[1] === 'down' ? 'slow' : 'fast', affine: m[1] === 'down' ? (m[2] ? 'south_start' : 'south') : 'attack' };
  if (raw === 'init_affine_anim' || raw === 'clear_affine_anim') return { kind: 'affine', on: raw === 'init_affine_anim' };
  m = /^walk(?:_(slow|fast|faster|fastest))?_diag_(north|south)(east|west)$/.exec(raw);
  if (m) return { kind: 'walk_diag', dx: m[3] === 'east' ? 1 : -1, dy: m[2] === 'south' ? 1 : -1, speed: (m[1] as MovementSpeed | undefined) ?? 'normal' };
  m = new RegExp(`^jump(_2|_in_place)?_${DIR}$`).exec(raw);
  if (m) return { kind: 'jump', direction: m[2] as Direction, distance: m[1] === '_in_place' ? 0 : m[1] === '_2' ? 2 : 1 };
  m = new RegExp(`^face_${DIR}$`).exec(raw);
  if (m) return { kind: 'face', direction: m[1] as Direction };
  if (raw === 'face_player') return { kind: 'face_player' };
  if (raw === 'face_away_player') return { kind: 'face_away_player' };
  // sAnim_NurseBow: fotograma 0 (8), 9 (32) y 0 (8), mirando abajo.
  if (raw === 'nurse_joy_bow') return { kind: 'pose', frame: 9, frames: 32 };
  if (raw === 'player_hand_over' || raw === 'player_take_back') return { kind: 'hand_over', give: raw === 'player_hand_over' };
  if (raw === 'disable_anim' || raw === 'restore_anim') return { kind: 'animate', on: raw === 'restore_anim' };
  // ride_water_current_* (InitMovementNormal a MOVE_SPEED_FAST_2, con la animación de andar).
  m = new RegExp(`^ride_water_current_${DIR}$`).exec(raw);
  if (m) return { kind: 'walk', direction: m[1] as Direction, speed: 'fast' };
  if (raw === 'face_original_direction') return { kind: 'face_original' };
  m = /^delay_(\d+)$/.exec(raw);
  if (m) return { kind: 'delay', frames: Number(m[1]) };
  if (raw === 'emote_exclamation_mark') return { kind: 'emote', emote: 'exclamation' };
  if (raw === 'emote_question_mark') return { kind: 'emote', emote: 'question' };
  if (raw === 'emote_heart') return { kind: 'emote', emote: 'heart' };
  if (raw === 'emote_double_exclamation_mark') return { kind: 'emote', emote: 'double_exclamation' };
  if (raw === 'emote_x') return { kind: 'emote', emote: 'x' };
  if (raw === 'enter_pokeball' || raw === 'exit_pokeball') return { kind: 'pokeball', phase: raw === 'enter_pokeball' ? 'enter' : 'exit' };
  if (raw === 'set_invisible') return { kind: 'visibility', visible: false };
  if (raw === 'set_visible') return { kind: 'visibility', visible: true };
  // Cambia de aspecto por el personaje que se nombra (una vela que se apaga, un disfraz…).
  m = /^transform_(\w+)$/.exec(raw);
  if (m) return { kind: 'transform', graphicsId: m[1] ?? '' };
  if (raw === 'cut_tree') return { kind: 'field_anim', anim: 'cut_tree' };
  if (raw === 'rock_smash_break') return { kind: 'field_anim', anim: 'rock_smash' };
  return { kind: 'ignored', raw };
};

/** Frames del motor original (60 fps) por casilla según la velocidad. */
export const FRAMES_PER_TILE: Readonly<Record<MovementSpeed, number>> = {
  slow: 32,
  normal: 16,
  fast: 8,
  faster: 4,
  fastest: 2,
};
