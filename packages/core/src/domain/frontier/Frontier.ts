import type { GameConfig } from '../config/GameConfig';
import type { PokemonData } from '../pokemon/PokemonInstance';

type FrontierConfig = NonNullable<GameConfig['frontier']>;

/**
 * Lo común del Frente Batalla (frontier_util.c): el reto en curso, el modo de nivel, el equipo elegido, las rachas y
 * récords de cada instalación, los Puntos de Batalla y los bits de los Ases.
 */
export interface FrontierState {
  /** CHALLENGE_STATUS_* del reto (0: ninguno). */
  readonly challengeStatus: number;
  /** FRONTIER_LVL_50 (0) o FRONTIER_LVL_OPEN (1). */
  readonly lvlMode: number;
  readonly challengePaused: boolean;
  readonly disableRecordBattle: boolean;
  /** selectedPartyMons: el puesto (1…) en el equipo de cada Pokémon elegido. */
  readonly selectedPartyMons: readonly number[];
  /** curChallengeBattleNum: combate, sala (Pike) o piso (Pirámide) del reto. */
  readonly battleNum: number;
  /** trainerIds: los entrenadores ya vencidos en el reto (para no repetirlos). */
  readonly trainerIds: readonly string[];
  /** Rachas de ahora y récords: "instalación:modo:nivel" (las que no van por modo, con modo 0). */
  readonly streaks: Readonly<Record<string, number>>;
  readonly records: Readonly<Record<string, number>>;
  readonly battledBrainFlags: number;
  readonly battlePoints: number;
  readonly cardBattlePoints: number;
  /** El equipo entero mientras se lucha con los elegidos (SavePlayerParty / LoadPlayerParty). */
  readonly savedParty?: readonly PokemonData[] | null;
  /** Lo propio de cada instalación (premios, Fábrica, Pirámide, Pike…). */
  readonly extra?: Readonly<Record<string, unknown>>;
}

export const EMPTY_FRONTIER: FrontierState = {
  challengeStatus: 0, lvlMode: 0, challengePaused: false, disableRecordBattle: false, selectedPartyMons: [], battleNum: 0,
  trainerIds: [], streaks: {}, records: {}, battledBrainFlags: 0, battlePoints: 0, cardBattlePoints: 0,
};

/** Las instalaciones cuyas rachas van por modo de combate (individual, doble…). */
const PER_MODE = new Set(['tower', 'dome', 'palace', 'factory']);

/** La clave de racha de una instalación en un modo y nivel. */
export const streakKey = (config: FrontierConfig, facility: number, mode: number, lvlMode: number): string => {
  const name = config.facilities?.[facility] ?? String(facility);
  return `${name}:${PER_MODE.has(name) ? mode : 0}:${lvlMode}`;
};

/** GetCurrentFacilityWinStreak. */
export const currentStreak = (state: FrontierState, config: FrontierConfig, facility: number, mode: number): number =>
  state.streaks[streakKey(config, facility, mode, state.lvlMode)] ?? 0;

/** IncrementWinStreak (y el récord, si se supera). */
export const incrementStreak = (state: FrontierState, config: FrontierConfig, facility: number, mode: number): FrontierState => {
  const key = streakKey(config, facility, mode, state.lvlMode);
  const value = Math.min(config.maxStreak ?? 9999, (state.streaks[key] ?? 0) + 1);
  return { ...state, streaks: { ...state.streaks, [key]: value }, records: { ...state.records, [key]: Math.max(state.records[key] ?? 0, value) } };
};

/** GetPlayerSymbolCountForFacility: plata y oro. */
export const symbolCount = (config: FrontierConfig, facility: number, hasFlag: (flag: string) => boolean): number =>
  (config.symbolFlags?.[facility] ?? []).filter((f) => !!f && hasFlag(f)).length;

/**
 * GetFrontierBrainStatus: solo en individuales; sin los dos símbolos, el Ás sale cuando la racha (más su ajuste)
 * llega a la de su símbolo; con los dos, en la de plata, la de oro y cada tantas después.
 */
