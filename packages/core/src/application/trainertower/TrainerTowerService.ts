import type { GameConfig } from '../../domain/config/GameConfig';
import { wordText, type EasyChatData } from '../../domain/easychat/EasyChat';
import type { MoveId } from '../../domain/pokemon/Move';
import { NATURES } from '../../domain/pokemon/Nature';
import type { SpeciesId } from '../../domain/pokemon/Species';
import { TrainerId, type Trainer, type TrainerPokemonTemplate } from '../../domain/trainer/Trainer';
import { trainerHillSpeech, trainerHillTimeParts, trainerHillTimer, type TrainerHillState } from '../../domain/trainerhill/TrainerHill';
import { initialTrainerTower, towerTeam, type TowerFloorData, type TowerRecord, type TrainerTowerData, type TrainerTowerState } from '../../domain/trainertower/TrainerTower';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { GameSession } from '../session/GameSession';

type TowerConfig = NonNullable<GameConfig['trainerTower']>;

/** Lo que hay que hacer tras una función de la Torre: variables, textos, cambiar el plano del piso, música, objeto o combate. */
export interface TowerOutcome {
  readonly result?: number;
  readonly strVars?: Readonly<Record<number, string>>;
  readonly layout?: string;
  readonly music?: string;
  readonly battle?: { readonly trainer: Trainer; readonly defeat: readonly string[] };
}

/**
 * La Torre Entrenador (trainer_tower.c): las funciones que llaman sus scripts (CallTrainerTowerFunc), el reloj, los pisos
 * superados, los entrenadores y el premio.
 */
export class TrainerTowerService {
  private data: Promise<TrainerTowerData | null> | null = null;
  private words: Promise<EasyChatData | null> | null = null;

  constructor(private readonly session: GameSession, private readonly repository: IDataRepositoryPort, private readonly playTimeMs: () => number) {}

  /** Los datos de la Torre Entrenador, leídos una sola vez; `null` si el juego no la tiene. */
  private load(): Promise<TrainerTowerData | null> {
    return (this.data ??= this.repository.getTrainerTower?.().catch(() => null) ?? Promise.resolve(null));
  }

  /** El reto de la partida, o uno sin empezar. */
  private state(data: TrainerTowerData): TrainerTowerState {
    return this.session.requirePlayer().data.trainerTower ?? initialTrainerTower(data.challenges.length, data.maxTime);
  }

  /** Guarda el reto, con esos cambios en el récord del modo que se juega. */
  private save(state: TrainerTowerState, change: Partial<TowerRecord>): void {
    const records = state.records.map((r, i) => (i === state.challenge ? { ...r, ...change } : r));
    this.session.player = this.session.requirePlayer().with({ trainerTower: { ...state, records } });
  }

  /** El tiempo que lleva, sin pasar del máximo. */
  private timer(record: TowerRecord, maxTime: number): number {
    return trainerHillTimer(record as unknown as TrainerHillState, this.playTimeMs(), maxTime);
  }

  /** El piso en el que se está (0…), o -1. */
  private floorIndex(config: TowerConfig): number {
    return config.floorMaps.indexOf(String(this.session.requireMap().id));
  }

  /** El piso en el que está, o `null`. */
  private floor(data: TrainerTowerData, config: TowerConfig, state: TrainerTowerState): TowerFloorData | null {
    return data.challenges[state.challenge]?.[Math.max(0, this.floorIndex(config))] ?? null;
  }

  /** TT_ConvertEasyChatMessageToString: seis palabras en dos líneas (o en tres si no caben en 196 píxeles). */
  private async speech(words: readonly number[] | undefined): Promise<string> {
    const chat = await (this.words ??= this.repository.getEasyChat?.().catch(() => null) ?? Promise.resolve(null));
    if (!chat || !words) return '';
    const lines = trainerHillSpeech(words.map((w) => wordText(chat, w)), (line) => line.length * 6 <= 196);
    return lines.length <= 2 ? lines.join('\n') : `${lines[0]}\n${lines[1]}\\l${lines[2]}`;
  }

