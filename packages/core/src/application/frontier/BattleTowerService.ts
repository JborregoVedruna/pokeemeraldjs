import type { GameConfig } from '../../domain/config/GameConfig';
import type { EasyChatData } from '../../domain/easychat/EasyChat';
import { wordText } from '../../domain/easychat/EasyChat';
import {
  EMPTY_FRONTIER, fixedIvFor, frontierEnemyLevel, pickFrontierMons, randomScaledTrainer, streakKey,
  type FrontierData, type FrontierState, type FrontierTrainerData,
} from '../../domain/frontier/Frontier';
import type { Nature } from '../../domain/pokemon/Nature';
import type { MoveId } from '../../domain/pokemon/Move';
import type { SpeciesId } from '../../domain/pokemon/Species';
import { TrainerId, type Trainer, type TrainerAiFlag } from '../../domain/trainer/Trainer';
import { trainerHillSpeech } from '../../domain/trainerhill/TrainerHill';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';

type FrontierConfig = NonNullable<GameConfig['frontier']>;

/** La IA de los combates de instalación (AI_FLAG_CHECK_BAD_MOVE | CHECK_VIABILITY | TRY_TO_FAINT). */
const FACILITY_AI: readonly TrainerAiFlag[] = ['check_bad_move', 'check_viability', 'try_to_faint'];

export interface TowerCallResult {
  readonly temps?: Readonly<Record<string, number>>;
  readonly strVars?: Readonly<Record<number, string>>;
  /** SAVE: guardar la partida (SaveGameFrontier). */
  readonly save?: boolean;
  /** INIT: el warp dinámico a donde está el jugador (SetDynamicWarp). */
  readonly dynamicWarpHere?: boolean;
}

/**
 * La Torre Batalla (battle_tower.c): CallBattleTowerFunc (empezar el reto, sus datos, el rival de cada combate, ganar,
 * guardar, la presentación del rival) y las fichas de los entrenadores del Frente para sus combates.
 */