export const brainStatus = (config: FrontierConfig, facility: number, mode: number, streak: number, symbols: number): number => {
  const status = config.brainStatus ?? {};
  const brain = config.brains?.[facility];
  if (!brain || mode !== (config.modes?.['singles'] ?? 0)) return status['notReady'] ?? 0;
  const [silver = 0, gold = 0, every = 1, modifier = 0] = brain.streakAppearances;
  const s = streak + modifier;
  if (symbols < 2) return s === brain.streakAppearances[symbols] ? symbols + 1 : status['notReady'] ?? 0;
  if (s === silver) return status['streak'] ?? 3;
  if (s === gold) return status['streakLong'] ?? 4;
  if (s > gold && every > 0 && (s - gold) % every === 0) return status['streakLong'] ?? 4;
  return status['notReady'] ?? 0;
};

/**
 * GetFronterBrainSymbol: el equipo del Ás (0 plata, 1 oro): el de los símbolos que tenga y, con los dos, el de plata
 * en su racha de plata y el de oro en la de oro y cada tantas después.
 */
export const brainSymbol = (config: FrontierConfig, facility: number, streak: number, symbols: number): number => {
  const brain = config.brains?.[facility];
  if (symbols < 2 || !brain) return Math.min(1, symbols);
  const [silver = 0, gold = 0, every = 1, modifier = 0] = brain.streakAppearances;
  const s = streak + modifier;
  if (s === silver) return 0;
  if (s === gold) return 1;
  if (s > gold && every > 0 && (s - gold) % every === 0) return 1;
  return 2;
};

/**
 * GiveBattlePoints: los PB del desafío (la racha entre los combates por desafío, o las salas del Pike; el Domo cuenta
 * torneos), +10 si era el Ás; hasta el máximo.
 */
export const battlePointsFor = (config: FrontierConfig, facility: number, mode: number, streak: number, brain: boolean): number => {
  const name = config.facilities?.[facility] ?? '';
  const per = name === 'dome' ? 1 : name === 'pike' ? config.pikeRooms ?? 14 : config.stagesPerChallenge ?? 7;
  let challenge = Math.floor(streak / per);
  if (challenge !== 0) challenge--;
  const awards = config.bpAwards?.[facility]?.[PER_MODE.has(name) ? mode : 0] ?? [];
  challenge = Math.min(challenge, Math.max(0, awards.length - 1));
  return (awards[challenge] ?? 0) + (brain ? 10 : 0);
};

/** Cuántos Pokémon se eligen (CheckPartyIneligibility): 3 individuales, 2 múltiples, 4 dobles de la Torre. */
export const partySizeFor = (config: FrontierConfig, facility: number, mode: number): number => {
  const sizes = config.partySizes ?? { singles: 3, doubles: 4, multis: 2 };
  const modes = config.modes ?? {};
  if (mode === modes['multis'] || mode === modes['linkMultis']) return sizes.multis;
  if (mode === modes['doubles'] && config.facilities?.[facility] === 'tower') return sizes.doubles;
  return sizes.singles;
};

/**
 * AppendIfValid: ni huevos, ni prohibidos, ni de más de nivel 50 en el modo 50, ni especies u objetos repetidos (en la
 * Pirámide, además, sin objeto). Devuelve los puestos válidos (sin repetir) en el orden del original.
 */
export const eligibleMons = (
  party: readonly PokemonData[],
  lvlMode: number,
  maxLevel50: number,
  banned: (speciesId: string) => boolean,
  noItems: boolean,
): number[] => {
  const species: string[] = [];
  const items: string[] = [];
  const out: number[] = [];
  party.forEach((mon, i) => {
    if (mon.isEgg || banned(String(mon.speciesId))) return;
    if (lvlMode === 0 && mon.level > maxLevel50) return;
    if (noItems && mon.heldItemId) return;
    if (species.includes(String(mon.speciesId))) return;
    if (mon.heldItemId && items.includes(String(mon.heldItemId))) return;
    species.push(String(mon.speciesId));
    items.push(String(mon.heldItemId ?? ''));
    out.push(i);
  });
  return out;
};

/** Un Pokémon del Frente (struct TrainerMon de frontier.json). */
export interface FrontierMonData {
  readonly index: number;
  readonly speciesId: string;
  readonly heldItemId?: string;
  readonly moves: readonly string[];
  readonly evs: Readonly<Record<string, number>>;
  readonly nature: string;
  readonly ball: string;
}

