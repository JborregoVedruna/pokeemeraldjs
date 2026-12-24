import type { GameConfig } from '../../domain/config/GameConfig';
import { EMPTY_FRONTIER, type FrontierState } from '../../domain/frontier/Frontier';
import type { GameSession } from '../session/GameSession';
import type { IRandomPort } from '../ports/driven/IRandomPort';

type FrontierConfig = NonNullable<GameConfig['frontier']>;
type ApprenticeConfig = NonNullable<FrontierConfig['apprentice']>;

/** Una pregunta del aprendiz (struct ApprenticeQuestion): `data` es el movimiento o el objeto propuesto. */
export interface ApprenticeQuestion {
  readonly questionId: number;
  readonly monId: number;
  readonly moveSlot: number;
  readonly suggestedChange: boolean;
  readonly data: string;
}

/** El aprendiz de ahora (struct PlayersApprentice). */
export interface PlayerApprentice {
  readonly id: number;
  /** APPRENTICE_LVL_MODE_*: 0 sin decir, 1 nivel 50, 2 abierto. */
  readonly lvlMode: number;
  readonly questionsAnswered: number;
  readonly leadMonId: number;
  /** Un bit por puesto: 1 si se eligió la segunda especie de la pareja. */
  readonly party: number;
  /** Por puesto, las dos especies a elegir (índices en su lista, de 4 bits cada uno). */
  readonly speciesIds: readonly number[];
  readonly questions: readonly ApprenticeQuestion[];
}

/** Un aprendiz guardado (struct Apprentice): sale en la Torre como rival. */
export interface SavedApprentice {
  readonly id: number;
  readonly lvlMode: number;
  readonly numQuestions: number;
  readonly number: number;
  readonly playerName: string;
  readonly playerId: number;
  readonly party: readonly { readonly species: string; readonly item: string | null; readonly moves: readonly string[] }[];
  readonly speechWon: readonly number[];
}

/** Lo que el servicio necesita de los datos: aprendizaje, MT y si el movimiento vale para el aprendiz. */
export interface ApprenticeHelpers {
  readonly levelUp: (species: string) => readonly { readonly level: number; readonly move: string }[];
  readonly canLearn: (species: string, move: string) => boolean;
  /** Los movimientos de las MT/MO en su orden (GetTMHMMoveId(1…NUM_ALL_MACHINES)). */
  readonly machines: readonly string[];
  readonly validMove: (move: string) => boolean;
  readonly speciesName: (species: string) => string;
  readonly moveName: (move: string) => string;
  readonly itemName: (item: string) => string;
  readonly speech: (words: readonly number[]) => Promise<string>;
  /** Un texto del juego por su clave (gText_Lv50…). */
  readonly text: (key: string) => string;
}

/** Lo que pide el runner tras una función del aprendiz. */
export interface ApprenticeCallResult {
  readonly temps?: Readonly<Record<string, number>>;
  readonly strVars?: Readonly<Record<number, string>>;
  /** APPRENTICE_FUNC_MENU: el menú (sin B) con su esquina. */
  readonly menu?: { readonly options: readonly string[]; readonly left: number; readonly top: number; readonly optionKeys?: readonly string[] };
  /** APPRENTICE_FUNC_PRINT_MSG: el texto (etiqueta) y si espera A o B al acabar. */
  readonly message?: { readonly label: string; readonly waitButton: boolean };
  /** APPRENTICE_FUNC_OPEN_BAG. */
  readonly openBag?: boolean;
}

const MULTI_PARTY_SIZE = 3;
const MAX_MON_MOVES = 4;
const MAX_LEVEL_50 = 50;
/** Aunque sea nivel abierto, los movimientos se leen hasta el 60 (GetLatestLearnedMoves). */
const OPEN_LEVEL_MOVES = 60;

const EMPTY_APPRENTICE: PlayerApprentice = { id: 0, lvlMode: 0, questionsAnswered: 0, leadMonId: 0, party: 0, speciesIds: [0, 0, 0], questions: [] };

/**
 * El Aprendiz del vestíbulo de la Torre Batalla (apprentice.c): pide que le enseñen, el modo de nivel, elegir sus tres
 * Pokémon de dos en dos y luego, al azar, qué movimiento, qué objeto, quién va primero y su frase al ganar; al acabar se
 * guarda (hasta cuatro) y sale en la Torre (individual, en su modo) en la racha que dice cuántas preguntas respondió.
 */
