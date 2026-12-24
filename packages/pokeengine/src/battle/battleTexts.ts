import { text as tr, type BattleStat, type MajorStatusKind, type PokemonType, type Weather } from '@pokejs/core';

/**
 * Textos de combate (CLAUDE.md, sección 6): están en text/battle-en.json por clave (`battle.<clave>` coincide con
 * battle.message del BattleEngine), con la redacción del original (battle_message.c de pokeemerald-expansion).
 * Aquí solo se elige la clave y se rellenan los nombres: `{Pokemon}` es el nombre con su prefijo a principio de
 * frase ("The wild POOCHYENA") y `{pokemon}` en mitad de frase ("the wild POOCHYENA").
 */
type Params = Readonly<Record<string, string | number>>;

/** Tipo de combate, para el prefijo del Pokémon rival ("The wild" o "The opposing"). */
export type BattleKindForText = 'wild' | 'trainer';

/** El nombre de una característica. */
export const statName = (stat: BattleStat): string => tr(`battle.stat.${stat}`);

/** Nombre con su prefijo: el del jugador va tal cual; el rival, "The wild X" / "The opposing X". */
export const prefixedName = (name: string, side: string, kind: BattleKindForText, midSentence: boolean): string => {
  if (side === 'player') return name;
  const key = kind === 'wild' ? 'battle.prefix_wild' : 'battle.prefix_opposing';
  return tr(midSentence ? `${key}_lower` : key, { name });
};

/** Los nombres del texto, con «salvaje» o «enemigo» delante si toca. */
const nameVars = (params: Params, kind: BattleKindForText): Record<string, string | number> => {
  const name = String(params['pokemon'] ?? '');
  const side = String(params['side'] ?? 'player');
  const vars: Record<string, string | number> = { ...params };
  vars['Pokemon'] = params['side'] !== undefined ? prefixedName(name, side, kind, false) : name;
  vars['pokemon'] = params['side'] !== undefined ? prefixedName(name, side, kind, true) : name;
  if (params['stat'] !== undefined) vars['stat'] = statName(params['stat'] as BattleStat);
  vars['trainerFull'] = [params['trainerClass'], params['trainer']].filter(Boolean).join(' ');
  vars['trainerFull2'] = [params['trainerClass2'], params['trainer2']].filter(Boolean).join(' ');
  return vars;
};

/**
 * Variables de los textos del original (STRINGID_*): el Pokémon de cada papel con su prefijo ("The opposing X" a
 * principio de frase, "the opposing X" en medio con el 2 final), el objeto, los búferes y el movimiento. El original
 * va cambiando de papel en sus textos (el objetivo es DEF, EFF o SCR según la versión): si falta el que pide el texto,
 * vale el más parecido de los que haya dado el motor.
 */
const ROLE_FALLBACK = { atk: ['scr', 'eff', 'def'], def: ['eff', 'scr', 'atk'], scr: ['eff', 'def', 'atk'], eff: ['def', 'scr', 'atk'] } as const;

/** Las variables con los nombres que usan los textos del original (B_ATK_NAME…). */
const stringIdVars = (params: Params, kind: BattleKindForText): Record<string, string | number> => {
  const vars: Record<string, string | number> = {};
  for (const role of ['atk', 'def', 'scr', 'eff'] as const) {
    const from = [role, ...ROLE_FALLBACK[role]].find((r) => params[r] !== undefined) ?? role;
    const name = String(params[from] ?? '');
    const side = String(params[`${from}Side`] ?? 'player');
    const upper = role.toUpperCase();
    vars[`B_${upper}_NAME_WITH_PREFIX`] = prefixedName(name, side, kind, false);
    vars[`B_${upper}_NAME_WITH_PREFIX2`] = prefixedName(name, side, kind, true);
    // Bando de cada papel (B_TXT_ATK_TEAM1…): "Your"/"The opposing" a principio de frase y "your"/"the opposing" en medio.
    const mine = side === 'player';
    vars[`B_${upper}_TEAM1`] = tr(mine ? 'battle_message.sText_Your1' : 'battle_message.sText_Opposing1');
    vars[`B_${upper}_TEAM2`] = tr(mine ? 'battle_message.sText_Your2' : 'battle_message.sText_Opposing2');
    vars[`B_${upper}_ABILITY`] = String(params[`${role}Ability`] ?? params[`${from}Ability`] ?? '');
  }
  vars['B_ATK_PARTNER_NAME'] = String(params['atkPartner'] ?? '');
  vars['B_LAST_ITEM'] = String(params['item'] ?? '');
  // Zona Safari: el jugador y el salvaje (STRINGID_CREPTCLOSER, STRINGID_THREWPOKEBLOCKATPKMN…).
  vars['B_PLAYER_NAME'] = String(params['playerName'] ?? '');
  vars['B_OPPONENT_MON1_NAME'] = String(params['opponentMon'] ?? '');
  // Arena Batalla: el Pokémon del jugador y el entrenador rival (los textos del árbitro).
  vars['B_PLAYER_MON1_NAME'] = String(params['playerMon'] ?? '');
  vars['B_TRAINER1_NAME'] = String(params['trainer1'] ?? '');
  // El nombre de un tipo (PREPARE_TYPE_BUFFER) lo pone el idioma.
  vars['B_BUFF1'] = params['buffType'] !== undefined ? tr(`type.${params['buffType']}`) : String(params['buff1'] ?? '');
  vars['B_BUFF2'] = String(params['buff2'] ?? '');
  vars['B_CURRENT_MOVE'] = String(params['move'] ?? '');
  // Entrenador del atacante ("Youngster Calvin"), para STRINGID_TRAINER1USEDITEM y similares.
  vars['B_ATK_TRAINER_NAME_WITH_CLASS'] = String(params['atkTrainer'] ?? '');
  vars['B_ATK_TRAINER_NAME'] = String(params['atkTrainer'] ?? '');
  return vars;
};

