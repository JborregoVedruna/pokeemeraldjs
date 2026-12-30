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

/** Los dibujos de quien juega al dejar sus Poké Balls en un mostrador y al recogerlas. */
export const PLAYER_HANDING = { male: 'banzaihero', female: 'banzaiheroine' } as const;

/** Los efectos de guion de las dos máquinas donde se ponen las Poké Balls: la de los Centros Pokémon y la del Salón de la Fama. */
export const [HEAL_EFFECT, HALL_EFFECT] = ['FLDEFF_POKECENTER_HEAL', 'FLDEFF_HALL_OF_FAME_RECORD_FRLG'] as const;

/** Los trajes que se pone, por cómo los llaman los guiones (`PLAYER_TRANSITION_*`): el de los malos y el del Pokéathlon. */
export const OUTFITS = {
  ROCKET: { flag: 'FLAG_SYS_ROCKET_COSTUME', state: 3, male: 'rhero', female: 'rheroine', handing: { male: 'rbanzaihero', female: 'rbanzaiine' } },
  POKEATHLON: { flag: 'FLAG_ATHLETE_OUTFIT', state: 6, male: 'pkthhero', female: 'pkthheroine', handing: PLAYER_HANDING },
} as const;

/** Las variables que dicen dónde está cada mecanismo de los gimnasios: se vuelven a poner como al principio cada vez que se entra. */
export const MACHINE_VARS = {
  /** El ascensor de Pegaso. */
  lift: 'VAR_MACHINE_LIFT',
  /** Las paradas de las cuatro arañas de Azalea, y sus dos interruptores (0 a 3). */
  spiders: ['VAR_MACHINE_SPIDER_1', 'VAR_MACHINE_SPIDER_2', 'VAR_MACHINE_SPIDER_3', 'VAR_MACHINE_SPIDER_4'],
  webs: 'VAR_MACHINE_WEBS',
  /** Las plataformas de Endrino. */
  platforms: ['VAR_MACHINE_PLATFORM_1', 'VAR_MACHINE_PLATFORM_2', 'VAR_MACHINE_PLATFORM_3'],
  /** La manivela y la cascada de Cianosa. */
  winch: 'VAR_MACHINE_WINCH',
  falls: 'VAR_MACHINE_FALLS',
  /** Las verjas de Carmín, y en qué cubos están sus interruptores. */
  gates: ['VAR_MACHINE_GATE_1', 'VAR_MACHINE_GATE_2'],
  /** Siempre 0: los botones de las plataformas funcionan siempre. */
  always: 'VAR_MACHINE_BUTTON',
  cans: ['VAR_MACHINE_CAN_1', 'VAR_MACHINE_CAN_2'],
} as const;
/** El guion que echa a andar la máquina de la casilla del jugador. */
export const RIDE_SCRIPT = 'Script_RideMachine';