export class ApprenticeService {
  /** gApprenticeQuestionData: la pregunta en curso. */
  private question: { speciesId: string; altSpeciesId: string; move1: string; move2: string } | null = null;

  constructor(
    private readonly session: GameSession,
    private readonly random: IRandomPort,
  ) {}

  private roll = (n: number): number => this.random.nextInt(Math.max(1, n));

  /** El Frente Batalla de la partida. */
  private state(): FrontierState {
    return this.session.requirePlayer().data.frontier ?? EMPTY_FRONTIER;
  }

  /** Guarda datos sueltos del Frente en la partida. */
  private setExtra(values: Readonly<Record<string, unknown>>): void {
    const s = this.state();
    this.session.player = this.session.requirePlayer().with({ frontier: { ...s, extra: { ...(s.extra ?? {}), ...values } } });
  }

  /** El aprendiz al que se enseña ahora (PLAYER_APPRENTICE). */
  get current(): PlayerApprentice {
    return (this.state().extra?.['apprentice'] as PlayerApprentice | undefined) ?? EMPTY_APPRENTICE;
  }

  /** Guarda el aprendiz de ahora. */
  private setCurrent(a: PlayerApprentice): void {
    this.setExtra({ apprentice: a });
  }

  /** Los aprendices ya formados, que salen luego en la Torre. */
  get saved(): readonly (SavedApprentice | null)[] {
    return (this.state().extra?.['apprentices'] as (SavedApprentice | null)[] | undefined) ?? [];
  }

  /** Guarda los aprendices ya formados. */
  private setSaved(list: readonly (SavedApprentice | null)[]): void {
    this.setExtra({ apprentices: list });
  }

  /** La lista en otro orden, al azar (Shuffle de random.c). */
  private shuffle<T>(list: T[]): T[] {
    // Shuffle (random.c): de atrás hacia delante con Random() % (i + 1).
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.roll(i + 1);
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  }

  /** APPRENTICE_SPECIES_ID: la especie (índice en su lista) del puesto. */
  private speciesIndex(a: PlayerApprentice, monId: number): number {
    if (monId >= MULTI_PARTY_SIZE) return 0;
    return ((a.speciesIds[monId] ?? 0) >> (((a.party >> monId) & 1) << 2)) & 0xf;
  }

  /** La especie de uno de los Pokémon entre los que elige el aprendiz. */
  private speciesOf(cfg: ApprenticeConfig, a: PlayerApprentice, monId: number): string {
    return cfg.apprentices[a.id]?.species[this.speciesIndex(a, monId)] ?? '';
  }

  /** CURRENT_QUESTION_NUM. */
  private currentQuestion(a: PlayerApprentice): number {
    return a.questionsAnswered - MULTI_PARTY_SIZE;
  }

  /** Cuántas preguntas hay antes de la de la frase (o el máximo). */
  private numQuestions(cfg: ApprenticeConfig, a: PlayerApprentice): number {
    let n = 0;
    while (n < a.questions.length && a.questions[n]?.questionId !== cfg.questionIds.winSpeech) n++;
    return n;
  }

  /** SetApprenticeId: uno al azar distinto del último guardado (el primero, de sInitialApprenticeIds). */
  private newId(cfg: ApprenticeConfig): number {
    const last = this.saved[0];
    for (let guard = 0; guard < 100; guard++) {
      const id = !last || last.number === 0 ? cfg.initialIds[this.roll(cfg.initialIds.length)] ?? 0 : this.roll(cfg.apprentices.length);
      if (!last || id !== last.id) return id;
    }
    return 0;
  }

  /** Script_ResetPlayerApprentice: un aprendiz nuevo, sin nada respondido. */
  reset(cfg: ApprenticeConfig): void {
    this.setCurrent({ ...EMPTY_APPRENTICE, id: this.newId(cfg), questions: [] });
  }