  /** Los mejores tiempos de cada reto (PrintTrainerTowerRecords). */
  async records(): Promise<{ readonly minutes: number; readonly seconds: number; readonly fraction: number }[]> {
    const data = await this.load();
    return data ? this.state(data).records.map((r) => trainerHillTimeParts(r.bestTime, data.maxTime)) : [];
  }

  /** El premio que toca, o null si ya se dio. */
  async prize(): Promise<string | null> {
    const data = await this.load();
    if (!data) return null;
    const state = this.state(data);
    return state.records[state.challenge]?.receivedPrize ? null : data.challenges[state.challenge]?.[0]?.prize ?? null;
  }

  /** Apunta que ya se ha dado el premio. */
  async prizeGiven(): Promise<void> {
    const data = await this.load();
    if (data) this.save(this.state(data), { receivedPrize: true });
  }

  /** sTrainerTowerFunctions[VAR_0x8004]; `value`, las variables del script. */
  async call(config: TowerConfig, value: (name: string) => number): Promise<TowerOutcome> {
    const data = await this.load();
    if (!data) return {};
    let state = this.state(data);
    const record = state.records[state.challenge] ?? initialTrainerTower(1, data.maxTime).records[0]!;
    const f = config.functions;
    const floor = this.floor(data, config, state);
    const index = this.floorIndex(config);
    const kinds = ['single', 'double', 'knockout'] as const;
    switch (value('VAR_0x8004')) {
      case f['initFloor']: {
        // InitTrainerTowerFloor: el plano según la clase de piso y el gráfico de cada entrenador.
        if (!floor || index < 0) return { result: 3 };
        let player = this.session.requirePlayer();
        const [a, b, c] = floor.trainers;
        const gfx: [string, number | undefined][] = floor.kind === 'single' ? [['VAR_OBJ_GFX_ID_1', a?.gfx]]
          : floor.kind === 'double' ? [['VAR_OBJ_GFX_ID_0', a?.gfx], ['VAR_OBJ_GFX_ID_3', a?.gfx2]]
            : [['VAR_OBJ_GFX_ID_2', a?.gfx], ['VAR_OBJ_GFX_ID_0', b?.gfx], ['VAR_OBJ_GFX_ID_1', c?.gfx]];
        for (const [name, id] of gfx) if (id !== undefined) player = player.setVar(name, id);
        this.session.player = player;
        const kind = kinds.indexOf(floor.kind);
        const layout = config.layouts[index]?.[kind];
        return { result: kind, ...(layout ? { layout } : {}) };
      }
      case f['getSpeech']: {
        const speech = floor?.trainers[value('VAR_0x8006')]?.speech;
        const kind = value('VAR_0x8005');
        const words = kind === config.texts.intro ? speech?.before : kind === config.texts.playerLost ? speech?.win : kind === config.texts.playerWon ? speech?.lose : speech?.after;
        return { strVars: { 3: await this.speech(words) } };
      }
      case f['doBattle']: {
        const who = floor?.kind === 'knockout' ? value('VAR_TEMP_1') : 0;
        const trainer = floor ? await this.trainer(config, data, floor, record.floorsCleared, who) : null;
        return trainer ? { battle: { trainer, defeat: [await this.speech(floor?.trainers[who]?.speech.lose)].filter(Boolean) } } : { result: 1 };
      }
      case f['getChallengeType']:
        return value('VAR_0x8005') === 0 ? { result: Math.max(0, kinds.indexOf(floor?.kind ?? 'single')) } : {};
      case f['clearedFloor']:
        this.save(state, { floorsCleared: record.floorsCleared + 1 });
        return {};
      case f['getFloorCleared']:
        // GetFloorAlreadyCleared: solo se lucha en el siguiente piso sin superar.
        return { result: index === record.floorsCleared ? 0 : 1 };
      case f['startChallenge']: {
        const challenge = value('VAR_0x8005');
        state = { ...state, challenge: challenge < data.challenges.length ? challenge : 0 };
        this.save(state, { floorsCleared: 0, timer: 0, runningSince: this.playTimeMs(), spokeToOwner: false, checkedFinalTime: false });
        return {};
      }
      case f['getOwnerState']:
        this.save(state, { timer: this.timer(record, data.maxTime), runningSince: null, spokeToOwner: true });
        return { result: (record.spokeToOwner ? 1 : 0) + (record.receivedPrize && record.checkedFinalTime ? 1 : 0) };
      case f['checkFinalTime']: {
        if (record.checkedFinalTime) return { result: 2 };
        const time = this.timer(record, data.maxTime);
        const best = record.bestTime > time;
        this.save(state, { checkedFinalTime: true, ...(best ? { bestTime: time } : {}) });
        return { result: best ? 0 : 1 };
      }
      case f['resumeTimer']:
        if (!record.spokeToOwner && record.runningSince === null) this.save(state, record.timer >= data.maxTime ? { timer: data.maxTime } : { runningSince: this.playTimeMs() });
        return {};
      case f['setLost']:
        this.save(state, { hasLost: true });
        return {};
      case f['getChallengeStatus']:
        if (!record.hasLost) return { result: config.statusNormal };
        this.save(state, { hasLost: false });
        return { result: config.statusLost };
      case f['getTime']: {
        const t = trainerHillTimeParts(this.timer(record, data.maxTime), data.maxTime);
        return { strVars: { 0: String(t.minutes).padStart(2, ' '), 1: String(t.seconds).padStart(2, ' '), 2: String(t.fraction).padStart(2, '0') } };
      }
      case f['checkDoubles']:
        // GetMonsStateToDoubles: 0, dos o más pueden luchar; 1, solo se lleva uno; 2, solo uno puede.
        return { result: ((all: number, able: number) => (all === 1 ? 1 : able > 1 ? 0 : 2))(this.session.requirePlayer().data.party.length, this.session.requirePlayer().data.party.filter((m) => !m.isEgg && m.currentHp > 0).length) };
      case f['getNumFloors']:
      case f['shouldWarpToCounter']:
        return { result: 0 };
      case f['encounterMusic']: {
        const music = floor?.trainers[value('VAR_TEMP_1')]?.encounterMusic;
        return music ? { music } : {};
      }
      case f['getBeatChallenge']:
        return { result: record.spokeToOwner ? 1 : 0 };
      default:
        return {};
    }
  }

