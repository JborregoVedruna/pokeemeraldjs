import type { BattleStat, MajorStatusKind, PokemonType, Weather } from '@pokejs/core';

/** Textos de combate en español. Las claves coinciden con battle.message del BattleEngine. */
type Params = Readonly<Record<string, string | number>>;

const STAT_NAMES: Readonly<Record<BattleStat, string>> = {
  attack: 'el Ataque',
  defense: 'la Defensa',
  speed: 'la Velocidad',
  spAttack: 'el Ataque Especial',
  spDefense: 'la Defensa Especial',
  accuracy: 'la Precisión',
  evasion: 'la Evasión',
};

export const statName = (stat: BattleStat): string => STAT_NAMES[stat];

const MESSAGES: Readonly<Record<string, (p: Params) => string>> = {
  wild_appeared: (p) => `¡Un ${p['pokemon']} salvaje!`,
  trainer_challenge: (p) => `¡${[p['trainerClass'], p['trainer']].filter(Boolean).join(' ')} te desafía!`,
  trainer_defeated: (p) => `¡Has vencido a ${[p['trainerClass'], p['trainer']].filter(Boolean).join(' ')}!`,
  trainer_defeat_text: (p) => String(p['text'] ?? ''),
  money_won: (p) => `¡${p['player']} ha ganado ${p['amount']} ₽ por la victoria!`,
  whited_out: (p) => `¡A ${p['player']} no le quedan Pokémon que puedan luchar! ${p['player']} ha perdido ${p['amount']} ₽ y se ha desmayado…`,
  trainer_sent_out: (p) => `¡${p['trainer']} sacó a ${p['pokemon']}!`,
  critical_hit: () => '¡Un golpe crítico!',
  super_effective: () => '¡Es súper eficaz!',
  not_very_effective: () => 'No es muy eficaz...',
  doesnt_affect: (p) => `No afecta a ${p['pokemon']}...`,
  one_hit_ko: () => '¡Fulminado de un golpe!',
  fainted: (p) => `¡${p['pokemon']} se debilitó!`,
  fast_asleep: (p) => `${p['pokemon']} está dormido como un tronco.`,
  woke_up: (p) => `¡${p['pokemon']} se despertó!`,
  frozen_solid: (p) => `¡${p['pokemon']} está congelado!`,
  thawed: (p) => `¡${p['pokemon']} se descongeló!`,
  fully_paralyzed: (p) => `¡${p['pokemon']} está paralizado! ¡No se puede mover!`,
  flinched: (p) => `¡${p['pokemon']} retrocedió!`,
  must_recharge: (p) => `${p['pokemon']} necesita recuperarse.`,
  protected: (p) => `¡${p['pokemon']} se ha protegido!`,
  protected_itself: (p) => `¡${p['pokemon']} se está protegiendo!`,
  no_target: () => 'Pero no había objetivo...',
  but_it_failed: () => '¡Pero falló!',
  already_has_status: (p) => `¡${p['pokemon']} ya tiene un problema de estado!`,
  hp_full: (p) => `¡Los PS de ${p['pokemon']} están al máximo!`,
  getting_pumped: (p) => `¡${p['pokemon']} se está preparando!`,
  hit_with_recoil: (p) => `¡${p['pokemon']} también se ha hecho daño!`,
  drained: (p) => `¡Ha absorbido la energía de ${p['pokemon']}!`,
  kept_going_and_crashed: (p) => `¡${p['pokemon']} siguió de largo y se estrelló!`,
  stat_wont_go_higher: (p) => `¡${capitalize(statName(p['stat'] as BattleStat))} de ${p['pokemon']} no puede subir más!`,
  stat_wont_go_lower: (p) => `¡${capitalize(statName(p['stat'] as BattleStat))} de ${p['pokemon']} no puede bajar más!`,
  stats_protected: (p) => `¡Las características de ${p['pokemon']} no bajan!`,
  buffeted_by_sandstorm: (p) => `¡La tormenta de arena zarandea a ${p['pokemon']}!`,
  pelted_by_hail: (p) => `¡El granizo golpea a ${p['pokemon']}!`,
  hurt_by_burn: (p) => `¡${p['pokemon']} se resiente de las quemaduras!`,
  hurt_by_frostbite: (p) => `¡${p['pokemon']} se resiente de la congelación!`,
  hurt_by_poison: (p) => `¡El veneno resta PS a ${p['pokemon']}!`,
  got_away_safely: () => '¡Escapaste sin problemas!',
  cant_escape: () => '¡No has podido escapar!',
  gotcha: (p) => `¡Ya está! ¡${p['pokemon']} atrapado!`,
  broke_free: () => '¡Oh, no! ¡El Pokémon se ha escapado!',
  almost_had_it: () => '¡Vaya! ¡Parecía que lo habías atrapado!',
  learned_move: (p) => `¡${p['pokemon']} aprendió ${p['move']}!`,
  item_no_effect: () => 'No tendría ningún efecto.',
  move_not_implemented: () => '(Este movimiento todavía no tiene efecto en pokejs.)',
};