  /** GetLatestLearnedMoves: los cuatro últimos de su aprendizaje hasta el nivel 50 (o 60 en abierto), del último al primero. */
  private latestMoves(h: ApprenticeHelpers, a: PlayerApprentice, species: string): string[] {
    const level = a.lvlMode === 1 ? MAX_LEVEL_50 : OPEN_LEVEL_MOVES;
    const learnset = h.levelUp(species);
    let i = 0;
    while (i < learnset.length && (learnset[i]?.level ?? 0) <= level) i++;
    const n = Math.min(i, MAX_MON_MOVES);
    const moves: string[] = ['', '', '', ''];
    for (let j = 0; j < n; j++) moves[j] = learnset[i - 1 - j]?.move ?? '';
    return moves;
  }

  /** GetRandomAlternateMove: una MT que no esté entre las de nivel, o uno de nivel que no sea de los cuatro últimos. */
  private alternateMove(cfg: ApprenticeConfig, h: ApprenticeHelpers, a: PlayerApprentice, monId: number, used: string[][], counter: number): string {
    const species = this.speciesOf(cfg, a, monId);
    const learnset = h.levelUp(species);
    const level = a.lvlMode === 1 ? MAX_LEVEL_50 : OPEN_LEVEL_MOVES;
    let numLearnset = 0;
    while (numLearnset < learnset.length && (learnset[numLearnset]?.level ?? 0) <= level) numLearnset++;
    let needTms = false;
    let move = '';
    for (let tries = 0, guard = 0; tries < 5 && guard < 200; guard++) {
      if (this.roll(2) === 0 || needTms) {
        for (let g = 0; g < 500; g++) {
          move = h.machines[this.roll(h.machines.length)] ?? '';
          if (!move || !h.canLearn(species, move)) continue;
          const from = numLearnset <= MAX_MON_MOVES ? 0 : numLearnset - MAX_MON_MOVES;
          if (!learnset.slice(from, numLearnset).some((l) => l.move === move)) break;
        }
      } else {
        if (numLearnset <= MAX_MON_MOVES) {
          needTms = true;
          continue;
        }
        for (let g = 0; g < 500; g++) {
          move = learnset[this.roll(numLearnset - MAX_MON_MOVES)]?.move ?? '';
          if (!learnset.slice(numLearnset - MAX_MON_MOVES, numLearnset).some((l) => l.move === move)) break;
        }
      }
      // TrySetMove: no repetir un movimiento ya propuesto para ese Pokémon.
      const list = used[monId] ?? (used[monId] = []);
      if (!list.includes(move)) {
        list[counter] = move;
        if (h.validMove(move)) break;
        tries++;
      }
    }
    return move;
  }

  /** SetRandomQuestionData: el orden de las preguntas al azar y lo que pregunta cada una. */
  private randomizeQuestions(cfg: ApprenticeConfig, h: ApprenticeHelpers): void {
    const a = this.current;
    const partyOrder = this.shuffle([0, 1, 2]);
    const order = this.shuffle([...cfg.questionPossibilities]);
    const usedMoves: string[][] = [[], [], []];
    const usedSlots: number[][] = [[], [], []];
    let moveCounter = 0;
    let partySlot = 0;
    const questions: ApprenticeQuestion[] = [];
    for (let i = 0; i < order.length - 1; i++) {
      const questionId = order[i] ?? 0;
      let monId = 0;
      let moveSlot = 0;
      let data = '';
      if (questionId !== cfg.questionIds.whichFirst) {
        if (questionId === cfg.questionIds.whichMove) {
          // GetMonIdForQuestion: un Pokémon al azar con menos de tres preguntas de movimiento.
          for (let g = 0; g < 100; g++) {
            monId = this.roll(MULTI_PARTY_SIZE);
            if ((usedMoves[monId] ?? []).filter(Boolean).length <= MULTI_PARTY_SIZE) break;
          }
          let slot = 0;
          for (let g = 0; g < 100; g++) {
            slot = this.roll(MAX_MON_MOVES);
            if (!(usedSlots[monId] ?? []).slice(0, moveCounter + 1).includes(slot)) break;
          }
          (usedSlots[monId] ?? (usedSlots[monId] = []))[moveCounter] = slot;
          moveSlot = slot;
          data = this.alternateMove(cfg, h, a, monId, usedMoves, moveCounter);
          moveCounter++;
        } else if (questionId === cfg.questionIds.whatItem) {
          monId = partyOrder[partySlot++] ?? 0;
        }
      }
      questions.push({ questionId, monId, moveSlot, suggestedChange: false, data });
    }
    this.setCurrent({ ...a, questions });
  }

