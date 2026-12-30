import type { BattleAnim, BattleStat } from '@pokejs/core';
import type { AnimLaunch } from './AnimMachine';

/** Cada animación general del combate, en las tablas del original (B_ANIM_* y B_ANIM_STATUS_*). */
export const GENERAL_ANIMS: Readonly<Record<BattleAnim, readonly (readonly [AnimLaunch['kind'], string])[]>> = {
  z_move: [['general', 'zmove_activate']],
  sleep: [['status', 'slp']], freeze: [['status', 'frz']], paralysis: [['status', 'prz']], poison: [['status', 'psn']], burn: [['status', 'brn']], frostbite: [['status', 'frb']],
  confusion: [['status', 'confusion']], infatuation: [['status', 'infatuation']], nightmare: [['status', 'nightmare']], curse: [['status', 'cursed']],
  leech_seed: [['general', 'leech_seed_drain']], trapped: [['general', 'turn_trap']], ingrain: [['general', 'ingrain_heal']], aqua_ring: [['general', 'aqua_ring_heal']], wish: [['general', 'wish_heal']],
  simple_heal: [['general', 'simple_heal']], held_item: [['general', 'held_item_effect']], held_berry: [['general', 'held_item_berry']], item_steal: [['general', 'item_steal']], item_knockoff: [['general', 'item_knockoff']],
  snatch: [['general', 'snatch_move']], focus_punch: [['general', 'focus_punch_setup']], shell_trap: [['general', 'shell_trap_setup']], beak_blast: [['general', 'beak_blast_setup']],
  salt_cure: [['general', 'salt_cure_damage']], syrup_bomb: [['general', 'syrup_bomb_speed_drop']], protected: [['general', 'protected_itself']], hung_on: [['general', 'hanged_on']], affection: [['general', 'affection_hanged_on']],
  mon_scared: [['general', 'mon_scared']], ghost_get_out: [['general', 'ghost_get_out']],
  safari_watching: [['general', 'safari_reaction']], safari_angry: [['general', 'safari_reaction']], safari_eating: [['general', 'safari_reaction']],
  smoke_ball: [['general', 'smokeball_escape']],
  rain: [['general', 'rain_continues']], sun: [['general', 'sun_continues']], sandstorm: [['general', 'sandstorm_continues']], hail: [['general', 'hail_continues']], snow: [['general', 'snow_continues']], strong_winds: [['general', 'strong_winds']],
  trick_room: [['general', 'trick_room']], magic_room: [['general', 'magic_room']], wonder_room: [['general', 'wonder_room']], tailwind: [['general', 'tailwind']],
  rainbow: [['general', 'rainbow']], sea_of_fire: [['general', 'sea_of_fire']], swamp: [['general', 'swamp']], totem_flare: [['general', 'totem_flare']],
};

/** gBattleCommunication[MULTISTRING_CHOOSER] de la reacción en la Zona Safari (B_MSG_MON_*). */
export const SAFARI_REACTIONS: Readonly<Partial<Record<BattleAnim, number>>> = { safari_watching: 0, safari_angry: 1, safari_eating: 2 };

/** Las generales que esconden los recuadros de PS (LaunchBattleAnimation). */
export const HIDES_HEALTHBOXES: ReadonlySet<string> = new Set([
  'turn_trap', 'leech_seed_drain', 'mon_hit', 'snatch_move', 'wish_heal', 'mega_evolution', 'primal_reversion', 'power_construct', 'ultra_burst', 'gulp_missile', 'rainbow', 'sea_of_fire', 'swamp', 'tera_charge',
]);

const STAT: Readonly<Record<BattleStat, string>> = { attack: 'atk', defense: 'def', speed: 'speed', spAttack: 'spatk', spDefense: 'spdef', accuracy: 'acc', evasion: 'evasion' };

/** El argumento de B_ANIM_STATS_CHANGE: qué característica y cuánto cambia. */
export const statChangeArg = (stats: Readonly<Record<string, number>>, stat: BattleStat, delta: number): number => {
  const base = stats[`anim_${delta > 0 ? 'plus' : 'minus'}${Math.abs(delta) > 1 ? 2 : 1}`] ?? 0;
  return base + (stats[STAT[stat]] ?? 0);
};
