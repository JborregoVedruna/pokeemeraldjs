import type { PlayerState } from '../player/PlayerState';
import { matchCallFlag } from '../pokenav/MatchCall';
import { trainerFlag } from './Trainer';

/**
 * Revanchas de entrenadores (battle_setup.c: gRematchTable, trainerRematches; match_call.c). Cada fila de la tabla
 * son los equipos de un entrenador (el primero y los de sus revanchas) y el mapa donde está. Un entrenador
 * registrado en el MATCH CALL puede "querer revancha": entonces `trainerbattle_rematch` usa su siguiente equipo.
 */
export interface RematchConfig {
  /** Las flags que hacen avanzar los equipos del Buscapelea (GetGameProgressFlags) y los interiores en los que funciona. */
  readonly progressFlags?: readonly string[];
  readonly seekerMaps?: readonly string[];
  /** Filas de gRematchTable en orden (REMATCH_*): constantes TRAINER_* de cada equipo y el mapa. */
  readonly entries: readonly { readonly trainers: readonly string[]; readonly mapId: string; readonly mapSec: string | null }[];
  /** REMATCH_SPECIAL_TRAINER_START: desde aquí son entrenadores especiales (Wally, líderes, Alto Mando). */
  readonly specialStart: number;
  /** Medallas necesarias para que haya revanchas (OW_REMATCH_BADGE_COUNT). */
  readonly badgeCount: number;
  /** Pasos para que se vuelva a mirar quién quiere revancha (STEP_COUNTER_MAX). */
  readonly stepMax: number;
  /** Probabilidad (de 100, Random() % 100 <= chance - 1) de que un registrado quiera revancha al entrar en su mapa. */
  readonly chancePercent: number;
  /**
   * UpdateGymLeaderRematch (gym_leader_rematch.c): tras terminar el juego, cada `wildEvery` combates salvajes o
   * `trainerEvery` de entrenador, `Random() % 100 <= chance` de que un líder quiera revancha; los de la lista (con
   * Erico si ya está `afterFlag`) y hasta qué equipo.
   */
  readonly gymLeaders?: {
    readonly gameClearFlag: string;
    readonly chance: number;
    readonly afterFlag: string;
    readonly after: readonly string[];
    readonly afterMax: number;
    readonly before: readonly string[];
    readonly beforeMax: number;
    readonly wildEvery: number;
    readonly trainerEvery: number;
  };
}

/** Estado de las revanchas en la partida: qué fila quiere revancha (con el índice de su equipo) y el contador. */
export interface RematchState {
  /** trainerRematches: primer entrenador de la fila -> índice del equipo de la revancha (1..4). */
  readonly wants: Readonly<Record<string, number>>;
  /** trainerRematchStepCounter. */
  readonly steps: number;
  /** Con el Buscapelea: quién quiere otro combate y con qué equipo (0, el primero). Entonces no hay más revanchas que estas. */
  readonly seeking?: Readonly<Record<string, number>>;
}

export const EMPTY_REMATCH_STATE: RematchState = { wants: {}, steps: 0 };

/** Las revanchas de la partida; vacías si no hay ninguna. */
const stateOf = (player: PlayerState): RematchState => player.data.rematch ?? EMPTY_REMATCH_STATE;
/** Le guarda al jugador el estado de las revanchas. */
const withState = (player: PlayerState, state: RematchState): PlayerState => player.with({ rematch: state });

/** HasTrainerBeenFought: su flag de derrotado. */
const fought = (player: PlayerState, trainer: string): boolean => player.hasFlag(trainerFlag(trainer));

/** Fila de la tabla en la que está ese entrenador (TrainerIdToRematchTableId), o -1. */
export const rematchRowOf = (config: RematchConfig, trainer: string): number => config.entries.findIndex((e) => e.trainers.includes(trainer));

/** Fila cuyo primer entrenador es ese (FirstBattleTrainerIdToRematchTableId), o -1. */
export const rematchRowOfFirst = (config: RematchConfig, trainer: string): number => config.entries.findIndex((e) => e.trainers[0] === trainer);

/** SetRematchIdForTrainer: el primer equipo de revancha que aún no se ha vencido (o el último). */
const nextTier = (player: PlayerState, trainers: readonly string[]): number => {
  let i = 1;
  for (; i < trainers.length; i++) if (!fought(player, trainers[i] ?? '')) break;
  return i;
};

/** HasEnoughBadgesForRematch. */
const enoughBadges = (player: PlayerState, config: RematchConfig, badgeFlags: readonly string[]): boolean =>
  badgeFlags.filter((f) => player.hasFlag(f)).length >= config.badgeCount;

