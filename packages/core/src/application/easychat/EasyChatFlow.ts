import { EMPTY_INTERVIEWERS } from '../../domain/tv/Interviewers';
import type { SpecialAction } from '../../domain/scripting/SpecialActions';
import { EMPTY_GAME_CONFIG, type GameConfig } from '../../domain/config/GameConfig';
import { newRotatingNpc } from '../../domain/npc/RotatingNpc';
import { EC_EMPTY_WORD, availableGroups, phraseText, samePhrase, wordText, type EasyChatData, type EasyChatWord } from '../../domain/easychat/EasyChat';
import {
  initTrendyPhrases,
  isTrendyPhraseBoring,
  trendyPhraseVariant,
  trySetTrendyPhrase,
  type TrendyPhrase,
  type TrendyPhraseAction,
} from '../../domain/easychat/TrendyPhrase';
import { PASSWORD_WORDS, passwordGroups, passwordReward } from '../../domain/passwords/Passwords';
import { text as t } from '../../shared/Texts';
import type { ScriptRun } from '../../domain/scripting/ScriptEngine';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';

/** Lo que contesta una contraseña que no vale. */
const WRONG = 255;

/** Lo que el flujo devuelve al script: variables, STR_VAR y si queda un mensaje abierto. */
export interface EasyChatOutcome {
  readonly temps: Readonly<Record<string, number>>;
  readonly strVars: Readonly<Record<number, string>>;
  readonly messageOpen: boolean;
}

/**
 * Sistema de frases (easy_chat.c) y frase de moda (`TrendyPhrase`; dewford_trend.c en Esmeralda):
 * la pantalla para escribir frases (perfil, frase de moda, cuestionario) y las
 * acciones que leen o comparan las frases guardadas.
 */
