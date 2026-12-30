/** Los pasos de los guiones de movimiento, con los nombres que lee el motor (`parseMovementStep`). */
import type { RawCommand } from './scriptSource';

const DIRECTIONS: Readonly<Record<string, string>> = { North: 'up', South: 'down', West: 'left', East: 'right' };

/** Cada familia de pasos, sin su dirección. El motor tiene cinco velocidades; las intermedias de DS van a la más cercana. */
const STEPS: Readonly<Record<string, string>> = {
  Face: 'face', WalkSlower: 'walk_slow', WalkSlow: 'walk_slow', WalkNormal: 'walk', WalkSlightlyFast: 'walk', WalkSlightlyFaster: 'walk_fast', WalkFast: 'walk_fast', WalkFaster: 'walk_faster',
  WalkFastest: 'walk_fastest', WalkEverSoSlightlyFast: 'walk', Run: 'player_run', WalkOnSpotSlower: 'walk_in_place_slow', WalkOnSpotSlow: 'walk_in_place_slow', WalkOnSpotNormal: 'walk_in_place', WalkOnSpotFast: 'walk_in_place_fast',
  WalkOnSpotFaster: 'walk_in_place_faster', WalkOnSpotFastest: 'walk_in_place_fastest', JumpOnSpotSlow: 'jump_in_place', JumpOnSpotFast: 'jump_in_place', JumpNearSlow: 'jump', JumpNearFast: 'jump',
  JumpNear: 'jump', JumpOnSpot: 'jump_in_place', JumpFar: 'jump_2', JumpFarther: 'jump_2',
};

const PLAIN: Readonly<Record<string, string>> = {
  LockDir: 'lock_facing_direction', UnlockDir: 'unlock_facing_direction', SetInvisible: 'set_invisible', SetVisible: 'set_visible', PauseAnimation: 'disable_anim', ResumeAnimation: 'restore_anim',
  EmoteExclamationMark: 'emote_exclamation_mark', EmoteExclamation2: 'emote_exclamation_mark', EmoteQuestionMark: 'emote_question_mark', NurseJoyBow: 'nurse_joy_bow', PlayerGive: 'player_hand_over', PlayerReceive: 'player_take_back', WarpOut: 'set_invisible', WarpIn: 'set_visible',
};

/** ¿Es una lista de pasos y no un guion? */
export const isMovement = (commands: readonly RawCommand[]): boolean => commands.some((c) => c.op === 'EndMovement');

/** Los pasos del motor de una lista del original. Los que no tienen equivalente no hacen nada. */
export const stepsOf = (commands: readonly RawCommand[], unknown: (op: string) => void): string[] => commands.flatMap(({ op, args }) => {
  if (op === 'EndMovement') return [];
  const times = Math.max(1, Number(args[0] ?? 1) || 1);
  const delay = /^Delay(\d+)$/.exec(op)?.[1];
  const m = /^(\w+?)(North|South|West|East)$/.exec(op);
  const family = m ? STEPS[m[1] ?? ''] : undefined;
  const step = delay ? `delay_${delay}` : family ? `${family}_${DIRECTIONS[m?.[2] ?? '']}` : PLAIN[op];
  if (!step) unknown(op);
  return step ? Array.from({ length: times }, () => step) : [];
});