  /** GetDefaultMove: el movimiento de nivel de ese hueco, o el que ya se le propuso. */
  private defaultMove(cfg: ApprenticeConfig, h: ApprenticeHelpers, a: PlayerApprentice, monId: number, speciesIdx: number, moveSlot: number): string {
    if (a.questionsAnswered < MULTI_PARTY_SIZE) return '';
    const moves = this.latestMoves(h, a, cfg.apprentices[a.id]?.species[speciesIdx] ?? '');
    const n = this.numQuestions(cfg, a);
    for (let i = 0; i < n && i < this.currentQuestion(a); i++) {
      const q = a.questions[i];
      if (q && q.questionId === cfg.questionIds.whichMove && q.monId === monId && q.suggestedChange) moves[q.moveSlot] = q.data;
    }
    return moves[moveSlot] ?? '';
  }

  /** CallApprenticeFunction. */
  async call(config: FrontierConfig, temps: Readonly<Record<string, number>>, h: ApprenticeHelpers, gfxOf: (facilityClass: string) => number): Promise<ApprenticeCallResult> {
    const cfg = config.apprentice;
    if (!cfg) return {};
    const f = cfg.functions;
    const fn = temps['VAR_0x8004'] ?? 0;
    const v5 = temps['VAR_0x8005'] ?? 0;
    const v6 = temps['VAR_0x8006'] ?? 0;
    if (!this.state().extra?.['apprentice']) this.reset(cfg);
    let a = this.current;
    switch (fn) {
      case f['gaveLvlmode']:
        return { temps: { VAR_RESULT: a.lvlMode !== 0 ? 1 : 0 } };
      case f['setLvlmode']:
        this.setCurrent({ ...a, lvlMode: v5 });
        return {};
      case f['setId']:
        this.setCurrent({ ...a, id: this.newId(cfg) });
        return {};
      case f['shuffleSpecies']: {
        const order = this.shuffle(Array.from({ length: cfg.apprentices[a.id]?.species.length ?? 10 }, (_, i) => i));
        this.setCurrent({ ...a, speciesIds: [0, 1, 2].map((i) => (((order[i * 2] ?? 0) & 0xf) << 4) | ((order[i * 2 + 1] ?? 0) & 0xf)) });
        return {};
      }
      case f['randomizeQuestions']:
        this.randomizeQuestions(cfg, h);
        return {};
      case f['answeredQuestion']:
        this.setCurrent({ ...a, questionsAnswered: a.questionsAnswered + 1 });
        return {};
      case f['isFinalQuestion']: {
        const q = this.currentQuestion(a);
        return { temps: { VAR_RESULT: q < 0 ? 0 : q > a.questions.length - 1 || a.questions[q]?.questionId === cfg.questionIds.winSpeech ? 1 : 0 } };
      }
      case f['menu']:
        return this.menu(cfg, h, a, v5);
      case f['printMsg']:
        return { message: { label: this.messageLabel(cfg, a, v6), waitButton: v5 !== 0 } };
      case f['reset']:
        this.reset(cfg);
        return {};
      case f['checkGone']:
      case f['shouldLeave']:
        return { temps: { VAR_0x8004: 1 } };
      case f['getQuestion']: {
        const qs = cfg.questions;
        if (a.questionsAnswered < MULTI_PARTY_SIZE) return { temps: { VAR_RESULT: qs['whichMon'] ?? 2 } };
        const q = a.questions[this.currentQuestion(a)];
        if (!q || a.questionsAnswered > a.questions.length + MULTI_PARTY_SIZE - 1) return { temps: { VAR_RESULT: qs['winSpeech'] ?? 5 } };
        const r = q.questionId === cfg.questionIds.whatItem ? qs['whatItem'] : q.questionId === cfg.questionIds.whichMove ? qs['whichMove'] : q.questionId === cfg.questionIds.whichFirst ? qs['whichFirst'] : qs['winSpeech'];
        return { temps: { VAR_RESULT: r ?? 5 } };
      }
      case f['getNumPartyMons']:
        return { temps: { VAR_RESULT: a.questionsAnswered } };
      case f['setPartyMon']:
        if (v5) this.setCurrent({ ...a, party: a.party | (1 << v6) });
        return {};
      case f['initQuestionData']:
        this.initQuestion(cfg, h, a, v5);
        return {};
      case f['freeQuestionData']:
        this.question = null;
        return {};
      case f['bufferString']:
        return { strVars: { [v5]: await this.buffer(cfg, h, a, v6) } };
      case f['setMove']: {
        if (a.questionsAnswered < MULTI_PARTY_SIZE) return {};
        a = this.withQuestion(a, this.currentQuestion(a), { suggestedChange: v5 !== 0 });
        this.setCurrent(a);
        return {};
      }
      case f['setLeadMon']:
        this.setCurrent({ ...a, leadMonId: v5 });
        return {};
      case f['openBag']:
        return { openBag: true, temps: { VAR_0x8005: 0, VAR_RESULT: 0 } };
      case f['trySetHeldItem']:
        return {};
      case f['save']:
        this.save(cfg, h);
        return {};
      case f['setGfxSaved']: {
        const s = this.saved[0];
        if (s) this.session.player = this.session.requirePlayer().setVar('VAR_OBJ_GFX_ID_0', gfxOf(cfg.apprentices[s.id]?.facilityClass ?? ''));
        return {};
      }
      case f['setGfx']:
        this.session.player = this.session.requirePlayer().setVar('VAR_OBJ_GFX_ID_0', gfxOf(cfg.apprentices[a.id]?.facilityClass ?? ''));
        return {};
      case f['shiftSaved']:
        this.shiftSaved(cfg);
        return {};
      default:
        return {};
    }
  }

