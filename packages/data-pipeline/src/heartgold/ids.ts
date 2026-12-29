/**
 * Los nombres de HeartGold pasados a los del catálogo del motor (el de expansion): objetos, Pokémon y movimientos.
 */
import type { HeartGoldSource } from './source';

/** Objetos que en expansion se llaman de otra forma. */
const ITEMS: Readonly<Record<string, string>> = {
  parlyz_heal: 'paralyze_heal', energypowder: 'energy_powder', guard_spec_: 'guard_spec', x_special: 'x_sp_atk', x_sp__def: 'x_sp_def', thunderstone: 'thunder_stone',
  tinymushroom: 'tiny_mushroom', brightpowder: 'bright_powder', exp__share: 'exp_share', silverpowder: 'silver_powder', deepseatooth: 'deep_sea_tooth', deepseascale: 'deep_sea_scale',
  blackglasses: 'black_glasses', nevermeltice: 'never_melt_ice', twistedspoon: 'twisted_spoon', stick: 'leek', vs__seeker: 'vs_seeker', s_s__ticket: 'ss_ticket',
  dowsing_mchn: 'dowsing_machine', vs__recorder: 'vs_recorder', secretpotion: 'secret_potion', slowpoketail: 'slowpoke_tail', squirtbottle: 'squirt_bottle', ragecandybar: 'rage_candy_bar',
  ylw_apricorn: 'yellow_apricorn', blu_apricorn: 'blue_apricorn', grn_apricorn: 'green_apricorn', pnk_apricorn: 'pink_apricorn', wht_apricorn: 'white_apricorn', blk_apricorn: 'black_apricorn',
};

/** Pokémon que en expansion se llaman de otra forma. */
const SPECIES: Readonly<Record<string, string>> = { deoxys_atk: 'deoxys_attack', deoxys_def: 'deoxys_defense', deoxys_spd: 'deoxys_speed', pichu_spiky: 'pichu' };

/** Movimientos que en expansion se llaman de otra forma. */
const MOVES: Readonly<Record<string, string>> = {
  vice_grip: 'vise_grip', smoke_screen: 'smokescreen', selfdestruct: 'self_destruct', softboiled: 'soft_boiled', hi_jump_kick: 'high_jump_kick', faint_attack: 'feint_attack', smelling_salt: 'smelling_salts',
};

/** El nombre del motor de un Pokémon (`SPECIES_PIDGEY` → `pidgey`). */
export const speciesId = (constant: string): string => {
  const id = constant.replace(/^SPECIES_/, '').toLowerCase();
  return SPECIES[id] ?? id;
};

/** El nombre del motor de un movimiento (`MOVE_CUT` → `cut`). */
export const moveId = (constant: string): string => {
  const id = constant.replace(/^MOVE_/, '').toLowerCase();
  return MOVES[id] ?? id;
};

/** Los movimientos de las MT y MO, por su nombre en HeartGold (`TM51`, `HM03`…), de `sTMHMMoves` (src/item.c). */
export const readMachines = (source: HeartGoldSource): ReadonlyMap<string, string> => {
  const table = /sTMHMMoves\[\] = \{([^}]*)\}/.exec(source.text('src/item.c'))?.[1] ?? '';
  const two = (n: number): string => String(n).padStart(2, '0');
  return new Map([...table.matchAll(/MOVE_\w+/g)].map((m, i) => [i < 92 ? `TM${two(i + 1)}` : `HM${two(i - 91)}`, moveId(m[0])]));
};

/** El nombre del motor de un objeto; las MT y MO se llaman por el movimiento que enseñan (`ITEM_TM51` → `tm_roost`). */
export const itemId = (constant: string, machines: ReadonlyMap<string, string>): string => {
  const name = constant.replace(/^ITEM_/, '');
  const move = machines.get(name);
  if (move) return `${name.slice(0, 2).toLowerCase()}_${move}`;
  return ITEMS[name.toLowerCase()] ?? name.toLowerCase();
};

/** Los nombres de las clases de entrenador. */
export const CLASS_NAME_BANK = '0730';

/** Los trajes que se pone, por cómo los llaman los guiones (`PLAYER_TRANSITION_*`): el de los malos y el del Pokéathlon. */
export const OUTFITS = {
  ROCKET: { flag: 'FLAG_SYS_ROCKET_COSTUME', state: 3, male: 'rhero', female: 'rheroine' },
  POKEATHLON: { flag: 'FLAG_ATHLETE_OUTFIT', state: 6, male: 'pkthhero', female: 'pkthheroine' },
} as const;
