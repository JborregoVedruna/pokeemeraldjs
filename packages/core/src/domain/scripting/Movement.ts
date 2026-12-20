import type { Direction } from '../world/Direction';

/** Paso de un movimiento scriptado (macros de data/scripts/movement.inc). */
export type MovementStep =
  /** lockAnim (MOVEMENT_ACTION_LOCK_ANIM): se desliza sin animar el sprite (las estatuas del puzle giratorio). */
  | { readonly kind: 'walk'; readonly direction: Direction; readonly speed: MovementSpeed; readonly lockAnim?: true }
  | { readonly kind: 'walk_in_place'; readonly direction: Direction; readonly speed: MovementSpeed }
  | { readonly kind: 'jump'; readonly direction: Direction; readonly distance: 0 | 1 | 2 }
  | { readonly kind: 'face'; readonly direction: Direction }
  | { readonly kind: 'face_player' }
  | { readonly kind: 'face_original' }
  | { readonly kind: 'delay'; readonly frames: number }
  | { readonly kind: 'emote'; readonly emote: 'exclamation' | 'question' | 'heart' }
  | { readonly kind: 'visibility'; readonly visible: boolean }
  /** Animación de un objeto al usar un movimiento de campo (árbol cortado, roca rota). */
  | { readonly kind: 'field_anim'; readonly anim: 'cut_tree' | 'rock_smash' }
  | { readonly kind: 'ignored'; readonly raw: string };

export type MovementSpeed = 'slow' | 'normal' | 'fast' | 'faster' | 'fastest';

const DIR = '(up|down|left|right)';

/** Traduce el nombre de la macro (walk_fast_up, delay_16…) a un paso del dominio. */
export const parseMovementStep = (raw: string): MovementStep => {
  let m = new RegExp(`^walk_in_place(?:_(slow|fast|faster|fastest))?_${DIR}$`).exec(raw);
  if (m) return { kind: 'walk_in_place', direction: m[2] as Direction, speed: (m[1] as MovementSpeed | undefined) ?? 'normal' };
  m = new RegExp(`^walk(?:_(slow|fast|faster|fastest))?_${DIR}$`).exec(raw);
  if (m) return { kind: 'walk', direction: m[2] as Direction, speed: (m[1] as MovementSpeed | undefined) ?? 'normal' };
  m = new RegExp(`^jump(_2|_in_place)?_${DIR}$`).exec(raw);
  if (m) return { kind: 'jump', direction: m[2] as Direction, distance: m[1] === '_in_place' ? 0 : m[1] === '_2' ? 2 : 1 };
  m = new RegExp(`^face_${DIR}$`).exec(raw);
  if (m) return { kind: 'face', direction: m[1] as Direction };
  if (raw === 'face_player') return { kind: 'face_player' };
  if (raw === 'face_original_direction') return { kind: 'face_original' };
  m = /^delay_(\d+)$/.exec(raw);
  if (m) return { kind: 'delay', frames: Number(m[1]) };
  if (raw === 'emote_exclamation_mark') return { kind: 'emote', emote: 'exclamation' };
  if (raw === 'emote_question_mark') return { kind: 'emote', emote: 'question' };
  if (raw === 'emote_heart') return { kind: 'emote', emote: 'heart' };
  if (raw === 'set_invisible') return { kind: 'visibility', visible: false };
  if (raw === 'set_visible') return { kind: 'visibility', visible: true };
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