  /** TrySetApprenticeHeldItem con el objeto elegido en la mochila (VAR_0x8005): FALSE si ya se propuso para otro. */
  trySetHeldItem(cfg: ApprenticeConfig, item: string): boolean {
    const a = this.current;
    if (a.questionsAnswered < MULTI_PARTY_SIZE) return false;
    const cur = this.currentQuestion(a);
    const n = this.numQuestions(cfg, a);
    for (let i = 0; i < n && i < cur; i++) {
      const q = a.questions[i];
      if (q?.questionId !== cfg.questionIds.whatItem || !q.suggestedChange) continue;
      if (q.data === item) {
        this.setCurrent(this.withQuestion(a, cur, { suggestedChange: false, data: item }));
        return false;
      }
    }
    this.setCurrent(this.withQuestion(a, cur, { suggestedChange: true, data: item }));
    return true;
  }

  /** El aprendiz con esos cambios en una de sus preguntas. */
  private withQuestion(a: PlayerApprentice, index: number, patch: Partial<ApprenticeQuestion>): PlayerApprentice {
    return { ...a, questions: a.questions.map((q, i) => (i === index ? { ...q, ...patch } : q)) };
  }

  /** InitQuestionData: las dos especies, o la especie y los dos movimientos, o la especie del objeto. */
  private initQuestion(cfg: ApprenticeConfig, h: ApprenticeHelpers, a: PlayerApprentice, which: number): void {
    const species = cfg.apprentices[a.id]?.species ?? [];
    const q = { speciesId: '', altSpeciesId: '', move1: '', move2: '' };
    const cur = this.currentQuestion(a);
    const count = this.numQuestions(cfg, a);
    const question = a.questions[cur];
    const indexNoCond = (monId: number): number => ((a.speciesIds[monId] ?? 0) >> (((a.party >> monId) & 1) << 2)) & 0xf;
    if (which === cfg.questions['whichMon'] && a.questionsAnswered < MULTI_PARTY_SIZE) {
      const ids = a.speciesIds[a.questionsAnswered] ?? 0;
      q.altSpeciesId = species[ids >> 4] ?? '';
      q.speciesId = species[ids & 0xf] ?? '';
    } else if (which === cfg.questions['whichMove'] && a.questionsAnswered >= MULTI_PARTY_SIZE && a.questionsAnswered < count + MULTI_PARTY_SIZE && question?.questionId === cfg.questionIds.whichMove) {
      const idx = indexNoCond(question.monId);
      q.speciesId = species[idx] ?? '';
      q.move1 = this.defaultMove(cfg, h, a, question.monId, idx, question.moveSlot);
      q.move2 = question.data;
    } else if (which === cfg.questions['whatItem'] && a.questionsAnswered >= MULTI_PARTY_SIZE && a.questionsAnswered < count + MULTI_PARTY_SIZE && question?.questionId === cfg.questionIds.whatItem) {
      q.speciesId = species[indexNoCond(question.monId)] ?? '';
    }
    this.question = q;
  }