  /** La ficha del entrenador con el equipo de ese piso, al nivel más alto del equipo del jugador. */
  private async trainer(config: TowerConfig, data: TrainerTowerData, floor: TowerFloorData, cleared: number, who: number): Promise<Trainer | null> {
    const t = floor.trainers[who];
    if (!t) return null;
    const level = Math.max(1, ...this.session.requirePlayer().data.party.filter((m) => !m.isEgg).map((m) => m.level));
    const party: TrainerPokemonTemplate[] = [];
    for (const mon of towerTeam(data, floor, cleared, who)) {
      const species = await this.repository.getSpecies(mon.speciesId as SpeciesId).catch(() => null);
      const ability = species?.abilities[mon.abilityNum] ?? species?.abilities[0];
      party.push({
        speciesId: mon.speciesId as SpeciesId, level, nickname: mon.nickname, ...(mon.heldItemId ? { heldItemId: mon.heldItemId as never } : {}), ...(ability ? { abilityId: String(ability) } : {}),
        nature: NATURES[mon.personality % NATURES.length] ?? 'hardy', ivs: mon.ivs, evs: mon.evs, moves: mon.moves as MoveId[],
      });
    }
    return {
      id: TrainerId(`TRAINER_TOWER_${who}`), trainerClass: t.trainerClass, name: t.name, gender: t.gender, party, items: [], aiFlags: config.aiFlags, doubleBattle: floor.kind === 'double', baseReward: 0,
      sprite: t.sprite, introText: null, defeatText: null, encounterMusic: t.encounterMusic, battleMusic: config.battleMusic, multiHalfParty: false,
    };
  }
}