export const battleMessage = (key: string, params: Params): string => MESSAGES[key]?.(params) ?? key;

export const STATUS_LABEL: Readonly<Record<MajorStatusKind, string>> = {
  none: '',
  sleep: 'DOR',
  poison: 'ENV',
  toxic: 'ENV',
  burn: 'QUE',
  freeze: 'CON',
  frostbite: 'HEL',
  paralysis: 'PAR',
};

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

const STATUS_APPLIED: Readonly<Record<MajorStatusKind, string>> = {
  none: '',
  sleep: 'se ha dormido',
  poison: 'ha sido envenenado',
  toxic: 'ha sido gravemente envenenado',
  burn: 'se ha quemado',
  freeze: 'ha sido congelado',
  frostbite: 'tiene congelación',
  paralysis: 'está paralizado; quizá no pueda moverse',
};

export const statusAppliedText = (name: string, status: MajorStatusKind): string => `¡${name} ${STATUS_APPLIED[status]}!`;

export const statChangeText = (name: string, stat: BattleStat, delta: number): string => {
  const amount = Math.abs(delta) >= 3 ? ' muchísimo' : Math.abs(delta) === 2 ? ' mucho' : '';
  return `¡${capitalize(statName(stat))} de ${name} ${delta > 0 ? 'subió' : 'bajó'}${amount}!`;
};

export const WEATHER_TEXT: Readonly<Record<Weather, string>> = {
  none: 'El tiempo ha vuelto a la normalidad.',
  rain: '¡Ha empezado a llover!',
  sun: '¡El sol pega con fuerza!',
  sandstorm: '¡Se ha levantado una tormenta de arena!',
  hail: '¡Ha empezado a granizar!',
  snow: '¡Ha empezado a nevar!',
  fog: 'La niebla es densa...',
  heavy_rain: '¡Ha empezado a diluviar!',
  harsh_sun: '¡El sol abrasa!',
  strong_winds: '¡Sopla un viento misterioso!',
};

export const TYPE_COLOR: Readonly<Record<PokemonType, number>> = {
  normal: 0xa8a878, fighting: 0xc03028, flying: 0xa890f0, poison: 0xa040a0, ground: 0xe0c068, rock: 0xb8a038,
  bug: 0xa8b820, ghost: 0x705898, steel: 0xb8b8d0, fire: 0xf08030, water: 0x6890f0, grass: 0x78c850,
  electric: 0xf8d030, psychic: 0xf85888, ice: 0x98d8d8, dragon: 0x7038f8, dark: 0x705848, fairy: 0xee99ac,
  stellar: 0x40b5a5, mystery: 0x68a090,
};

export const TYPE_LABEL: Readonly<Record<PokemonType, string>> = {
  normal: 'NORMAL', fighting: 'LUCHA', flying: 'VOLADOR', poison: 'VENENO', ground: 'TIERRA', rock: 'ROCA',
  bug: 'BICHO', ghost: 'FANTASMA', steel: 'ACERO', fire: 'FUEGO', water: 'AGUA', grass: 'PLANTA',
  electric: 'ELÉCTRICO', psychic: 'PSÍQUICO', ice: 'HIELO', dragon: 'DRAGÓN', dark: 'SINIESTRO', fairy: 'HADA',
  stellar: 'ASTRAL', mystery: '???',
};

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