/** El texto de un mensaje del combate con todo puesto. */
export const battleMessage = (key: string, params: Params, kind: BattleKindForText = 'wild'): string => {
  if (key === 'trainer_defeat_text') return String(params['text'] ?? '');
  // STRINGID_* y los que cada juego saca de battle_message.c por su nombre.
  if (key.startsWith('STRINGID_') || key.includes('.sText_')) return tr(key, stringIdVars(params, kind));
  return tr(`battle.${key}`, nameVars(params, kind));
};

/** "The Kee Berry boosted Ludicolo's Defense!" (STRINGID_USINGITEMSTATOFPKMNROSE). */
export const itemStatRoseText = (item: string, name: string, side: string, stat: BattleStat, kind: BattleKindForText): string =>
  tr('STRINGID_USINGITEMSTATOFPKMNROSE', { ...stringIdVars({ scr: name, scrSide: side, item }, kind), B_BUFF1: statName(stat) });

export const STATUS_LABEL: Readonly<Record<MajorStatusKind, string>> = new Proxy({} as Record<MajorStatusKind, string>, {
  get: (_t, kind: string) => (kind === 'none' ? '' : tr(`battle.status_label.${kind}`)),
});

export const STATUS_COLOR: Readonly<Record<MajorStatusKind, number>> = {
  none: 0x000000,
  sleep: 0x8a8a8a,
  poison: 0xa040a0,
  toxic: 0x7a207a,
  burn: 0xe05030,
  freeze: 0x60b0e0,
  frostbite: 0x60b0e0,
  paralysis: 0xd0b020,
};

/** "¡X fell asleep!"… (nombre ya con prefijo). */
export const statusAppliedText = (name: string, status: MajorStatusKind): string => tr(`battle.status_applied.${status}`, { Pokemon: name });

/** "X's Attack rose!" / "…sharply rose" / "…harshly fell"… (nombre ya con prefijo). */
export const statChangeText = (name: string, stat: BattleStat, delta: number): string => {
  const size = Math.abs(delta) >= 3 ? 3 : Math.abs(delta);
  return tr(`battle.stat_${delta > 0 ? 'rose' : 'fell'}_${size}`, { Pokemon: name, stat: statName(stat) });
};

export const WEATHER_TEXT: Readonly<Record<Weather, string>> = new Proxy({} as Record<Weather, string>, {
  get: (_t, weather: string) => tr(`battle.weather.${weather}`),
});

export const TYPE_COLOR: Readonly<Record<PokemonType, number>> = {
  normal: 0xa8a878, fighting: 0xc03028, flying: 0xa890f0, poison: 0xa040a0, ground: 0xe0c068, rock: 0xb8a038,
  bug: 0xa8b820, ghost: 0x705898, steel: 0xb8b8d0, fire: 0xf08030, water: 0x6890f0, grass: 0x78c850,
  electric: 0xf8d030, psychic: 0xf85888, ice: 0x98d8d8, dragon: 0x7038f8, dark: 0x705848, fairy: 0xee99ac,
  stellar: 0x40b5a5, mystery: 0x68a090,
};

export const TYPE_LABEL: Readonly<Record<PokemonType, string>> = new Proxy({} as Record<PokemonType, string>, {
  get: (_t, type: string) => tr(`type.${type}`),
});