/** IncrementRematchStepCounter: con las medallas necesarias, cada paso suma (hasta el máximo). */
export const stepRematchCounter = (player: PlayerState, config: RematchConfig, badgeFlags: readonly string[]): PlayerState => {
  if (!enoughBadges(player, config, badgeFlags)) return player;
  const state = stateOf(player);
  if (state.steps >= config.stepMax) return player;
  return withState(player, { ...state, steps: state.steps + 1 });
};

/**
 * TryUpdateRandomTrainerRematches (al entrar en un mapa): con el contador al máximo, el primer registrado de ese mapa
 * que ya quiere revancha basta; si no, cada registrado tiene `chancePercent` de quererla. Si alguno la quiere, el
 * contador vuelve a 0.
 */
export const updateRandomRematches = (
  player: PlayerState,
  config: RematchConfig,
  badgeFlags: readonly string[],
  mapId: string,
  roll: () => number,
): PlayerState => {
  const state = stateOf(player);
  if (!enoughBadges(player, config, badgeFlags) || state.steps < config.stepMax) return player;
  for (let i = 0; i < config.specialStart; i++) {
    const entry = config.entries[i];
    const first = entry?.trainers[0];
    if (!entry || !first || entry.mapId !== mapId) continue;
    if (state.wants[first]) return withState(player, { ...state, steps: 0 });
    if (player.hasFlag(matchCallFlag(first)) && roll() % 100 < config.chancePercent) {
      return withState(player, { wants: { ...state.wants, [first]: nextTier(player, entry.trainers) }, steps: 0 });
    }
  }
  return player;
};

/** UpdateRematchIfDefeated: tras pedir revancha por el MATCH CALL, la quiere si ya se le venció una vez. */
export const requestRematch = (player: PlayerState, config: RematchConfig, firstTrainer: string): PlayerState => {
  const row = rematchRowOfFirst(config, firstTrainer);
  const entry = config.entries[row];
  if (!entry || !fought(player, firstTrainer)) return player;
  const state = stateOf(player);
  return withState(player, { ...state, wants: { ...state.wants, [firstTrainer]: nextTier(player, entry.trainers) } });
};

/** CountBattledRematchTeams: cuántos de los equipos de esa fila se han vencido, en orden. */
export const battledRematchTeams = (player: PlayerState, config: RematchConfig, firstTrainer: string): number => {
  const trainers = config.entries[rematchRowOfFirst(config, firstTrainer)]?.trainers ?? [];
  const missing = trainers.findIndex((t) => !fought(player, t));
  return missing < 0 ? trainers.length : missing;
};

/** IsTrainerReadyForRematch: la fila de ese entrenador quiere revancha. */
export const isReadyForRematch = (player: PlayerState, config: RematchConfig, trainer: string): boolean => {
  const entry = config.entries[rematchRowOf(config, trainer)];
  const { seeking, wants } = stateOf(player);
  const first = entry?.trainers[0] ?? '';
  return !!entry && (seeking ? first in seeking : (wants[first] ?? 0) > 0);
};

/** ShouldTryRematchBattle: quiere revancha, o ya se le venció en la segunda (WasSecondRematchWon). */
export const shouldTryRematchBattle = (player: PlayerState, config: RematchConfig, firstTrainer: string): boolean => {
  const row = rematchRowOfFirst(config, firstTrainer);
  const entry = config.entries[row];
  if (!entry) return false;
  const { seeking } = stateOf(player);
  if (seeking) return firstTrainer in seeking;
  if ((stateOf(player).wants[firstTrainer] ?? 0) > 0) return true;
  return !!entry.trainers[1] && fought(player, entry.trainers[1]);
};

/** GetRematchTrainerIdFromTable: el equipo de la revancha (el primero sin vencer o el último). */
export const rematchTrainerFor = (player: PlayerState, config: RematchConfig, firstTrainer: string): string => {
  const entry = config.entries[rematchRowOfFirst(config, firstTrainer)];
  if (!entry) return firstTrainer;
  const sought = stateOf(player).seeking?.[firstTrainer];
  if (sought !== undefined) return entry.trainers[sought] ?? firstTrainer;
  for (let i = 1; i < entry.trainers.length; i++) if (!fought(player, entry.trainers[i] ?? '')) return entry.trainers[i] ?? firstTrainer;
  return entry.trainers[entry.trainers.length - 1] ?? firstTrainer;
};

