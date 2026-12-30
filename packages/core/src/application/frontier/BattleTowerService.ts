import type { GameConfig } from '../../domain/config/GameConfig';
import type { EasyChatData } from '../../domain/easychat/EasyChat';
import { wordText } from '../../domain/easychat/EasyChat';
import {
  brainSymbol, EMPTY_FRONTIER, fixedIvFor, rosterFor, frontierEnemyLevel, pickFrontierMons, randomScaledTrainer, streakKey,
  type FrontierData, type FrontierMonData, type FrontierState, type FrontierTrainerData,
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

/** El compañero de los múltiples: el candidato y sus dos Pokémon (trainerIds[17], [18] y [19] del original). */
export interface TowerPartner {
  readonly id: string;
  readonly mons: readonly string[];
}

/** Marca del compañero de la Torre en un combate (`partner` del efecto trainer_battle). */
export const TOWER_PARTNER = 'tower:partner';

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
/** Rivales de la Torre que no salen de las listas del Frente (ChooseSpecialBattleTowerTrainer: el aprendiz guardado). */
export interface SpecialTowerOpponents {
  /** Uno para esta racha y modo de nivel, o null. */
  pick(winStreak: number, lvlMode: number): string | null;
  handles(id: string): boolean;
  data(id: string): Promise<FrontierTrainerData | null>;
  trainer(config: FrontierConfig, id: string, level: number): Promise<Trainer | null>;
  /** Su presentación (gStringVar4). */
  intro(id: string): Promise<string>;
}

/**
 * La Torre Batalla (battle_tower.c) y lo común a las demás instalaciones: rivales, sus equipos, compañeros, rachas y récords.
 */
export class BattleTowerService {
  private data: Promise<FrontierData | null> | null = null;
  private easyChat: Promise<EasyChatData | null> | null = null;
  /** TRAINER_BATTLE_PARAM.opponentA / B: los rivales del combate de ahora (ids de frontier.json). */
  opponents: string[] = [];
  /**
   * El equipo ya decidido del rival (gFrontierTempParty de la Fábrica: FillFactoryTrainerParty), con su roster y su IV;
   * con él, el rival (y el Ás de la Fábrica, FillFactoryBrainParty) lucha con esos y no con los de su lista.
   */
  fixedParty: { readonly roster: string; readonly keys: readonly string[]; readonly iv: number } | null = null;
  /** Los Pokémon del Ás que salen (el Domo: los dos que elige GetDomeTrainerSelectedMons, en su orden). */
  brainPick: readonly number[] | null = null;

  /** El nombre del Ás de la instalación (CopyFrontierBrainTrainerName). */
  async brainName(config: FrontierConfig, facility: number): Promise<string | null> {
    const brain = config.brains?.[facility];
    if (!brain) return null;
    return (await this.repository.getTrainer(TrainerId(brain.trainerId)).catch(() => null))?.name ?? null;
  }

  /** Las plantillas de `fixedParty` al nivel dado. */
  private async fixedTemplates(level: number): Promise<Trainer['party'] | null> {
    const fixed = this.fixedParty;
    const roster = fixed ? (await this.frontierData())?.rosters[fixed.roster] : undefined;
    if (!fixed || !roster) return null;
    const iv = fixed.iv;
    const ivs = { hp: iv, attack: iv, defense: iv, spAttack: iv, spDefense: iv, speed: iv };
    return fixed.keys.map((k) => roster.mons[k]).filter((m): m is FrontierMonData => !!m).map((m) => ({
      speciesId: m.speciesId as SpeciesId, level, ...(m.heldItemId ? { heldItemId: m.heldItemId as never } : {}),
      nature: m.nature as Nature, ivs, evs: m.evs, moves: m.moves as MoveId[],
    }));
  }

  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly random: IRandomPort,
  ) {}

  /** Entrenadores y Pokémon del Frente, leídos una sola vez; `null` si el juego no lo tiene. */
  frontierData(): Promise<FrontierData | null> {
    this.data ??= (this.repository.getFrontier?.().catch(() => null) ?? Promise.resolve(null)).then((d) => {
      this.loaded = d;
      return d;
    });
    return this.data;
  }

  /** frontier.json ya cargado (null si aún no se ha pedido). */
  private loaded: FrontierData | null = null;

  /** Un roster ya cargado, sin esperar (los pisos de la Pirámide se arman al cargar el mapa, tras frontierData()). */
  rosterSync(name: string): FrontierData['rosters'][string] | null {
    return this.loaded?.rosters[name] ?? null;
  }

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

  /** Con qué modo de combate juega (individual, doble, por parejas…). */
  private mode(config: FrontierConfig): number {
    return this.session.requirePlayer().getVar(config.battleModeVar ?? 'VAR_FRONTIER_BATTLE_MODE');
  }

  /** La clave con la que se guarda que esa racha sigue en marcha. */
  private activeKey(config: FrontierConfig, mode: number, lvlMode: number): string {
    return `active:${streakKey(config, 0, mode, lvlMode)}`;
  }

  /** CallBattleTowerFunc. */
  /** La especie del primer Pokémon del rival del último combate (para la entrevista). */
  private lastOpponentSpecies = '';
  private lastBrainName = '';

  /** Hace una de las funciones de la Torre que piden los scripts (CallBattleTowerFunc). */
  async call(config: FrontierConfig, temps: Readonly<Record<string, number>>, battleOutcome = 0): Promise<TowerCallResult> {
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
        const id = this.opponents[arg ? 1 : 0] ?? '';
        // El aprendiz guardado se presenta con su texto (BufferApprenticeChallengeText).
        if (this.specialOpponents?.handles(id)) return { strVars: { 3: await this.specialOpponents.intro(id) } };
        const trainer = await this.trainerData(id);
        return { strVars: { 3: trainer ? await this.speech(trainer.speech.before) : '' } };
      }
      case f['loadPartners']:
        await this.loadPartners(config);
        return {};
      case f['setPartnerGfx']: {
        // SetMultiPartnerGfx: el gráfico del compañero en VAR_OBJ_GFX_ID_E.
        const partner = this.partner();
        const data = partner ? await this.trainerData(partner.id) : null;
        if (data) this.session.player = this.session.requirePlayer().setVar('VAR_OBJ_GFX_ID_E', data.graphicsNum);
        return {};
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
        // GetBattlerMon(0/1): el del jugador y el del rival al acabar (aquí, el primero de cada uno).
        const trainer = await this.trainerData(this.opponents[0] ?? '');
        // Contra el Ás, su nombre (GetFrontierTrainerName con TRAINER_FRONTIER_BRAIN).
        const name = trainer?.name ?? (this.opponents[0] === config.frontierBrainTrainer ? this.lastBrainName : '');
        const playerSpecies = String(this.session.requirePlayer().data.party[0]?.speciesId ?? '');
        this.save({ ...state, extra: { ...extra, towerInterview: {
          opponentName: name, playerSpecies, opponentSpecies: this.lastOpponentSpecies, outcome: battleOutcome, lvlMode: state.lvlMode,
        } } });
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
    const state = this.state();
    const facility = this.facility(config);
    const tent = !!config.tents && state.lvlMode === config.tents.lvlMode;
    const roster = (await this.frontierData())?.rosters[rosterFor(config, facility, state.lvlMode)];
    if (!roster) return;
    const mode = this.mode(config);
    if (tent && config.tents) {
      // SetNextBattleTentOpponent: uno al azar de los de la Carpa que no haya salido ya.
      let pick: FrontierTrainerData | undefined;
      for (let guard = 0; guard < 1000; guard++) {
        pick = roster.trainers[this.random.nextInt(Math.max(1, roster.trainers.length))];
        if (pick && !state.trainerIds.slice(0, state.battleNum).includes(pick.id)) break;
      }
      if (!pick) return;
      this.opponents = [pick.id];
      const ids = [...state.trainerIds];
      if (state.battleNum + 1 < config.tents.stages) ids[state.battleNum] = pick.id;
      this.save({ ...state, trainerIds: ids });
      this.session.player = this.session.requirePlayer().setVar('VAR_OBJ_GFX_ID_0', pick.graphicsNum);
      return;
    }
    const streak = state.streaks[streakKey(config, facility, mode, state.lvlMode)] ?? 0;
    const challengeNum = Math.floor(streak / (config.stagesPerChallenge ?? 7));
    if (mode === config.modes?.['multis']) {
      // Múltiples: los dos rivales de este combate, elegidos al aceptar al compañero (trainerIds[n*2], [n*2+1]).
      const a = state.trainerIds[state.battleNum * 2];
      const b = state.trainerIds[state.battleNum * 2 + 1];
      this.opponents = [a ?? '', b ?? ''];
      const ta = a ? await this.trainerData(a) : null;
      const tb = b ? await this.trainerData(b) : null;
      let player = this.session.requirePlayer();
      if (ta) player = player.setVar('VAR_OBJ_GFX_ID_0', ta.graphicsNum);
      if (tb) player = player.setVar('VAR_OBJ_GFX_ID_1', tb.graphicsNum);
      this.session.player = player;
      return;
    }
    // ChooseSpecialBattleTowerTrainer: en la Torre, un rival guardado (el aprendiz) si su racha es esta.
    const special = config.facilities?.[facility] === 'tower' && mode === config.modes?.['singles'] ? this.specialOpponents?.pick(streak, state.lvlMode) ?? null : null;
    if (special) {
      this.opponents = [special];
      const trainerIds = [...state.trainerIds];
      trainerIds[state.battleNum] = special;
      this.save({ ...state, trainerIds });
      const data = await this.trainerData(special);
      if (data) this.session.player = this.session.requirePlayer().setVar('VAR_OBJ_GFX_ID_0', data.graphicsNum);
      return;
    }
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

  /** El compañero elegido para los combates por parejas. */
  private partner(): TowerPartner | null {
    return ((this.state().extra ?? {})['towerPartner'] as TowerPartner | undefined) ?? null;
  }

  /** Los que se ofrecen como compañero en la sala. */
  private candidates(): TowerPartner[] {
    return ((this.state().extra ?? {})['towerCandidates'] as TowerPartner[] | undefined) ?? [];
  }

  private roll = (n: number): number => this.random.nextInt(Math.max(1, n));

  /** GetRandomFrontierMonFromSet: uno de su lista (los de nivel alto, solo en el modo abierto). */
  private randomMonFromSet(config: FrontierConfig, t: FrontierTrainerData, mons: Readonly<Record<string, { readonly index: number }>>): string {
    const level50 = this.state().lvlMode === 0;
    for (let guard = 0; guard < 1000; guard++) {
      const key = t.monSet[this.roll(t.monSet.length)] ?? '';
      if (!(level50 && (mons[key]?.index ?? 0) > (config.highTierIndex ?? 849))) return key;
    }
    return t.monSet[0] ?? '';
  }

  /**
   * LoadMultiPartnerCandidatesData: seis candidatos del rango del desafío, de clases distintas, con dos Pokémon cada
   * uno que no repitan especie entre ellos ni con los dos del jugador (y el segundo sin el objeto del primero); su
   * aspecto en VAR_OBJ_GFX_ID_0..5. Los candidatos de la mezcla de registros y los Aprendices llegan con la FASE
   * MULTIJUGADOR.
   */
  private async loadPartners(config: FrontierConfig): Promise<void> {
    const roster = (await this.frontierData())?.rosters['frontier'];
    if (!roster) return;
    const state = this.state();
    const mode = this.mode(config);
    const streak = state.streaks[streakKey(config, 0, mode, state.lvlMode)] ?? 0;
    const challengeNum = Math.floor(streak / (config.stagesPerChallenge ?? 7));
    const party = this.session.requirePlayer().data.party;
    const own = [party[0]?.speciesId, party[1]?.speciesId].map(String);
    const chosen: FrontierTrainerData[] = [];
    for (let guard = 0; chosen.length < 6 && guard < 10_000; guard++) {
      const t = roster.trainers[randomScaledTrainer(config, challengeNum, 0, this.roll)];
      if (!t || chosen.some((c) => c.id === t.id || c.facilityClass === t.facilityClass)) continue;
      chosen.push(t);
    }
    const used: string[] = [];
    const candidates: TowerPartner[] = chosen.map((t) => {
      const mons: string[] = [];
      for (let j = 0; j < 2; j++) {
        for (let guard = 0; guard < 1000; guard++) {
          const key = this.randomMonFromSet(config, t, roster.mons);
          const mon = roster.mons[key];
          if (!mon) continue;
          if (j === 1 && roster.mons[mons[0] ?? '']?.heldItemId === mon.heldItemId) continue;
          if (used.includes(mon.speciesId) || own.includes(mon.speciesId)) continue;
          mons.push(key);
          used.push(mon.speciesId);
          break;
        }
      }
      return { id: t.id, mons };
    });
    this.save({ ...state, extra: { ...(state.extra ?? {}), towerCandidates: candidates } });
    let player = this.session.requirePlayer();
    chosen.forEach((t, i) => (player = player.setVar(`VAR_OBJ_GFX_ID_${i}`, t.graphicsNum)));
    this.session.player = player;
  }

  /**
   * ShowPartnerCandidateMessage: el texto del candidato con el que se habla (objeto 2…7) para el mensaje `msgId`, con
   * su nombre o un Pokémon y su primer movimiento en STR_VAR_1/2. Al aceptarlo, es el compañero y se eligen los
   * catorce rivales del reto.
   */
  async partnerMessage(config: FrontierConfig, msgId: number, lastTalked: number): Promise<{ readonly label: string; readonly strVars: Readonly<Record<number, string>> } | null> {
    const ids = config.partnerMsgIds ?? {};
    const candidate = this.candidates()[lastTalked - 2];
    const roster = (await this.frontierData())?.rosters['frontier'];
    const t = candidate ? roster?.trainers.find((x) => x.id === candidate.id) : undefined;
    if (!candidate || !roster || !t) return null;
    const label = (config.partnerTexts?.[t.facilityClass ?? ''] ?? [])[msgId];
    if (!label) return null;
    const monText = (key: string | undefined): Record<number, string> => {
      const mon = key ? roster.mons[key] : undefined;
      return { 0: mon?.moves[0] ?? '', 1: mon?.speciesId ?? '' };
    };
    if (msgId === ids['intro']) return { label, strVars: { 0: t.name } };
    if (msgId === ids['mon1']) return { label, strVars: monText(candidate.mons[0]) };
    if (msgId === ids['mon2Ask']) return { label, strVars: monText(candidate.mons[1]) };
    if (msgId === ids['accept']) {
      const state = this.state();
      const mode = this.mode(config);
      const streak = state.streaks[streakKey(config, 0, mode, state.lvlMode)] ?? 0;
      const challengeNum = Math.floor(streak / (config.stagesPerChallenge ?? 7));
      const stages = config.stagesPerChallenge ?? 7;
      const opponents: string[] = [];
      for (let k = 0; k < stages * 2; k++) {
        for (let guard = 0; guard < 10_000; guard++) {
          const o = roster.trainers[randomScaledTrainer(config, challengeNum, Math.floor(k / 2), this.roll)];
          if (!o || o.id === t.id || opponents.includes(o.id)) continue;
          opponents.push(o.id);
          break;
        }
      }
      this.save({ ...state, trainerIds: opponents, extra: { ...(state.extra ?? {}), towerPartner: candidate } });
    }
    return { label, strVars: {} };
  }

  /** FillPartnerParty: el compañero con sus dos Pokémon al nivel de la instalación y sus IV fijos. */
  async partnerTrainer(config: FrontierConfig): Promise<Trainer | null> {
    const partner = this.partner();
    if (!partner) return null;
    const base = await this.trainer(config, partner.id, 0);
    const roster = (await this.frontierData())?.rosters['frontier'];
    const t = roster?.trainers.find((x) => x.id === partner.id);
    if (!base || !roster || !t) return null;
    const level = frontierEnemyLevel(config, this.state().lvlMode, this.session.requirePlayer().data.party);
    const iv = fixedIvFor(config, t.index);
    const ivs = { hp: iv, attack: iv, defense: iv, spAttack: iv, spDefense: iv, speed: iv };
    const party = partner.mons.map((k) => roster.mons[k]).filter((m): m is FrontierMonData => !!m).map((m) => ({
      speciesId: m.speciesId as SpeciesId, level, ...(m.heldItemId ? { heldItemId: m.heldItemId as never } : {}),
      nature: m.nature as Nature, ivs, evs: m.evs, moves: m.moves as MoveId[],
    }));
    return { ...base, party };
  }

  /**
   * El Ás de la instalación (CreateFrontierBrainPokemon): su ficha de trainers.json y los tres Pokémon de su símbolo
   * al nivel de la instalación, con sus IV fijos; su frase al perder (gFrontierBrainInfo.lostTexts).
   */
  async brainTrainer(config: FrontierConfig, facility: number, symbols: number, streak: number): Promise<Trainer | null> {
    const brain = config.brains?.[facility];
    const data = await this.frontierData();
    if (!brain || !data) return null;
    const base = await this.repository.getTrainer(TrainerId(brain.trainerId)).catch(() => null);
    if (!base) return null;
    const symbol = brainSymbol(config, facility, streak, symbols);
    const all = data.brainMons?.[facility]?.[Math.min(1, symbol)] ?? [];
    const mons = this.brainPick ? this.brainPick.map((i) => all[i]).filter((m): m is NonNullable<typeof m> => !!m) : all;
    const level = frontierEnemyLevel(config, this.state().lvlMode, this.session.requirePlayer().data.party);
    const strings = await this.repository.getStrings?.().catch(() => ({} as Readonly<Record<string, string>>)) ?? {};
    const lost = strings[brain.lost[Math.min(1, symbol)] ?? ''] ?? null;
    this.lastBrainName = base.name;
    this.lastOpponentSpecies = mons[0]?.speciesId ?? '';
    const fixed = await this.fixedTemplates(level);
    if (fixed) return { ...base, party: fixed, aiFlags: FACILITY_AI, baseReward: 0, doubleBattle: false, defeatText: lost };
    return {
      ...base,
      party: mons.map((m) => {
        const iv = m.fixedIv;
        return {
          speciesId: m.speciesId as SpeciesId, level, ...(m.heldItemId ? { heldItemId: m.heldItemId as never } : {}),
          nature: m.nature as Nature, ivs: { hp: iv, attack: iv, defense: iv, spAttack: iv, spDefense: iv, speed: iv }, evs: m.evs, moves: m.moves as MoveId[],
        };
      }),
      aiFlags: FACILITY_AI,
      baseReward: 0,
      doubleBattle: false,
      defeatText: lost,
    };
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

  /** Los rivales que no salen de las listas (el aprendiz guardado): los da quien los tiene. */
  specialOpponents: SpecialTowerOpponents | null = null;

  /** Los datos de un entrenador del Frente por su identificador, o `null`. */
  async trainerData(id: string): Promise<FrontierTrainerData | null> {
    if (this.specialOpponents?.handles(id)) return this.specialOpponents.data(id);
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
    if (this.specialOpponents?.handles(id)) return this.specialOpponents.trainer(config, id, frontierEnemyLevel(config, this.state().lvlMode, this.session.requirePlayer().data.party));
    const data = await this.frontierData();
    const roster = Object.values(data?.rosters ?? {}).find((r) => r.trainers.some((t) => t.id === id));
    const t = roster?.trainers.find((x) => x.id === id);
    if (!roster || !t) return null;
    const lvlMode = this.state().lvlMode;
    const level = frontierEnemyLevel(config, lvlMode, this.session.requirePlayer().data.party);
    const tent = !!config.tents && lvlMode === config.tents.lvlMode;
    const iv = tent ? 0 : fixedIvFor(config, t.index);
    const mons = pickFrontierMons(tent ? { ...config, highTierIndex: Number.MAX_SAFE_INTEGER } : config, t.monSet, roster.mons, count, level, (n) => this.random.nextInt(Math.max(1, n)));
    if (id === this.opponents[0]) this.lastOpponentSpecies = mons[0]?.speciesId ?? '';
    const ivs = { hp: iv, attack: iv, defense: iv, spAttack: iv, spDefense: iv, speed: iv };
    const fixed = id === this.opponents[0] ? await this.fixedTemplates(level) : null;
    return {
      id: TrainerId(t.id),
      trainerClass: t.trainerClass,
      name: t.name,
      gender: t.gender,
      party: fixed ?? mons.map((m) => ({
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
      ...(t.slides ? { slides: t.slides } : {}),
    };
  }
}