  /** ApprenticeBufferString. */
  private async buffer(cfg: ApprenticeConfig, h: ApprenticeHelpers, a: PlayerApprentice, what: number): Promise<string> {
    const b = cfg.buffs;
    const q = this.question;
    if (what === b['species1'] || what === b['species3']) return q ? h.speciesName(q.speciesId) : '';
    if (what === b['species2']) return q ? h.speciesName(q.altSpeciesId) : '';
    if (what === b['move1']) return q ? h.moveName(q.move1) : '';
    if (what === b['move2']) return q ? h.moveName(q.move2) : '';
    if (what === b['item']) return h.itemName(a.questions[this.currentQuestion(a)]?.data ?? '');
    if (what === b['name']) return cfg.apprentices[a.id]?.name ?? '';
    if (what === b['level']) return h.text(a.lvlMode === 1 ? 'gText_Lv50' : 'gText_OpenLevel');
    if (what === b['winSpeech']) return h.speech(this.saved[0]?.speechWon ?? []);
    if (what === b['leadMonSpecies']) return h.speciesName(this.speciesOf(cfg, a, a.leadMonId));
    return '';
  }

  /** CreateApprenticeMenu: las opciones del menú (sin B) y su esquina. */
  private menu(cfg: ApprenticeConfig, h: ApprenticeHelpers, a: PlayerApprentice, which: number): ApprenticeCallResult {
    const asks = cfg.asks;
    const key = Object.entries(asks).find(([, v]) => v === which)?.[0] ?? '';
    const m = cfg.menus[key];
    if (!m) return { temps: { VAR_RESULT: 0 } };
    if (which === asks['3species']) return { menu: { options: [0, 1, 2].map((i) => h.speciesName(this.speciesOf(cfg, a, i))), left: m.left, top: m.top } };
    if (which === asks['2species']) {
      if (a.questionsAnswered >= MULTI_PARTY_SIZE || !this.question) return { temps: { VAR_RESULT: 0 } };
      return { menu: { options: [h.speciesName(this.question.speciesId), h.speciesName(this.question.altSpeciesId)], left: m.left, top: m.top } };
    }
    if (which === asks['moves']) return { menu: { options: [h.moveName(this.question?.move1 ?? ''), h.moveName(this.question?.move2 ?? '')], left: m.left, top: m.top } };
    return { menu: { options: [], optionKeys: m.strings, left: m.left, top: m.top } };
  }

  /** PrintApprenticeMessage: el texto de APPRENTICE_MSG_* del aprendiz de ahora. */
  private messageLabel(cfg: ApprenticeConfig, a: PlayerApprentice, msg: number): string {
    const m = cfg.messages;
    const t = cfg.texts;
    const pick = (list: readonly (readonly string[])[], i: number): string => list[a.id]?.[i] ?? '';
    if (msg === m['whichMon']) return pick(t.whichMon, 0);
    if (msg === m['thanksMon']) return pick(t.whichMon, 1);
    if (msg === m['whichMove']) return pick(t.whichMove, 0);
    if (msg === m['thanksMove']) return pick(t.whichMove, 1);
    if (msg === m['whichMonFirst']) return pick(t.whichMonFirst, 0);
    if (msg === m['thanksMonFirst']) return pick(t.whichMonFirst, 1);
    if (msg === m['whatHeldItem']) return pick(t.heldItem, 0);
    if (msg === m['pickWinSpeech']) return pick(t.pickWinSpeech, 0);
    if (msg === m['thanksHeldItem']) return pick(t.heldItem, 3);
    if (msg === m['holdNothing']) return pick(t.heldItem, 1);
    if (msg === m['itemAlreadySuggested']) return pick(t.heldItem, 4);
    if (msg === m['thanksNoHeldItem']) return pick(t.heldItem, 2);
    if (msg === m['thanksWinSpeech']) return pick(t.pickWinSpeech, 1);
    if (msg === m['pleaseTeach']) return pick(t.firstMeeting, 0);
    if (msg === m['reject']) return pick(t.firstMeeting, 1);
    if (msg === m['whichLvlMode']) return pick(t.firstMeeting, 2);
    if (msg === m['thanksLvlMode']) return pick(t.firstMeeting, 3);
    return '';
  }

