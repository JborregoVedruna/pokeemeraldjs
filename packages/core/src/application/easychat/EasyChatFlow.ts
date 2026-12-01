import { EMPTY_GAME_CONFIG, type GameConfig } from '../../domain/config/GameConfig';
import { newOldMan } from '../../domain/mauville/MauvilleOldMan';
import { EC_EMPTY_WORD, availableGroups, phraseText, samePhrase, type EasyChatData, type EasyChatWord } from '../../domain/easychat/EasyChat';
import {
  dewfordPaintingIndex,
  initDewfordTrends,
  isTrendyPhraseBoring,
  trySetTrendyPhrase,
  type DewfordTrend,
} from '../../domain/easychat/DewfordTrend';
import type { ScriptRun } from '../../domain/scripting/ScriptEngine';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';

/** Lo que el flujo devuelve al script: variables, STR_VAR y si queda un mensaje abierto. */
export interface EasyChatOutcome {
  readonly temps: Readonly<Record<string, number>>;
  readonly strVars: Readonly<Record<number, string>>;
  readonly messageOpen: boolean;
}

/**
 * Sistema de frases (easy_chat.c) y frase de moda de Dewford (dewford_trend.c):
 * la pantalla para escribir frases (perfil, frase de moda, cuestionario) y los
 * specials que leen o comparan las frases guardadas.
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

  private async load(): Promise<{ data: EasyChatData; config: GameConfig }> {
    this.data ??= await this.repository.getEasyChat().catch(() => ({ maskBits: 9, groups: [], screens: {}, mysteryGiftPhrase: [] }));
    this.config ??= await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    return { data: this.data, config: this.config };
  }

  /** Frases de moda del jugador; la primera vez se crean al azar (InitDewfordTrend). */
  async trends(): Promise<readonly DewfordTrend[]> {
    const player = this.session.requirePlayer();
    if (player.data.dewfordTrends?.length) return player.data.dewfordTrends;
    const { data, config } = await this.load();
    const words = (key: string) => data.groups.find((g) => g.key === key)?.words.map((w) => w.word) ?? [];
    const trends = initDewfordTrends(this.random, {
      first: words(config.easyChat.dewford.firstGroup),
      second: config.easyChat.dewford.secondGroups.map(words),
    });
    this.session.player = player.with({ dewfordTrends: trends });
    return trends;
  }

  async run(special: string, type: number, run: ScriptRun): Promise<EasyChatOutcome> {
    const { data, config } = await this.load();
    const none: EasyChatOutcome = { temps: {}, strVars: {}, messageOpen: false };
    switch (special) {
      case 'ShowEasyChatScreen':
        return this.screen(type, data, config);
      case 'ShowEasyChatProfile': {
        // 0 = perfil (los demás tipos son de combates por cable).
        if (type !== 0) return none;
        const profile = this.session.requirePlayer().data.easyChat?.profile ?? [];
        await this.presenter.showMessage([phraseText(data, profile) || '…'], { ask: 'none', waitForButton: false });
        return { ...none, messageOpen: true };
      }
      case 'BufferTrendyPhraseString': {
        const trend = (await this.trends())[run.temps['VAR_0x8004'] ?? 0];
        return { ...none, strVars: { 0: trend ? phraseText(data, trend.words) : '' } };
      }
      case 'IsTrendyPhraseBoring':
        return { ...none, temps: { VAR_RESULT: isTrendyPhraseBoring(await this.trends()) ? 1 : 0 } };
      case 'GetDewfordHallPaintingNameIndex':
        return { ...none, temps: { VAR_RESULT: dewfordPaintingIndex(await this.trends()) } };
      case 'BufferDeepLinkPhrase': {
        const groups = config.easyChat.dewford.randomWordGroups;
        const key = groups[this.random.nextInt(Math.max(1, groups.length))];
        const words = data.groups.find((g) => g.key === key)?.words ?? [];
        const word = words[this.random.nextInt(Math.max(1, words.length))];
        return { ...none, strVars: { 1: word?.text ?? '' } };
      }
      default:
        return none;
    }
  }

  /** ShowEasyChatScreen: escribir una frase del tipo VAR_0x8004; VAR_RESULT = 1 si se confirma. */
  private async screen(type: number, data: EasyChatData, config: GameConfig): Promise<EasyChatOutcome> {
    const screen = data.screens[String(type)];
    const types = config.easyChat.types;
    // La canción del bardo de Mauville (EASY_CHAT_TYPE_BARD_SONG) también se escribe aquí.
    const bard = type === config.mauvilleMan.bardSongType && config.mauvilleMan.bardSongType >= 0;
    const known = type === types.profile || type === types.trendyPhrase || type === types.questionnaire || bard;
    if (!screen || !known) return { temps: { VAR_RESULT: 0 }, strVars: {}, messageOpen: false };
    let player = this.session.requirePlayer();
    const saved = type === types.profile ? player.data.easyChat?.profile
      : type === types.questionnaire ? player.data.easyChat?.questionnaire
      : bard ? player.data.oldMan?.lyrics ?? config.mauvilleMan.bardLyrics
      : undefined;
    const initial = Array.from({ length: screen.words }, (_, i) => saved?.[i] ?? EC_EMPTY_WORD);
    const groups = availableGroups(data, config.easyChat, player, config.pokedex.nationalFlag);
    const words = await this.presenter.composeEasyChat({ title: screen.title, columns: screen.columns, words: initial, groups });
    if (!words) return { temps: { VAR_RESULT: 0 }, strVars: {}, messageOpen: false };
    player = this.session.requirePlayer();
    const temps: Record<string, number> = { VAR_RESULT: 1 };
    const strVars: Record<number, string> = {};
    if (bard) {
      const man = player.data.oldMan ?? newOldMan(player.data.trainerId, config.mauvilleMan);
      player = player.with({ oldMan: { ...man, newLyrics: words } });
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
      const { firstChangeFlag, mixRecordFlag } = config.easyChat.dewford;
      const first = !!firstChangeFlag && !player.hasFlag(firstChangeFlag) && !(mixRecordFlag && player.hasFlag(mixRecordFlag));
      const phrase: [EasyChatWord, EasyChatWord] = [words[0] ?? EC_EMPTY_WORD, words[1] ?? EC_EMPTY_WORD];
      const isNew = !trends.some((t) => t.words[0] === phrase[0] && t.words[1] === phrase[1]);
      const result = trySetTrendyPhrase(trends, phrase, first, this.random);
      if (isNew && firstChangeFlag) player = player.setFlag(firstChangeFlag);
      player = player.with({ dewfordTrends: result.trends });
      temps['VAR_0x8004'] = result.accepted ? 1 : 0;
      strVars[1] = phraseText(data, words);
    }
    this.session.player = player;
    return { temps, strVars, messageOpen: false };
  }
}
