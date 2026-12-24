import type { GameConfig } from '../../domain/config/GameConfig';
import { EMPTY_FRONTIER, streakKey, type FrontierState } from '../../domain/frontier/Frontier';
import { activeKey } from '../../domain/frontier/FrontierResults';
import type { GameSession } from '../session/GameSession';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { BattleTowerService } from './BattleTowerService';

type FrontierConfig = NonNullable<GameConfig['frontier']>;

/** Lo que devuelve una función de instalación al script. */
export interface FacilityCallResult {
  readonly temps?: Readonly<Record<string, number>>;
  readonly strVars?: Readonly<Record<number, string>>;
  /** Guardar como SaveGameFrontier. */
  readonly save?: boolean;
  /** El warp dinámico a donde está el jugador (SetDynamicWarp). */
  readonly dynamicWarpHere?: boolean;
  /** Dar este premio (AddBagItem): el runner lo mete en la mochila y responde. */
  readonly givePrize?: string;
}

/**
 * Las funciones de las instalaciones que comparten forma (battle_palace.c, battle_tent.c y, con su tanda, las demás):
 * empezar el reto, los datos de la racha, el premio, guardar y la presentación del rival.
 */
export class FacilityService {
  constructor(
    private readonly session: GameSession,
    private readonly random: IRandomPort,
    private readonly tower: BattleTowerService,
  ) {}

  /** El Frente Batalla de la partida. */
  private state(): FrontierState {
    return this.session.requirePlayer().data.frontier ?? EMPTY_FRONTIER;
  }

  /** Guarda el Frente en la partida. */
  private save(state: FrontierState): void {
    this.session.player = this.session.requirePlayer().with({ frontier: state });
  }