  /** La frase al ganar que escribe el jugador (EASY_CHAT_TYPE_APPRENTICE), en el guardado 0. */
  setWinSpeech(words: readonly number[]): void {
    const list = [...this.saved];
    const first = list[0] ?? this.blankSaved();
    list[0] = { ...first, speechWon: [...words] };
    this.setSaved(list);
  }

  /** Un hueco de aprendiz sin nadie. */
  private blankSaved(): SavedApprentice {
    return { id: 0, lvlMode: 0, numQuestions: 0, number: 0, playerName: '', playerId: 0, party: [], speechWon: [] };
  }

  /** ShiftSavedApprentices: el guardado 0 pasa a un hueco libre o sustituye al del jugador con menos número. */
  private shiftSaved(cfg: ApprenticeConfig): void {
    const list = [...this.saved];
    while (list.length < cfg.count) list.push(null);
    const first = list[0];
    if (!first || !first.playerName) return;
    for (let i = 0; i < cfg.count - 1; i++) {
      if (!list[i + 1]?.playerName) {
        list[i + 1] = first;
        this.setSaved(list);
        return;
      }
    }
    const playerId = this.session.requirePlayer().data.trainerId;
    let best = 0xffff;
    let idx = -1;
    for (let i = 1; i < cfg.count; i++) {
      const s = list[i];
      if (s && s.playerId === playerId && s.number < best) {
        best = s.number;
        idx = i;
      }
    }
    if (idx > 0) list[idx] = first;
    this.setSaved(list);
  }

  /** SaveApprentice + SaveApprenticeParty: el aprendiz de ahora al guardado 0, con su equipo según las respuestas. */
  private save(cfg: ApprenticeConfig, h: ApprenticeHelpers): void {
    const a = this.current;
    const player = this.session.requirePlayer();
    const list = [...this.saved];
    const prev = list[0] ?? this.blankSaved();
    const numQuestions = this.numQuestions(cfg, a);
    const mons: { species: string; item: string | null; moves: string[] }[] = [];
    // El orden del equipo empieza por el que va primero.
    const slotOf: number[] = [];
    for (let i = 0, j = a.leadMonId; i < MULTI_PARTY_SIZE; i++, j = (j + 1) % MULTI_PARTY_SIZE) slotOf[j] = i;
    for (let i = 0; i < MULTI_PARTY_SIZE; i++) {
      const species = this.speciesOf(cfg, a, i);
      mons[slotOf[i] ?? i] = { species, item: null, moves: this.latestMoves(h, a, species) };
    }
    for (const q of a.questions.slice(0, numQuestions)) {
      const mon = mons[slotOf[q.monId] ?? q.monId];
      if (!mon || !q.suggestedChange) continue;
      if (q.questionId === cfg.questionIds.whatItem) mon.item = q.data;
      else if (q.questionId === cfg.questionIds.whichMove) mon.moves[q.moveSlot] = q.data;
    }
    list[0] = {
      id: a.id, lvlMode: a.lvlMode, numQuestions,
      number: prev.number < 255 ? prev.number + 1 : prev.number,
      playerName: player.data.name, playerId: player.data.trainerId,
      party: mons.map((m) => ({ ...m, moves: m.moves.filter(Boolean) })),
      speechWon: prev.speechWon,
    };
    this.setSaved(list);
  }

  /** Los guardados que pueden salir en este combate de la Torre (individual, su modo y la racha de sus preguntas). */
  towerCandidates(cfg: ApprenticeConfig, winStreak: number, lvlMode: number): number[] {
    return this.saved.map((s, i) => (s && s.lvlMode !== 0 && cfg.challengeThreshold[s.numQuestions] === winStreak && s.lvlMode - 1 === lvlMode ? i : -1)).filter((i) => i >= 0);
  }
}
