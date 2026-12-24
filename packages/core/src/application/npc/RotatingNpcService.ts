import { EMPTY_GAME_CONFIG, type GameConfig } from '../../domain/config/GameConfig';
import type { DecorationData } from '../../domain/decoration/Decoration';
import { hasDecorationSpace } from '../../domain/decoration/Decoration';
import { EC_EMPTY_WORD, availableGroups, wordText, type EasyChatData } from '../../domain/easychat/EasyChat';
import { performBardSong } from '../../domain/npc/BardSong';
import { bardSongPages, newRotatingNpc, ROTATING_NPC_ROLES, type RotatingNpcAction, type RotatingNpcState } from '../../domain/npc/RotatingNpc';
import type { PlayerState } from '../../domain/player/PlayerState';
import type { ScriptData } from '../../domain/scripting/ScriptData';
import { formatScriptText } from '../../domain/scripting/ScriptText';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';

/** Lo que devuelve una acción del personaje al script. */
export interface RotatingNpcOutcome {
  readonly temps: Readonly<Record<string, number>>;
  readonly strVars: Readonly<Record<number, string>>;
  readonly messageOpen: boolean;
}

/**
 * El personaje que cambia de papel (`RotatingNpc`; en Esmeralda, el anciano de Mauville): bardo (canción
 * con palabras del sistema de frases), hipster (enseña palabras de moda), comerciante de adornos,
 * cuentacuentos (historias con las estadísticas del jugador) y Giddy (frases al azar). Cuál aparece depende
 * del ID; los datos de cada papel llegan en `GameConfig.rotatingNpc`.
 */
