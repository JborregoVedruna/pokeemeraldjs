import type { GameConfig } from '../../domain/config/GameConfig';
import type { EasyChatData } from '../../domain/easychat/EasyChat';
import { wordText } from '../../domain/easychat/EasyChat';
import { NATURES } from '../../domain/pokemon/Nature';
import type { MoveId } from '../../domain/pokemon/Move';
import type { SpeciesId } from '../../domain/pokemon/Species';
import { trainerFlag, TrainerId, type Trainer, type TrainerPokemonTemplate } from '../../domain/trainer/Trainer';
import {
  initialTrainerHillState, trainerHillPrize, trainerHillSpeech, trainerHillTimeParts, trainerHillTimer,
  type TrainerHillData, type TrainerHillState, type TrainerHillTrainerData,
} from '../../domain/trainerhill/TrainerHill';
import { WorldMap } from '../../domain/world/WorldMap';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';

type HillConfig = NonNullable<GameConfig['trainerHill']>;

/** Lo que devuelve una función de CallTrainerHillFunction al script: VAR_RESULT y STR_VAR_n. */
export interface TrainerHillCallResult {
  readonly result?: number;
  readonly strVars?: Readonly<Record<number, string>>;
}

/** El texto de un entrenador de la Colina (CopyTrainerHillTrainerText). */
export type TrainerHillTextKind = 'before' | 'win' | 'lose' | 'after';

/**
 * La Colina Entrenador (trainer_hill.c): el estado del reto, el reloj, los pisos que se generan según el modo, los
 * entrenadores (fichas hechas al vuelo al nivel más alto del equipo) y las funciones de CallTrainerHillFunction.
 */