  /** En qué instalación está (VAR_FRONTIER_FACILITY). */
  private facility(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.facilityVar ?? 'VAR_FRONTIER_FACILITY');
  }

  /** Con qué modo de combate juega. */
  private mode(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
  }

  /** InitXxxChallenge: el reto en blanco y, sin racha activa, la racha a 0 (`status`: el estado con que empieza). */
  private init(config: FrontierConfig, status: number, resetStreak: boolean): FacilityCallResult {
    const state = this.state();
    const facility = this.facility(config);
    const mode = this.mode(config);
    const key = streakKey(config, facility, mode, state.lvlMode);
    const active = state.extra?.[activeKey(config, facility, mode, state.lvlMode)] === true;
    this.save({
      ...state, challengeStatus: status, battleNum: 0, challengePaused: false, disableRecordBattle: false, trainerIds: [],
      streaks: resetStreak && !active ? { ...state.streaks, [key]: 0 } : state.streaks,
    });
    this.tower.opponents = [];
    return { dynamicWarpHere: true };
  }

  /** SaveXxxChallenge: el estado del reto (VAR_0x8005), en pausa, VAR_TEMP_CHALLENGE_STATUS a 0, y guardar. */
  private pause(config: FrontierConfig, status: number): FacilityCallResult {
    this.save({ ...this.state(), challengeStatus: status, challengePaused: true });
    return { temps: { [config.challengeStatusVar ?? 'VAR_TEMP_0']: 0 }, save: true };
  }

  /** El premio que le toca, guardado con esa clave; vacío si no hay. */
  private prize(key: string): string {
    return String(this.state().extra?.[key] ?? '');
  }

  /** Guarda el premio que le toca. */
  private setPrize(key: string, item: string): void {
    const state = this.state();
    this.save({ ...state, extra: { ...(state.extra ?? {}), [key]: item } });
  }

  /** Tras darlo (GiveXxxPrize con hueco en la mochila), el premio queda vacío. */
  clearPrize(config: FrontierConfig, special: string): void {
    this.setPrize(special === 'palace.call' ? 'palacePrize' : special === 'arena.call' ? 'arenaPrize' : `tentPrize:${special.replace(/^tent\./, '')}`, '');
    void config;
  }

  /** CallBattlePalaceFunction. */
  palace(config: FrontierConfig, temps: Readonly<Record<string, number>>, itemNumber: (item: string) => number): Promise<FacilityCallResult> {
    return this.prizeFacility(config, 'palace', temps, itemNumber);
  }

  /** CallBattleArenaFunction (la Arena tiene la misma forma: reto, datos, guardar, premio y el nombre del rival). */
  arena(config: FrontierConfig, temps: Readonly<Record<string, number>>, itemNumber: (item: string) => number): Promise<FacilityCallResult> {
    return this.prizeFacility(config, 'arena', temps, itemNumber);
  }

  /** Las funciones de premio y racha que comparten el Palacio y la Arena. */
  private async prizeFacility(config: FrontierConfig, kind: 'palace' | 'arena', temps: Readonly<Record<string, number>>, itemNumber: (item: string) => number): Promise<FacilityCallResult> {
    const p = config[kind];
    if (!p) return {};
    const prizeKey = `${kind}Prize`;
    const f = p.functions;
    const fn = temps['VAR_0x8004'] ?? 0;
    const arg = temps['VAR_0x8005'] ?? 0;
    const value = temps['VAR_0x8006'] ?? 0;
    const state = this.state();
    const facility = this.facility(config);
    const mode = this.mode(config);
    const key = streakKey(config, facility, mode, state.lvlMode);
    const streak = state.streaks[key] ?? 0;
    const active = activeKey(config, facility, mode, state.lvlMode);
    switch (fn) {
      case f['init']:
        return this.init(config, 0, true);
      case f['getData']:
        if (arg === p.data['prize']) return { temps: { VAR_RESULT: this.prize(prizeKey) ? itemNumber(this.prize(prizeKey)) : 0 } };
        if (arg === p.data['winStreak']) return { temps: { VAR_RESULT: streak } };
        if (arg === p.data['winStreakActive']) return { temps: { VAR_RESULT: state.extra?.[active] === true ? 1 : 0 } };
        return {};
      case f['setData']:
        if (arg === p.data['prize'] && value === 0) this.setPrize(prizeKey, '');
        else if (arg === p.data['winStreak']) this.save({ ...state, streaks: { ...state.streaks, [key]: value } });
        else if (arg === p.data['winStreakActive']) this.save({ ...state, extra: { ...(state.extra ?? {}), [active]: value !== 0 } });
        return {};
      case f['getCommentId']:
        // GetPalaceCommentId: hasta 50 seguidas, un comentario al azar de tres; después, el 3 y, desde 99, el 4.
        return { temps: { VAR_RESULT: streak < 50 ? this.random.nextInt(3) : streak < 99 ? 3 : 4 } };
      case f['getTrainerName']: {
        // BufferArenaOpponentName: el nombre del rival en STR_VAR_1.
        const data = await this.tower.trainerData(this.tower.opponents[0] ?? '');
        return { strVars: { 0: data?.name ?? '' } };
      }
      case f['getOpponentIntro']:
        return this.tower.call(config, { VAR_0x8004: config.towerFunctions?.['getOpponentIntro'] ?? 7, VAR_0x8005: 0 });
      case f['incrementStreak']: {
        // IncrementPalaceStreak: la racha sube; el récord se mira con el fallo del original (palaceWinStreaks del índice
        // equivocado), así que solo se actualiza cuando la racha del modo 50 de ese modo no es 0.
        const next = Math.min(config.maxStreak ?? 9999, streak + 1);
        const records = { ...state.records };
        const buggy = state.lvlMode > (state.records[key] ?? 0) ? 1 : 0;
        const probe = buggy === state.lvlMode ? next : state.streaks[streakKey(config, facility, mode, buggy)] ?? 0;
        if (probe) records[key] = next;
        this.save({ ...state, streaks: { ...state.streaks, [key]: next }, records });
        return {};
      }
      case f['save']:
        return this.pause(config, arg);
      case f['setPrize']: {
        const list = streak > p.latePrizeAfter ? p.latePrizes : p.earlyPrizes;
        this.setPrize(prizeKey, list[this.random.nextInt(Math.max(1, list.length))] ?? '');
        return {};
      }
      case f['givePrize']: {
        const item = this.prize(prizeKey);
        return item ? { givePrize: item } : { temps: { VAR_RESULT: 0 } };
      }
      default:
        return {};
    }
  }

  /** CallVerdanturfTentFunction / CallFallarborTentFunction / CallSlateportTentFunction (lo común; los alquileres, con la Fábrica). */
  async tent(config: FrontierConfig, name: string, temps: Readonly<Record<string, number>>, itemNumber: (item: string) => number): Promise<FacilityCallResult> {
    const t = config.tentFunctions?.[name];
    if (!t) return {};
    const f = t.functions;
    const fn = temps['VAR_0x8004'] ?? 0;
    const prizeKey = `tentPrize:${name}`;
    switch (fn) {
      case f['init']:
        return this.init(config, 0, false);
      case f['getPrize']:
        return { temps: { VAR_RESULT: this.prize(prizeKey) ? itemNumber(this.prize(prizeKey)) : 0 } };
      case f['setPrize']:
        if ((temps['VAR_0x8006'] ?? 0) === 0) this.setPrize(prizeKey, '');
        return {};
      case f['setOpponentGfx']:
      case f['getOpponentIntro']:
        // El rival lo elige SetNextBattleTentOpponent (tower_setopponent); aquí solo su presentación.
        if (fn === f['getOpponentIntro']) return this.tower.call(config, { VAR_0x8004: config.towerFunctions?.['getOpponentIntro'] ?? 7, VAR_0x8005: 0 });
        return {};
      case f['getOpponentName']: {
        const data = await this.tower.trainerData(this.tower.opponents[0] ?? '');
        return { strVars: { 0: data?.name ?? '' } };
      }
      case f['save']:
        return this.pause(config, temps['VAR_0x8005'] ?? 0);
      case f['setRandomPrize']:
        this.setPrize(prizeKey, t.rewards[this.random.nextInt(Math.max(1, t.rewards.length))] ?? '');
        return {};
      case f['givePrize']: {
        const item = this.prize(prizeKey);
        return item ? { givePrize: item } : { temps: { VAR_RESULT: 0 } };
      }
      default:
        return {};
    }
  }
}