export class BattleTowerService {
  private data: Promise<FrontierData | null> | null = null;
  private easyChat: Promise<EasyChatData | null> | null = null;
  /** TRAINER_BATTLE_PARAM.opponentA / B: los rivales del combate de ahora (ids de frontier.json). */
  opponents: string[] = [];

  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly random: IRandomPort,
  ) {}

  frontierData(): Promise<FrontierData | null> {
    this.data ??= this.repository.getFrontier?.().catch(() => null) ?? Promise.resolve(null);
    return this.data;
  }

  private state(): FrontierState {
    return this.session.requirePlayer().data.frontier ?? EMPTY_FRONTIER;
  }

  private save(state: FrontierState): void {
    this.session.player = this.session.requirePlayer().with({ frontier: state });
  }

  private mode(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
  }

  private activeKey(config: FrontierConfig, mode: number, lvlMode: number): string {
    return `active:${streakKey(config, 0, mode, lvlMode)}`;
  }

  /** CallBattleTowerFunc. */
  async call(config: FrontierConfig, temps: Readonly<Record<string, number>>): Promise<TowerCallResult> {
    const f = config.towerFunctions ?? {};
    const d = config.towerData ?? {};
    const fn = temps['VAR_0x8004'] ?? 0;
    const arg = temps['VAR_0x8005'] ?? 0;
    const value = temps['VAR_0x8006'] ?? 0;
    const mode = this.mode(config);
    let state = this.state();
    const key = streakKey(config, 0, mode, state.lvlMode);
    const extra = state.extra ?? {};
    const active = extra[this.activeKey(config, mode, state.lvlMode)] === true;
    switch (fn) {
      case f['init']: {
        // InitTowerChallenge: el reto empieza guardando; sin racha activa, la racha vuelve a 0.
        state = {
          ...state, challengeStatus: config.challengeStatus?.['saving'] ?? 1, battleNum: 0, challengePaused: false, disableRecordBattle: false,
          trainerIds: [], streaks: active ? state.streaks : { ...state.streaks, [key]: 0 },
        };
        this.save(state);
        this.opponents = [];
        return { dynamicWarpHere: true };
      }
      case f['getData']:
        if (arg === d['winStreak']) return { temps: { VAR_RESULT: Math.min(config.maxStreak ?? 9999, state.streaks[key] ?? 0) } };
        if (arg === d['winStreakActive']) return { temps: { VAR_RESULT: active ? 1 : 0 } };
        return {};
      case f['setData']:
        if (arg === d['winStreak']) this.save({ ...state, streaks: { ...state.streaks, [key]: value } });
        else if (arg === d['winStreakActive']) this.save({ ...state, extra: { ...extra, [this.activeKey(config, mode, state.lvlMode)]: value !== 0 } });
        return {};
      case f['setOpponent']:
        await this.setNextOpponent(config);
        return {};
      case f['setBattleWon']: {
        // SetTowerBattleWon: un combate más del reto (y el récord).
        const battleNum = state.battleNum + 1;
        const streak = state.streaks[key] ?? 0;
        this.save({ ...state, battleNum, records: { ...state.records, [key]: Math.max(state.records[key] ?? 0, streak) } });
        return { temps: { VAR_RESULT: battleNum } };
      }
      case f['giveRibbons']:
        return { temps: { VAR_RESULT: this.giveRibbons(config, state.streaks[key] ?? 0, state.lvlMode) ? 1 : 0 } };
      case f['save']: {
        // SaveTowerChallenge: el estado del reto (VAR_0x8005), VAR_TEMP_CHALLENGE_STATUS a 0, en pausa, y se guarda.
        this.save({ ...state, challengeStatus: arg, challengePaused: true });
        return { temps: { [config.challengeStatusVar ?? 'VAR_TEMP_0']: 0 }, save: true };
      }
      case f['getOpponentIntro']: {
        const trainer = await this.trainerData(this.opponents[arg ? 1 : 0] ?? '');
        return { strVars: { 3: trainer ? await this.speech(trainer.speech.before) : '' } };
      }
      case f['loadLinkOpponents']:
        // LoadLinkMultiOpponentsData: sin cable, listo enseguida (VAR_RESULT = 6); el múltiple por cable es de la
        // FASE MULTIJUGADOR.
        return { temps: { VAR_RESULT: 6 } };
      case f['tryCloseLink']:
      case f['nop']:
      case f['nop2']:
        return {};
      case f['setInterviewData']: {
        // SetTowerInterviewData: en individuales, el rival y el resultado para la entrevista del reportero.
        if (mode !== (config.modes?.['singles'] ?? 0)) return {};
        const trainer = await this.trainerData(this.opponents[0] ?? '');
        this.save({ ...state, extra: { ...extra, towerInterview: { opponentName: trainer?.name ?? '' } } });
        return {};
      }
      default:
        return {};
    }
  }

  /**
   * SetNextTowerOpponent: un entrenador del rango de su desafío que no haya salido ya en el reto; su gráfico en
   * VAR_OBJ_GFX_ID_0 (SetBattleFacilityTrainerGfxId).
   */
  private async setNextOpponent(config: FrontierConfig): Promise<void> {
    const roster = (await this.frontierData())?.rosters['frontier'];
    if (!roster) return;
    const state = this.state();
    const mode = this.mode(config);
    const streak = state.streaks[streakKey(config, 0, mode, state.lvlMode)] ?? 0;
    const challengeNum = Math.floor(streak / (config.stagesPerChallenge ?? 7));
    let trainer: FrontierTrainerData | undefined;
    for (let guard = 0; guard < 1000; guard++) {
      const index = randomScaledTrainer(config, challengeNum, state.battleNum, (n) => this.random.nextInt(Math.max(1, n)));
      trainer = roster.trainers[index];
      if (trainer && !state.trainerIds.slice(0, state.battleNum).includes(trainer.id)) break;
    }
    if (!trainer) return;
    this.opponents = [trainer.id];
    const trainerIds = [...state.trainerIds];
    if (state.battleNum + 1 < (config.stagesPerChallenge ?? 7)) trainerIds[state.battleNum] = trainer.id;
    this.save({ ...state, trainerIds });
    this.session.player = this.session.requirePlayer().setVar('VAR_OBJ_GFX_ID_0', trainer.graphicsNum);
  }

  /** AwardBattleTowerRibbons: con más de 55 seguidas, la cinta del nivel a los elegidos que no la tengan. */
  private giveRibbons(config: FrontierConfig, streak: number, lvlMode: number): boolean {
    if (streak <= 55) return false;
    const ribbon = lvlMode === 0 ? 'winning_ribbon' : 'victory_ribbon';
    const player = this.session.requirePlayer();
    const chosen = new Set((this.state().selectedPartyMons ?? []).map((n) => n - 1));
    let given = false;
    const party = player.data.party.map((m, i) => {
      if (!chosen.has(i) || (m.ribbons ?? []).includes(ribbon)) return m;
      given = true;
      return { ...m, ribbons: [...(m.ribbons ?? []), ribbon] };
    });
    if (given) this.session.player = player.with({ party });
    void config;
    return given;
  }

  async trainerData(id: string): Promise<FrontierTrainerData | null> {
    const data = await this.frontierData();
    for (const roster of Object.values(data?.rosters ?? {})) {
      const t = roster.trainers.find((x) => x.id === id);
      if (t) return t;
    }
    return null;
  }

  /** FrontierSpeechToString: las seis palabras en dos líneas (o tres, con la espera tras la segunda), para gStringVar4. */
  async speech(words: readonly number[]): Promise<string> {
    this.easyChat ??= this.repository.getEasyChat?.().catch(() => null) ?? Promise.resolve(null);
    const ec = await this.easyChat;
    if (!ec) return '';
    const lines = trainerHillSpeech(words.map((w) => wordText(ec, w)), (line) => line.length * 6 <= 204);
    return lines.length <= 2 ? lines.join('\\n') : `${lines.slice(0, 2).join('\\n')}\\p${lines.slice(2).join('\\n')}`;
  }

  /**
   * La ficha de un rival del Frente (FillTrainerParty + CreateFacilityMon): `count` Pokémon de su lista al nivel de la
   * instalación, con sus IV fijos, EV, naturaleza, movimientos y objeto; sin dinero.
   */
  async trainer(config: FrontierConfig, id: string, count: number): Promise<Trainer | null> {
    const data = await this.frontierData();
    const roster = Object.values(data?.rosters ?? {}).find((r) => r.trainers.some((t) => t.id === id));
    const t = roster?.trainers.find((x) => x.id === id);
    if (!roster || !t) return null;
    const level = frontierEnemyLevel(config, this.state().lvlMode, this.session.requirePlayer().data.party);
    const iv = fixedIvFor(config, t.index);
    const mons = pickFrontierMons(config, t.monSet, roster.mons, count, level, (n) => this.random.nextInt(Math.max(1, n)));
    const ivs = { hp: iv, attack: iv, defense: iv, spAttack: iv, spDefense: iv, speed: iv };
    return {
      id: TrainerId(t.id),
      trainerClass: t.trainerClass,
      name: t.name,
      gender: t.gender,
      party: mons.map((m) => ({
        speciesId: m.speciesId as SpeciesId,
        level,
        ...(m.heldItemId ? { heldItemId: m.heldItemId as never } : {}),
        nature: m.nature as Nature,
        ivs,
        evs: m.evs,
        moves: m.moves as MoveId[],
      })),
      items: [],
      aiFlags: FACILITY_AI,
      doubleBattle: false,
      baseReward: 0,
      sprite: t.sprite,
      introText: null,
      defeatText: null,
      encounterMusic: null,
      battleMusic: t.battleMusic,
    };
  }
}