export class TrainerHillService {
  private data: Promise<TrainerHillData | null> | null = null;
  private easyChat: Promise<EasyChatData | null> | null = null;

  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    /** Tiempo de juego ahora (ms): el reloj del reto solo corre mientras se juega. */
    private readonly playTimeMs: () => number,
  ) {}

  /** Los datos de la Colina, leídos una sola vez; `null` si el juego no la tiene. */
  private hill(): Promise<TrainerHillData | null> {
    this.data ??= this.repository.getTrainerHill?.().catch(() => null) ?? Promise.resolve(null);
    return this.data;
  }

  /** Las palabras del chat fácil, para lo que dicen los entrenadores. */
  private words(): Promise<EasyChatData | null> {
    this.easyChat ??= this.repository.getEasyChat?.().catch(() => null) ?? Promise.resolve(null);
    return this.easyChat;
  }

  /** El reto de la partida, o uno sin empezar. */
  private async state(): Promise<TrainerHillState> {
    const data = await this.hill();
    return this.session.requirePlayer().data.trainerHill ?? initialTrainerHillState(data?.maxTime ?? 215_999, data?.modes.length ?? 4);
  }

  /** Guarda el reto en la partida. */
  private save(state: TrainerHillState): void {
    this.session.player = this.session.requirePlayer().with({ trainerHill: state });
  }

  /** Para el reloj guardando lo que lleva (ClearTrainerHillVBlankCounter). */
  private stop(state: TrainerHillState, maxTime: number): TrainerHillState {
    return { ...state, timer: trainerHillTimer(state, this.playTimeMs(), maxTime), runningSince: null };
  }

  /** Piso de la Colina (0…) del mapa, o -1. */
  floorOf(config: HillConfig, mapId: string): number {
    return config.floorMaps.indexOf(mapId);
  }

  /** GetCurrentTrainerHillMapId != 0: la entrada, los pisos o la azotea. */
  isHillMap(config: HillConfig, mapId: string): boolean {
    return this.floorOf(config, mapId) >= 0 || mapId === config.entranceMap || mapId === config.roofMap;
  }

  /** InTrainerHillChallenge. */
  async inChallenge(config: HillConfig): Promise<boolean> {
    const player = this.session.requirePlayer();
    if (player.getVar(config.activeVar) === 0) return false;
    if ((await this.state()).spokeToOwner) return false;
    return this.isHillMap(config, String(player.mapId));
  }

  /**
   * GenerateTrainerHillFloorLayout + LoadTrainerHillObjectEventTemplates: en un piso, el layout del modo del reto con
   * sus dos entrenadores.
   */
  async applyFloor(config: HillConfig, map: WorldMap): Promise<WorldMap> {
    if (this.floorOf(config, map.id) < 0) return map;
    const modes = (await this.hill())?.modes ?? [];
    const mode = modes[(await this.state()).mode]?.mode ?? modes[0]?.mode;
    const variant = mode ? map.data.layouts?.[`HILL_${mode}`] : undefined;
    if (!variant) return map;
    return new WorldMap({
      ...map.data,
      tiles: variant.tiles,
      metatileIds: variant.metatileIds,
      tiledAsset: variant.tiledAsset,
      events: variant.events ?? [],
    });
  }

  /** Los datos de un entrenador de la Colina por su identificador, o `null`. */
  private async trainerData(id: string): Promise<{ readonly trainer: TrainerHillTrainerData } | null> {
    const data = await this.hill();
    for (const mode of data?.modes ?? []) {
      for (const floor of mode.floors) {
        const trainer = floor.trainers.find((t) => t.id === id);
        if (trainer) return { trainer };
      }
    }
    return null;
  }

  /**
   * La ficha de un entrenador de la Colina: sus tres Pokémon (CreateBattleTowerMon) al nivel más alto del equipo del
   * jugador (SetTrainerHillMonLevel), con la habilidad de su hueco y la naturaleza de su personalidad; sin dinero.
   */
  async trainer(config: HillConfig, id: string): Promise<Trainer | null> {
    const found = await this.trainerData(id);
    if (!found) return null;
    const t = found.trainer;
    const level = Math.max(1, ...this.session.requirePlayer().data.party.filter((m) => !m.isEgg).map((m) => m.level));
    const party: TrainerPokemonTemplate[] = [];
    for (const mon of t.mons) {
      const species = await this.repository.getSpecies(mon.speciesId as SpeciesId).catch(() => null);
      const ability = species?.abilities[mon.abilityNum] ?? species?.abilities[0];
      party.push({
        speciesId: mon.speciesId as SpeciesId,
        level,
        nickname: mon.nickname,
        ...(mon.heldItemId ? { heldItemId: mon.heldItemId as never } : {}),
        ...(ability ? { abilityId: String(ability) } : {}),
        nature: NATURES[mon.personality % NATURES.length] ?? 'hardy',
        ivs: mon.ivs,
        evs: mon.evs,
        moves: mon.moves as MoveId[],
      });
    }
    return {
      id: TrainerId(t.id),
      trainerClass: t.trainerClass,
      name: t.name,
      gender: t.gender,
      party,
      items: [],
      aiFlags: config.aiFlags,
      doubleBattle: false,
      baseReward: 0,
      sprite: t.sprite,
      introText: null,
      defeatText: null,
      encounterMusic: t.encounterMusic,
      battleMusic: config.battleMusic,
      multiHalfParty: false,
    };
  }

  /** CopyTrainerHillTrainerText + FrontierSpeechToString: la frase del entrenador, en páginas del cuadro de texto. */
  async speech(id: string, kind: TrainerHillTextKind): Promise<string[]> {
    const found = await this.trainerData(id);
    const easyChat = await this.words();
    if (!found || !easyChat) return [];
    const words = found.trainer.speech[kind].map((w) => wordText(easyChat, w));
    // 204 píxeles de la ventana; la fuente normal mide unos 6 de media por carácter. Páginas de dos líneas: en tres
    // líneas, la tercera va tras la espera (CHAR_PROMPT_SCROLL).
    const lines = trainerHillSpeech(words, (line) => line.length * 6 <= 204);
    return lines.length <= 2 ? [lines.join('\n')].filter(Boolean) : [lines.slice(0, 2).join('\n'), lines.slice(2).join('\n')];
  }

  /** El id del entrenador de un objeto del piso (LocalIdToHillTrainerId). */
  trainerIdOf(localId: number): string | null {
    const object = this.session.objects.get(localId);
    return object?.event.kind === 'trainer' ? object.event.trainerId ?? null : null;
  }

  /** Las flags de vencido de todos los entrenadores de la Colina (gSaveBlock2Ptr->frontier.trainerFlags). */
  private async allTrainerFlags(): Promise<string[]> {
    const data = await this.hill();
    return (data?.modes ?? []).flatMap((m) => m.floors.flatMap((f) => f.trainers.map((t) => trainerFlag(t.id))));
  }

  /** El premio de GiveChallengePrize: null si ya se dio o el reto no tiene los cuatro pisos. */
  async prize(config: HillConfig): Promise<string | null> {
    const data = await this.hill();
    const state = await this.state();
    const mode = data?.modes[state.mode];
    if (!data || !mode || mode.numFloors !== config.floorMaps.length || state.receivedPrize) return null;
    const timer = trainerHillTimer(state, this.playTimeMs(), data.maxTime);
    return trainerHillPrize(data, state.mode, timer, this.session.requirePlayer().hasFlag(config.gameClearFlag), config.expertMode);
  }

  /** Apunta que ya se ha dado el premio. */
  async markPrizeReceived(): Promise<void> {
    this.save({ ...(await this.state()), receivedPrize: true, savedGame: false });
  }

  /** Los mejores tiempos de cada modo (PrintOnTrainerHillRecordsWindow). */
  async records(): Promise<{ readonly minutes: number; readonly seconds: number; readonly fraction: number }[]> {
    const data = await this.hill();
    const state = await this.state();
    return state.times.map((t) => trainerHillTimeParts(t, data?.maxTime ?? 215_999));
  }

  /** sHillFunctions[gSpecialVar_0x8004]: las funciones de la Colina que no necesitan la pantalla. */
  async call(config: HillConfig, fn: number, arg: number): Promise<TrainerHillCallResult> {
    const data = await this.hill();
    const maxTime = data?.maxTime ?? 215_999;
    const f = config.functions;
    let state = await this.state();
    const pad = (n: number, width: number, zeros: boolean): string => (zeros ? String(n).padStart(width, '0') : String(n).padStart(width, ' '));
    switch (fn) {
      case f.start: {
        // TrainerHillStartChallenge: el reloj desde 0, sin hablar con el dueño, sin premio y sin vencidos.
        const flags = new Set(await this.allTrainerFlags());
        const player = this.session.requirePlayer();
        this.session.player = player.with({ flags: player.data.flags.filter((x) => !flags.has(x)) });
        this.session.lastBattleOutcome = null;
        this.save({ ...state, timer: 0, runningSince: this.playTimeMs(), spokeToOwner: false, checkedFinalTime: false, receivedPrize: false });
        return {};
      }
      case f.getOwnerState: {
        state = this.stop(state, maxTime);
        const result = (state.spokeToOwner ? 1 : 0) + (state.receivedPrize && state.checkedFinalTime ? 1 : 0);
        this.save({ ...state, spokeToOwner: true });
        return { result };
      }
      case f.checkFinalTime: {
        state = this.stop(state, maxTime);
        if (state.checkedFinalTime) return { result: 2 };
        if (state.bestTime > state.timer) {
          const times = [...state.times];
          times[state.mode] = state.timer;
          this.save({ ...state, bestTime: state.timer, times, checkedFinalTime: true });
          return { result: 0 };
        }
        this.save({ ...state, checkedFinalTime: true });
        return { result: 1 };
      }
      case f.resumeTimer:
        // TrainerHillResumeTimer: si aún no se habló con el dueño, el reloj sigue (o se queda en el máximo).
        if (!state.spokeToOwner && state.runningSince === null) {
          this.save(state.timer >= maxTime ? { ...state, timer: maxTime } : { ...state, runningSince: this.playTimeMs() });
        }
        return {};
      case f.setLost:
        this.save({ ...state, hasLost: true });
        return {};
      case f.getChallengeStatus:
        if (state.hasLost) {
          this.save({ ...state, hasLost: false });
          return { result: config.statusLost };
        }
        return { result: config.statusNormal };
      case f.getChallengeTime: {
        const t = trainerHillTimeParts(trainerHillTimer(state, this.playTimeMs(), maxTime), maxTime);
        return { strVars: { 0: pad(t.minutes, 2, false), 1: pad(t.seconds, 2, false), 2: pad(t.fraction, 2, true) } };
      }
      case f.getAllFloorsUsed: {
        const mode = data?.modes[state.mode];
        if (mode && mode.numFloors !== config.floorMaps.length) return { result: 0, strVars: { 0: String(mode.numFloors) } };
        return { result: 1 };
      }
      case f.getInEreaderMode:
        return { result: 0 };
      case f.inChallenge:
        return { result: (await this.inChallenge(config)) ? 1 : 0 };
      case f.setAllTrainerFlags: {
        // SetAllTrainerFlags (trainerFlags = 0xFF): los de todos los pisos, vencidos.
        let player = this.session.requirePlayer();
        for (const flag of await this.allTrainerFlags()) player = player.setFlag(flag);
        this.session.player = player;
        return {};
      }
      case f.getGameSaved:
        return { result: state.savedGame ? 1 : 0 };
      case f.setGameSaved:
        this.save({ ...state, savedGame: true });
        return {};
      case f.clearGameSaved:
        this.save({ ...state, savedGame: false });
        return {};
      case f.getWon:
        return { result: state.hasLost ? 0 : 1 };
      case f.setMode:
        // TrainerHillSetMode: el modo de VAR_0x8005 y su mejor tiempo.
        this.save({ ...state, mode: arg, bestTime: state.times[arg] ?? maxTime });
        return {};
      default:
        return {};
    }
  }
}