/** HandleRematchVarsOnBattleEnd / ClearTrainerWantRematchState: tras la revancha ya no la quiere. */
export const clearRematchWant = (player: PlayerState, config: RematchConfig, trainer: string): PlayerState => {
  const entry = config.entries[rematchRowOf(config, trainer)];
  const first = entry?.trainers[0];
  const state = stateOf(player);
  if (first && state.seeking && first in state.seeking) {
    const { [first]: _done, ...seeking } = state.seeking;
    return withState(player, { ...state, seeking });
  }
  if (!first || !state.wants[first]) return player;
  const { [first]: _removed, ...rest } = state.wants;
  return withState(player, { ...state, wants: rest });
};

/** ¿Lo quiere alguien de este mapa? (para el MATCH CALL: TrainerIsEligibleForRematch). */
export const wantsRematch = (player: PlayerState, firstTrainer: string): boolean => (stateOf(player).wants[firstTrainer] ?? 0) > 0;

/**
 * ShouldTrainerRequestBattle (llamada desde otra ruta): con 5 medallas, un número que depende del día, la frase de
 * moda, los combates ganados y el ID elige uno de los entrenadores de revancha ya vencidos (con un 30 % de huecos
 * vacíos); si es este, pide revancha.
 */
export const shouldRequestBattle = (
  player: PlayerState,
  config: RematchConfig,
  badgeFlags: readonly string[],
  firstTrainer: string,
  seed: { readonly dayCount: number; readonly trendRand: number; readonly trainerBattles: number },
): boolean => {
  if (badgeFlags.filter((f) => player.hasFlag(f)).length < 5) return false;
  const foughtRows = config.entries.slice(0, config.specialStart).map((e, i) => ({ e, i })).filter(({ e }) => fought(player, e.trainers[0] ?? ''));
  const count = foughtRows.length;
  const max = Math.floor((count * 13) / 10);
  if (max === 0) return false;
  const otId = player.data.trainerId & 0xffff;
  const rand = (((seed.dayCount ^ seed.trendRand) + (seed.trendRand ^ seed.trainerBattles)) ^ otId) >>> 0;
  const n = rand % max;
  return n < count && config.entries[foughtRows[n]?.i ?? -1]?.trainers[0] === firstTrainer;
};

/**
 * UpdateGymLeaderRematch + UpdateGymLeaderRematchFromArray: de los líderes que aún no quieren revancha, los que van
 * por el equipo más bajo (GetRematchIndex: el primero sin vencer); si ese equipo no pasa del máximo, uno de ellos al
 * azar pasa a quererla.
 */
export const updateGymLeaderRematch = (player: PlayerState, config: RematchConfig, roll: (n: number) => number): PlayerState => {
  const gym = config.gymLeaders;
  if (!gym || !player.hasFlag(gym.gameClearFlag) || roll(100) > gym.chance) return player;
  const after = player.hasFlag(gym.afterFlag);
  const leaders = after ? gym.after : gym.before;
  const max = after ? gym.afterMax : gym.beforeMax;
  const state = stateOf(player);
  const indexOf = (first: string): number => {
    const trainers = config.entries[rematchRowOfFirst(config, first)]?.trainers ?? [];
    for (let i = 0; i < 5; i++) if (!fought(player, trainers[i] ?? '')) return i;
    return 5;
  };
  const free = leaders.filter((l) => !state.wants[l]);
  if (free.length === 0) return player;
  const lowest = Math.min(5, ...free.map(indexOf));
  if (lowest > max) return player;
  const candidates = free.filter((l) => indexOf(l) === lowest);
  const pick = candidates[roll(candidates.length)];
  if (!pick || lowest === 0) return player;
  return withState(player, { ...state, wants: { ...state.wants, [pick]: lowest } });
};

/** Con el Buscapelea solo cuentan las suyas: se borran las demás y se empieza sin ninguna. */
export const stopSeeking = (player: PlayerState): PlayerState => withState(player, { ...stateOf(player), wants: {}, seeking: {} });

/**
 * GetRematchTrainerIdVSSeeker: el equipo con el que vuelve a luchar, el que toca por lo que ha avanzado la historia (sin
 * saltarse ninguno que no se haya vencido).
 */
export const seekRematch = (player: PlayerState, config: RematchConfig, firstTrainer: string, progressFlags: readonly string[]): PlayerState => {
  const trainers = config.entries[rematchRowOfFirst(config, firstTrainer)]?.trainers ?? [];
  let tier = Math.min(trainers.length - 1, progressFlags.filter((f) => player.hasFlag(f)).length);
  while (tier > 0 && !fought(player, trainers[tier - 1] ?? '')) tier--;
  const state = stateOf(player);
  return withState(player, { ...state, seeking: { ...state.seeking, [firstTrainer]: Math.max(0, tier) } });
};