export class EasyChatFlow {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IRendererPort,
    private readonly random: IRandomPort,
  ) {}

  private data: EasyChatData | null = null;
  private config: GameConfig | null = null;

  /** Las palabras del chat fácil y los datos del juego. */
  private async load(): Promise<{ data: EasyChatData; config: GameConfig }> {
    this.data ??= await this.repository.getEasyChat().catch(() => ({ maskBits: 9, groups: [], screens: {}, mysteryGiftPhrase: [] }));
    this.config ??= await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    return { data: this.data, config: this.config };
  }

  /** Frases de moda del jugador; la primera vez se crean al azar (InitDewfordTrend). */
  async trends(): Promise<readonly TrendyPhrase[]> {
    const player = this.session.requirePlayer();
    if (player.data.trendyPhrases?.length) return player.data.trendyPhrases;
    const { data, config } = await this.load();
    const words = (key: string) => data.groups.find((g) => g.key === key)?.words.map((w) => w.word) ?? [];
    const trends = initTrendyPhrases(this.random, {
      first: words(config.easyChat.trendyPhrase.firstGroup),
      second: config.easyChat.trendyPhrase.secondGroups.map(words),
    });
    this.session.player = player.with({ trendyPhrases: trends });
    return trends;
  }

  /** Abre el chat fácil para esa clase de frase y guarda lo escrito. `index`: cuál, si hay varias. */
  async run(special: SpecialAction, type: number, index = 0): Promise<EasyChatOutcome> {
    const { data, config } = await this.load();
    const none: EasyChatOutcome = { temps: {}, strVars: {}, messageOpen: false };
    switch (special) {
      case 'easy_chat.screen':
        return this.screen(type, data, config, index);
      case 'easy_chat.profile': {
        // 0 = perfil (los demás tipos son de combates por cable).
        if (type !== 0) return none;
        const profile = this.session.requirePlayer().data.easyChat?.profile ?? [];
        await this.presenter.showMessage([phraseText(data, profile) || '…'], { ask: 'none', waitForButton: false });
        return { ...none, messageOpen: true };
      }
      default:
        return none;
    }
  }

  /**
   * Las órdenes de las contraseñas. Contestan un número y, al escribir, las palabras: `write` deja escribir tantas como variables le
   * den (PromptEasyChat; 0, si se sale), `check` dice qué premio da la contraseña si está entre los dos últimos números (255, si no) y
   * `wallpaper` se queda con ese fondo de caja (ScrCmd_PrimoPasswordCheck1: 0, si ya lo tenía; si no, uno más que su número).
   */
  async password(action: 'write' | 'check' | 'wallpaper', args: readonly number[]): Promise<{ readonly value: number; readonly words?: readonly EasyChatWord[] }> {
    const { data, config: { passwords: rules } } = await this.load();
    const player = this.session.requirePlayer();
    if (action === 'wallpaper') {
      const [n = WRONG] = args;
      if (n === WRONG) return { value: WRONG };
      const owned = player.data.bonusWallpapers ?? [];
      if (owned.includes(n)) return { value: 0 };
      this.session.player = player.with({ bonusWallpapers: [...owned, n] });
      return { value: n + 1 };
    }
    if (!rules) return { value: action === 'write' ? 0 : WRONG };
    if (action === 'write') {
      const words = await this.presenter.composeEasyChat({ title: t(rules.title), columns: 2, words: args.map(() => EC_EMPTY_WORD), groups: passwordGroups(rules, data) });
      return words ? { value: 1, words } : { value: 0 };
    }
    const [first = 0, last = 0] = args.slice(PASSWORD_WORDS);
    const reward = passwordReward(rules, data, args.slice(0, PASSWORD_WORDS), player.data.trainerId);
    return { value: reward !== null && reward >= first && reward <= last ? reward : WRONG };
  }

  /** Deja escribir una sola palabra, de las que tiene el jugador (PromptEasyChatOneWord). `null`, si se sale o la deja vacía. */
  async askWord(title: string): Promise<EasyChatWord | null> {
    const { data, config } = await this.load();
    const groups = availableGroups(data, config.easyChat, this.session.requirePlayer(), config.pokedex.nationalFlag);
    const [word = EC_EMPTY_WORD] = (await this.presenter.composeEasyChat({ title, columns: 1, words: [EC_EMPTY_WORD], groups })) ?? [];
    return word === EC_EMPTY_WORD ? null : word;
  }

  /** Lo que dice una palabra. */
  async wordOf(word: EasyChatWord): Promise<string> {
    return wordText((await this.load()).data, word);
  }

  /** Acciones de la frase de moda (cada juego asocia sus `special` en `easyChat.trendyPhrase.specials`). */
  async trendy(action: TrendyPhraseAction, run: ScriptRun): Promise<EasyChatOutcome> {
    const { data, config } = await this.load();
    const none: EasyChatOutcome = { temps: {}, strVars: {}, messageOpen: false };
    switch (action) {
      case 'buffer_phrase': {
        // BufferTrendyPhraseString: la frase número VAR_0x8004 en STR_VAR_1.
        const trend = (await this.trends())[run.temps['VAR_0x8004'] ?? 0];
        return { ...none, strVars: { 0: trend ? phraseText(data, trend.words) : '' } };
      }
      case 'is_boring':
        return { ...none, temps: { VAR_RESULT: isTrendyPhraseBoring(await this.trends()) ? 1 : 0 } };
      case 'phrase_variant':
        return { ...none, temps: { VAR_RESULT: trendyPhraseVariant(await this.trends()) } };
      case 'random_word': {
        // BufferDeepLinkPhrase: una palabra al azar de los grupos del juego en STR_VAR_2.
        const groups = config.easyChat.trendyPhrase.randomWordGroups;
        const key = groups[this.random.nextInt(Math.max(1, groups.length))];
        const words = data.groups.find((g) => g.key === key)?.words ?? [];
        const word = words[this.random.nextInt(Math.max(1, words.length))];
        return { ...none, strVars: { 1: word?.text ?? '' } };
      }
    }
  }

  /** ShowEasyChatScreen: escribir una frase del tipo VAR_0x8004; VAR_RESULT = 1 si se confirma. */
  private async screen(type: number, data: EasyChatData, config: GameConfig, index = 0): Promise<EasyChatOutcome> {
    const screen = data.screens[String(type)];
    const types = config.easyChat.types;
    // La canción del bardo del personaje que cambia de papel (EASY_CHAT_TYPE_BARD_SONG) también se escribe aquí.
    const bard = type === config.rotatingNpc.bardSongType && config.rotatingNpc.bardSongType >= 0;
    const interview = config.interviewers !== undefined && type === config.interviewers.easyChatType;
    // Entrevistas de la tele (InterviewBefore): la frase se escribe en el programa que se está grabando; la del club de
    // fans, de palabra en palabra (VAR_0x8006 dice cuál).
    const tvTypes = config.tv.interviewEasyChat;
    const draft = this.session.interviewDraft;
    const tvInterview = !!tvTypes && !!draft && (type === tvTypes.interview || type === tvTypes.fanClub || type === tvTypes.contest || type === tvTypes.tower);
    // Una palabra cada vez (VAR_0x8006 dice cuál): el club de fans y la entrevista del concurso.
    const oneWord = type === tvTypes?.fanClub || type === tvTypes?.contest || type === tvTypes?.tower;
    // La frase al ganar del Aprendiz (EASY_CHAT_TYPE_APPRENTICE): va al aprendiz guardado 0 (apprentices[0].speechWon).
    const apprentice = types.apprentice !== undefined && type === types.apprentice;
    const known = type === types.profile || type === types.trendyPhrase || type === types.questionnaire || bard || interview || tvInterview || apprentice;
    if (!screen || !known) return { temps: { VAR_RESULT: 0 }, strVars: {}, messageOpen: false };
    let player = this.session.requirePlayer();
    const saved = type === types.profile ? player.data.easyChat?.profile
      : type === types.questionnaire ? player.data.easyChat?.questionnaire
      : bard ? player.data.rotatingNpc?.lyrics ?? config.rotatingNpc.bardLyrics
      : tvInterview && draft ? (oneWord ? [draft.words[index] ?? EC_EMPTY_WORD] : draft.words)
      : undefined;
    const initial = Array.from({ length: screen.words }, (_, i) => saved?.[i] ?? EC_EMPTY_WORD);
    const groups = availableGroups(data, config.easyChat, player, config.pokedex.nationalFlag);
    const words = await this.presenter.composeEasyChat({ title: screen.title, columns: screen.columns, words: initial, groups });
    if (!words) return { temps: { VAR_RESULT: 0 }, strVars: {}, messageOpen: false };
    player = this.session.requirePlayer();
    const temps: Record<string, number> = { VAR_RESULT: 1 };
    const strVars: Record<number, string> = {};
    if (apprentice) {
      const f = player.data.frontier;
      if (f) {
        const list = [...((f.extra?.['apprentices'] as unknown[] | undefined) ?? [])] as ({ speechWon: number[] } | null)[];
        const first = list[0] ?? { id: 0, lvlMode: 0, numQuestions: 0, number: 0, playerName: '', playerId: 0, party: [], speechWon: [] };
        list[0] = { ...first, speechWon: [...words] };
        player = player.with({ frontier: { ...f, extra: { ...(f.extra ?? {}), apprentices: list } } });
      }
    } else if (tvInterview && draft) {
      if (oneWord) draft.words[index] = words[0] ?? EC_EMPTY_WORD;
      else words.forEach((w, i) => (draft.words[i] = w));
    } else if (interview) {
      // La frase de la entrevista (gabbyAndTyData.quote): una palabra.
      const state = player.data.interviewers ?? EMPTY_INTERVIEWERS;
      player = player.with({ interviewers: { ...state, quote: words[0] ?? EC_EMPTY_WORD } });
    } else if (bard) {
      const man = player.data.rotatingNpc ?? newRotatingNpc(player.data.trainerId, config.rotatingNpc);
      player = player.with({ rotatingNpc: { ...man, newLyrics: words } });
    } else if (type === types.profile) {
      player = player.with({ easyChat: { ...player.data.easyChat, profile: words } });
      if (config.easyChat.profileFlag) player = player.setFlag(config.easyChat.profileFlag);
    } else if (type === types.questionnaire) {
      player = player.with({ easyChat: { ...player.data.easyChat, questionnaire: words } });
      temps['VAR_0x8004'] = samePhrase(words, data.mysteryGiftPhrase) ? 2 : 0;
    } else {
      // TrySetTrendyPhrase: la primera frase se acepta siempre (si no se han mezclado registros).
      this.session.player = player;
      const trends = await this.trends();
      player = this.session.requirePlayer();
      const { firstChangeFlag, mixRecordFlag } = config.easyChat.trendyPhrase;
      const first = !!firstChangeFlag && !player.hasFlag(firstChangeFlag) && !(mixRecordFlag && player.hasFlag(mixRecordFlag));
      const phrase: [EasyChatWord, EasyChatWord] = [words[0] ?? EC_EMPTY_WORD, words[1] ?? EC_EMPTY_WORD];
      const isNew = !trends.some((t) => t.words[0] === phrase[0] && t.words[1] === phrase[1]);
      const result = trySetTrendyPhrase(trends, phrase, first, this.random);
      if (isNew && firstChangeFlag) player = player.setFlag(firstChangeFlag);
      player = player.with({ trendyPhrases: result.trends });
      temps['VAR_0x8004'] = result.accepted ? 1 : 0;
      strVars[1] = phraseText(data, words);
    }
    this.session.player = player;
    return { temps, strVars, messageOpen: false };
  }
}