export class RotatingNpcService {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IRendererPort,
    private readonly random: IRandomPort,
  ) {}

  private config: GameConfig | null = null;
  private easyChat: EasyChatData | null = null;
  private decorations: DecorationData | null = null;
  private scripts: ScriptData | null = null;
  /** Historia elegida en la lista (sSelectedStory). */
  private selectedStory = 0;

  /** Todo lo que necesita para hablar: datos del juego, palabras, adornos y textos. */
  private async load(): Promise<{ config: GameConfig; easyChat: EasyChatData; decorations: DecorationData; scripts: ScriptData }> {
    this.config ??= await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    this.easyChat ??= await this.repository.getEasyChat().catch(() => ({ maskBits: 9, groups: [], screens: {}, mysteryGiftPhrase: [] }));
    this.decorations ??= await this.repository.getDecorations().catch(() => ({ decorations: [], capacity: {} }));
    this.scripts ??= await this.repository.getScripts().catch(() => ({ labels: {}, mapScripts: {} }));
    return { config: this.config, easyChat: this.easyChat, decorations: this.decorations, scripts: this.scripts };
  }

  /** El personaje actual (se crea la primera vez según el ID del jugador). */
  current(player: PlayerState, config: GameConfig): RotatingNpcState {
    return player.data.rotatingNpc ?? newRotatingNpc(player.data.trainerId, config.rotatingNpc);
  }

  /** Guarda al personaje en la partida. */
  private save(man: RotatingNpcState): void {
    this.session.player = this.session.requirePlayer().with({ rotatingNpc: man });
  }

  /** Texto de una etiqueta del juego (sin formatear). */
  private text(label: string): string {
    const entry = this.scripts?.labels[label];
    return entry?.kind === 'text' ? entry.text : '';
  }

  /** Las páginas de un texto suyo, con los nombres puestos. */
  private format(raw: string, strVars: readonly string[]): string[] {
    const player = this.session.requirePlayer();
    return formatScriptText(raw, { playerName: player.data.name, rivalName: '', strVars });
  }

  /** Estadística de partida (StorytellerGetGameStat). */
  private stat(player: PlayerState, stat: string): number {
    return player.stat(stat);
  }

  /** Hace una de sus acciones, según el papel que le toque hoy. */
  async run(action: RotatingNpcAction, temps: Readonly<Record<string, number>>, strVars: readonly string[]): Promise<RotatingNpcOutcome> {
    const { config, easyChat, decorations } = await this.load();
    const player = this.session.requirePlayer();
    let man = this.current(player, config);
    const out = (t: Record<string, number> = {}, s: Record<number, string> = {}, messageOpen = false): RotatingNpcOutcome => ({ temps: t, strVars: s, messageOpen });
    const result = (v: number | boolean) => out({ VAR_RESULT: typeof v === 'boolean' ? (v ? 1 : 0) : v });
    const decor = (id: string) => decorations.decorations.find((d) => d.id === id);
    switch (action) {
      case 'current_role':
        if (!player.data.rotatingNpc) this.save(man);
        return result(ROTATING_NPC_ROLES.indexOf(man.kind));
      // ---- bardo
      case 'bard_song_changed':
        return result(!!man.songChanged);
      case 'bard_play_song': {
        // VAR_0x8004: 0 su canción, 1 la que se acaba de escribir. Canta cada palabra mientras se escribe.
        const words = (temps['VAR_0x8004'] ? man.newLyrics : man.lyrics) ?? config.rotatingNpc.bardLyrics;
        const texts = words.map((w) => wordText(easyChat, w));
        if (easyChat.bard && this.presenter.showBardSong) await this.presenter.showBardSong(performBardSong(words, texts, easyChat.bard));
        else await this.presenter.showMessage(bardSongPages(texts), { ask: 'none' });
        await this.presenter.closeMessage();
        return out();
      }
      case 'bard_save_lyrics':
        this.save({ ...man, lyrics: man.newLyrics ?? man.lyrics ?? [], songChanged: true });
        return out();
      // ---- hipster
      case 'hipster_taught_word':
        return result(!!man.taughtWord);
      case 'hipster_set_taught':
        this.save({ ...man, taughtWord: true });
        return out();
      case 'hipster_teach_word': {
        // UnlockRandomTrendySaying: una palabra de moda aún bloqueada, al azar.
        const group = easyChat.groups.find((g) => g.key === config.easyChat.trendyGroup);
        const unlocked = new Set(player.data.easyChat?.trendyUnlocked ?? []);
        const locked = (group?.words ?? []).filter((w) => !unlocked.has(w.word));
        if (locked.length === 0) return result(false);
        const word = locked[this.random.nextInt(locked.length)]!;
        this.session.player = player.with({ easyChat: { ...player.data.easyChat, trendyUnlocked: [...unlocked, word.word] } });
        return out({ VAR_RESULT: 1 }, { 0: word.text });
      }
      // ---- comerciante de adornos
      case 'trader_traded':
        if (!player.data.rotatingNpc) this.save(man);
        return result(!!man.traded);
      case 'trader_pick_offer': {
        const items = man.traderItems ?? [];
        const choice = await this.presenter.choose('', [...items.map((t) => decor(t.decoration)?.name ?? t.decoration), config.rotatingNpc.exitText], { cancellable: true });
        const item = items[choice];
        if (!item) return out({ VAR_0x8004: 0 });
        const d = decor(item.decoration);
        return out({ VAR_0x8004: d ? d.num : 0xffff, VAR_0x8005: choice }, { 0: item.name });
      }
      case 'trader_player_has_none':
        return result((player.data.decorations ?? []).length === 0);
      case 'trader_pick_own': {
        // Categoría y luego adorno de los que tiene el jugador.
        const owned = player.data.decorations ?? [];
        const categories = [...new Set(owned.map((id) => decor(id)?.category).filter((c): c is string => !!c))];
        const catChoice = await this.presenter.choose('', [...categories.map((c) => decorations.categoryNames?.[c] ?? c.toUpperCase()), config.rotatingNpc.exitText], { cancellable: true });
        const category = categories[catChoice];
        if (!category) return out({ VAR_0x8006: 0 });
        const inCategory = owned.filter((id) => decor(id)?.category === category);
        const itemChoice = await this.presenter.choose('', [...inCategory.map((id) => decor(id)?.name ?? id), config.rotatingNpc.exitText], { cancellable: true });
        const chosen = inCategory[itemChoice];
        if (!chosen) return out({ VAR_0x8006: 0 });
        const wanted = decorations.decorations.find((d) => d.num === temps['VAR_0x8004']);
        // Los adornos colocados en la base no se pueden dar (las bases llegan en la FASE 17).
        return out({ VAR_0x8006: decor(chosen)?.num ?? 0 }, { 1: decor(chosen)?.name ?? chosen, 2: wanted?.name ?? '' });
      }
      case 'trader_category_full': {
        const wanted = decorations.decorations.find((d) => d.num === temps['VAR_0x8004']);
        const given = decorations.decorations.find((d) => d.num === temps['VAR_0x8006']);
        if (!wanted || !given || wanted.category === given.category) return result(false);
        const full = !hasDecorationSpace(player.data.decorations ?? [], decorations, wanted.id);
        return full ? out({ VAR_RESULT: 1 }, { 1: decorations.categoryNames?.[wanted.category] ?? wanted.category }) : result(false);
      }
      case 'trader_trade': {
        const wanted = decorations.decorations.find((d) => d.num === temps['VAR_0x8004']);
        const given = decorations.decorations.find((d) => d.num === temps['VAR_0x8006']);
        if (!wanted || !given) return out();
        const owned = [...(player.data.decorations ?? [])];
        owned.splice(owned.indexOf(given.id), 1);
        owned.push(wanted.id);
        const slot = temps['VAR_0x8005'] ?? 0;
        const traderItems = (man.traderItems ?? []).map((t, i) => (i === slot ? { name: player.data.name, decoration: given.id } : t));
        man = { ...man, traderItems, traded: true };
        this.session.player = player.with({ decorations: owned, rotatingNpc: man });
        return out();
      }
      // ---- cuentacuentos
      case 'storyteller_free_slot':
        if (!player.data.rotatingNpc) this.save(man);
        return result((man.tales ?? []).length);
      case 'storyteller_recorded':
        return result(!!man.recorded);
      case 'storyteller_pick_story': {
        const tales = man.tales ?? [];
        const titles = tales.map((t) => this.format(this.text(this.story(config, t.stat).title), strVars).join(' '));
        const choice = await this.presenter.choose('', [...titles, config.rotatingNpc.exitText], { cancellable: true });
        if (choice < 0 || choice >= tales.length) return result(false);
        this.selectedStory = choice;
        return result(true);
      }
      case 'storyteller_tell': {
        const tale = (man.tales ?? [])[this.selectedStory];
        if (!tale) return out();
        const story = this.story(config, tale.stat);
        const vars = [String(tale.value), this.text(story.action), tale.trainer];
        await this.presenter.showMessage(this.format(this.text(story.story), vars), { ask: 'none' });
        return out({}, { 0: vars[0]!, 1: vars[1]!, 2: vars[2]! }, true);
      }
      case 'storyteller_update': {
        const tales = [...(man.tales ?? [])];
        const tale = tales[this.selectedStory];
        if (!tale || this.stat(player, tale.stat) <= tale.value) return result(false);
        const value = this.stat(player, tale.stat);
        tales[this.selectedStory] = { stat: tale.stat, value, trainer: player.data.name };
        this.save({ ...man, tales });
        return out({ VAR_RESULT: 1 }, { 0: String(value), 1: this.text(this.story(config, tale.stat).action) });
      }
      case 'storyteller_record_random': {
        // StorytellerInitializeRandomStat: una historia al azar que aún no tenga y cuyo valor llegue al mínimo.
        const tales = [...(man.tales ?? [])];
        const order = shuffle(config.rotatingNpc.stories.map((_, i) => i), this.random);
        for (const i of order) {
          const story = config.rotatingNpc.stories[i]!;
          if (tales.some((t) => t.stat === story.stat) || this.stat(player, story.stat) < story.minVal) continue;
          const value = this.stat(player, story.stat);
          const entry = { stat: story.stat, value, trainer: player.data.name };
          if (tales.length < config.rotatingNpc.storytellerTales) tales.push(entry);
          else tales[this.selectedStory] = entry;
          this.save({ ...man, tales, recorded: true });
          return out({ VAR_RESULT: 1 }, { 0: String(value), 1: this.text(story.action) });
        }
        return result(false);
      }
      // ---- Giddy
      case 'giddy_another_tale': {
        if ((man.taleCounter ?? 0) >= config.rotatingNpc.giddy.maxTales) {
          this.save({ ...man, taleCounter: 0 });
          return result(false);
        }
        return result(true);
      }
      case 'giddy_line': {
        const giddy = config.rotatingNpc.giddy;
        if ((man.taleCounter ?? 0) === 0) man = this.initGiddy(man, config, easyChat, player);
        const counter = man.taleCounter ?? 0;
        const word = man.randomWords?.[counter] ?? null;
        let line: string;
        let questionNum = man.questionNum ?? 0;
        // EC_EMPTY_WORD (sin palabra desbloqueada): una de sus preguntas fijas.
        if (word !== null && word !== undefined && word !== EC_EMPTY_WORD) {
          const adjective = giddy.adjectives[this.random.nextInt(Math.max(1, giddy.adjectives.length))] ?? '';
          line = `${wordText(easyChat, word)}${this.text(giddy.is)}${this.text(adjective)}${this.text(giddy.dontYouAgree)}`;
        } else {
          line = this.text(giddy.questions[man.questionOrder?.[questionNum % Math.max(1, giddy.questions.length)] ?? 0] ?? '');
          questionNum++;
        }
        // 10 %: deja de contar.
        const taleCounter = this.random.nextInt(10) === 0 ? giddy.maxTales : counter + 1;
        this.save({ ...man, taleCounter, questionNum });
        return out({ VAR_RESULT: 1 }, { 3: line });
      }
      default:
        return out();
    }
  }

  /** El cuento que va con esa estadística de la partida. */
  private story(config: GameConfig, stat: string) {
    const stories = config.rotatingNpc.stories;
    return stories.find((s) => s.stat === stat) ?? stories[stories.length - 1]!;
  }

  /** InitGiddyTaleList: preguntas barajadas y 10 palabras al azar (30 %: pregunta fija). */
  private initGiddy(man: RotatingNpcState, config: GameConfig, easyChat: EasyChatData, player: PlayerState): RotatingNpcState {
    const giddy = config.rotatingNpc.giddy;
    const questionOrder = shuffle(giddy.questions.map((_, i) => i), this.random);
    const groups = giddy.groups.map((key) => easyChat.groups.find((g) => g.key === key));
    const counts = groups.map((g) => g?.words.length ?? 0);
    const total = counts.reduce((a, b) => a + b, 0);
    const unlocked = availableGroups(easyChat, config.easyChat, player, config.pokedex.nationalFlag);
    const randomWords: (number | null)[] = [];
    let questions = 0;
    for (let i = 0; i < giddy.maxTales; i++) {
      if (this.random.nextInt(10) < 3 && questions < giddy.questions.length) {
        randomWords.push(null);
        questions++;
        continue;
      }
      // Como en el original, el bucle compara con el número de frase: a partir de la 6.ª, el primer grupo.
      let rand = this.random.nextInt(Math.max(1, total));
      let g = 0;
      for (g = 0; i < groups.length; g++) {
        rand -= counts[g] ?? 0;
        if (rand <= 0) break;
      }
      if (g >= groups.length) g = 0;
      const pool = unlocked.find((u) => u.key === groups[g]?.key)?.words ?? [];
      randomWords.push(pool.length > 0 ? pool[this.random.nextInt(pool.length)]!.word : EC_EMPTY_WORD);
    }
    return { ...man, questionOrder, questionNum: 0, randomWords };
  }
}

/** La lista en otro orden, al azar. */
const shuffle = <T>(items: readonly T[], random: IRandomPort): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = random.nextInt(i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
};