/** Un entrenador del Frente o de una Carpa (frontier.json). */
export interface FrontierTrainerData {
  readonly id: string;
  readonly index: number;
  readonly facilityClass?: string;
  readonly trainerClass: string;
  readonly name: string;
  readonly gender: 'male' | 'female';
  readonly sprite: string;
  readonly graphicsId: string;
  readonly graphicsNum: number;
  readonly battleMusic: string;
  readonly speech: { readonly before: readonly number[]; readonly win: readonly number[]; readonly lose: readonly number[] };
  readonly monSet: readonly string[];
  /** Lo que dice en mitad del combate. */
  readonly slides?: import('../trainer/TrainerSlides').TrainerSlides;
}

export interface FrontierRosterData {
  readonly trainers: readonly FrontierTrainerData[];
  readonly mons: Readonly<Record<string, FrontierMonData>>;
}

/** Un Pokémon de un Ás (sFrontierBrainsMons). */
export interface FrontierBrainMonData {
  readonly speciesId: string;
  readonly heldItemId?: string;
  readonly fixedIv: number;
  readonly nature: string;
  readonly evs: Readonly<Record<string, number>>;
  readonly moves: readonly string[];
}

export interface FrontierData {
  readonly rosters: Readonly<Record<string, FrontierRosterData>>;
  /** Por instalación, [plata, oro]: los tres Pokémon del Ás. */
  readonly brainMons?: readonly (readonly (readonly FrontierBrainMonData[])[])[];
}

/**
 * GetRandomScaledFrontierTrainerId: hasta el desafío 7, un entrenador del rango del desafío (el último combate de cada
 * uno, del rango difícil); después, siempre del último.
 */
export const randomScaledTrainer = (config: FrontierConfig, challengeNum: number, battleNum: number, roll: (n: number) => number): number => {
  const stages = config.stagesPerChallenge ?? 7;
  const ranges = config.trainerRanges ?? [];
  const range = challengeNum <= 7
    ? (battleNum === stages - 1 ? config.trainerRangesHard ?? ranges : ranges)[challengeNum]
    : ranges[7];
  const [first = 0, last = 0] = range ?? [0, 0];
  return first + roll(last - first + 1);
};

/** GetFrontierTrainerFixedIvs. */
export const fixedIvFor = (config: FrontierConfig, trainerIndex: number): number =>
  (config.fixedIvs ?? []).find((t) => trainerIndex <= t.upTo)?.iv ?? 31;

/**
 * GetFrontierEnemyMonLevel: 50, o en el modo abierto el más alto del equipo (al menos 60); en las Carpas
 * (SetTentPtrsGetLevel), el más alto del equipo (al menos 30).
 */
export const frontierEnemyLevel = (config: FrontierConfig, lvlMode: number, party: readonly PokemonData[]): number => {
  const highest = Math.max(0, ...party.filter((m) => !m.isEgg).map((m) => m.level));
  if (config.tents && lvlMode === config.tents.lvlMode) return Math.max(config.tents.minLevel, highest);
  return lvlMode === 0 ? config.maxLevel50 ?? 50 : Math.max(config.minLevelOpen ?? 60, highest);
};

/** La lista de entrenadores de la instalación de ahora: la del Frente o, en las Carpas, la de su Carpa. */
export const rosterFor = (config: FrontierConfig, facility: number, lvlMode: number): string => {
  const name = config.facilities?.[facility] ?? '';
  return config.tents && lvlMode === config.tents.lvlMode ? config.tents.rosters[name] ?? 'frontier' : 'frontier';
};

/**
 * FillTrainerParty: Pokémon al azar de su lista hasta tener `count`, sin especies ni objetos repetidos; los de nivel
 * alto (más allá de FRONTIER_MONS_HIGH_TIER) solo en el modo abierto.
 */
export const pickFrontierMons = (
  config: FrontierConfig,
  monSet: readonly string[],
  mons: Readonly<Record<string, FrontierMonData>>,
  count: number,
  level: number,
  roll: (n: number) => number,
): FrontierMonData[] => {
  const pool = monSet.map((k) => mons[k]).filter((m): m is FrontierMonData => !!m);
  const out: FrontierMonData[] = [];
  const highTier = config.highTierIndex ?? 849;
  if (pool.length === 0) return out;
  for (let guard = 0; out.length < count && guard < 10_000; guard++) {
    const mon = pool[roll(pool.length)];
    if (!mon) continue;
    if (level === (config.maxLevel50 ?? 50) && mon.index > highTier) continue;
    if (out.some((m) => m.speciesId === mon.speciesId)) continue;
    if (mon.heldItemId && out.some((m) => m.heldItemId === mon.heldItemId)) continue;
    out.push(mon);
  }
  return out;
};
