import { text } from '../../shared/Texts';
import { EMPTY_GAME_CONFIG, type GameConfig } from '../../domain/config/GameConfig';
import { availableGroups, wordText, EC_EMPTY_WORD } from '../../domain/easychat/EasyChat';
import { ItemId } from '../../domain/items/Item';
import type { LilycoveLadyState, PlayerState } from '../../domain/player/PlayerState';
import { addTvShow, type TvShow } from '../../domain/tv/TvShow';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { IRendererPort } from '../ports/driven/IRendererPort';

type Favor = NonNullable<LilycoveLadyState['favor']>;
type Quiz = NonNullable<LilycoveLadyState['quiz']>;
type Contest = NonNullable<LilycoveLadyState['contest']>;
type LadyConfig = NonNullable<GameConfig['lilycoveLady']>;

const QUIZ = 0;
const FAVOR = 1;
const CONTEST = 2;
const READY = 0;
const COMPLETED = 1;
const PRIZE = 2;
const QUESTION_LEN = 9;

/** Lo que devuelve a la script: variables, textos y el objeto elegido (VAR_ITEM_ID). */
export interface LadyOutcome {
  readonly temps: Readonly<Record<string, number>>;
  readonly strVars: Readonly<Record<number, string>>;
  readonly selectedItem?: string | null;
}

/**
 * La dama de Lilycove (lilycove_lady.c): según el ID del jugador hace concursos de preguntas, pide favores (un objeto
 * de cierto tipo) o pide Pokécubos (la de concursos, FASE 20). Su estado se guarda en la partida.
 */
export class LilycoveLadyService {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IRendererPort,
    private readonly random: IRandomPort,
    /** Número de un ITEM_* (para dejarlo en una variable). */
    private readonly itemNumber: (itemId: string) => number,
    /** Número de especie (SPECIES_*) para playmoncry. */
    private readonly speciesNumber: (speciesId: string) => number = () => 0,
  ) {}

  /** ResetContestLadyContestData / InitLilycoveContestLady: una categoría al azar y sin Pokécubos. */
  private newContest(): Contest {
    return { givenPokeblock: false, playerName: '', numGoodPokeblocksGiven: 0, numOtherPokeblocksGiven: 0, maxSheen: 0, category: this.random.nextInt(65536) % 5 };
  }

  private config: GameConfig | null = null;

  private async gameConfig(): Promise<GameConfig> {
    this.config ??= await this.repository.getGameConfig().catch(() => EMPTY_GAME_CONFIG);
    return this.config;
  }

  private async itemName(id: string | null): Promise<string> {
    if (!id) return '';
    return (await this.repository.getItem(ItemId(id)).catch(() => null))?.name ?? id.toUpperCase();
  }

  /** FavorLadyPickFavorAndBestItem + InitLilycoveFavorLady. */
  private newFavor(cfg: LadyConfig): Favor {
    const favorId = this.random.nextInt(Math.max(1, cfg.favors.length));
    const items = cfg.favors[favorId]?.items ?? [];
    return { state: READY, favorId, bestItem: items[this.random.nextInt(Math.max(1, items.length))] ?? '', itemId: null, playerName: '', likedItem: false, numItemsGiven: 0 };
  }

  /** QuizLadyPickQuestion: una pregunta al azar de las del juego (la escribe la dama). */
  private pickQuestion(cfg: LadyConfig, quiz: Quiz): Quiz {
    const questionId = this.random.nextInt(Math.max(1, cfg.quiz.length));
    const q = cfg.quiz[questionId];
    return { ...quiz, question: [...(q?.question ?? [])], correctAnswer: q?.answer ?? EC_EMPTY_WORD, prize: q?.prize ?? null, questionId, playerName: '' };
  }

  /** InitLilycoveQuizLady. */
  private newQuiz(cfg: LadyConfig): Quiz {
    const quiz: Quiz = {
      state: READY, question: Array.from({ length: QUESTION_LEN }, () => EC_EMPTY_WORD), correctAnswer: EC_EMPTY_WORD, playerAnswer: EC_EMPTY_WORD,
      prize: null, questionId: 0, prevQuestionId: cfg.quiz.length, playerName: '', playerTrainerId: 0, waitingForChallenger: false,
    };
    return this.pickQuestion(cfg, quiz);
  }

  /** InitLilycoveLady (al empezar la partida; aquí la primera vez que hace falta): el tipo sale del ID del jugador. */
  private lady(cfg: LadyConfig): LilycoveLadyState {
    const player = this.session.requirePlayer();
    if (player.data.lilycoveLady) return player.data.lilycoveLady;
    const id = ((player.data.trainerId & 0xffff) % 6) >> 1;
    const lady: LilycoveLadyState = id === QUIZ ? { id, quiz: this.newQuiz(cfg) } : id === FAVOR ? { id, favor: this.newFavor(cfg) } : { id, contest: this.newContest() };
    this.save(lady);
    return lady;
  }

  private save(lady: LilycoveLadyState): void {
    this.session.player = this.session.requirePlayer().with({ lilycoveLady: lady });
  }

  private setFavor(lady: LilycoveLadyState, favor: Favor): void {
    this.save({ ...lady, favor });
  }

  private setQuiz(lady: LilycoveLadyState, quiz: Quiz): void {
    this.save({ ...lady, quiz });
  }

  /** IsEasyChatAnswerUnlocked: ¿puede el jugador escribir esa palabra? */
  private async wordUnlocked(word: number, player: PlayerState, config: GameConfig): Promise<boolean> {
    const data = await this.repository.getEasyChat().catch(() => null);
    if (!data) return true;
    return availableGroups(data, config.easyChat, player, config.pokedex.nationalFlag).some((g) => g.words.some((w) => w.word === word));
  }

  private async word(word: number): Promise<string> {
    const data = await this.repository.getEasyChat().catch(() => null);
    return data ? wordText(data, word) : '';
  }

  /** BufferQuizAuthorName: 0 la dama ("Lady"), 1 el jugador, 2 otro jugador; el nombre en STR_VAR_1. */
  private authorName(quiz: Quiz, player: PlayerState): { readonly id: number; readonly name: string } {
    if (!quiz.playerName) return { id: 0, name: text('gText_Lady') };
    // El original solo compara letra a letra si los nombres miden lo mismo.
    const other = quiz.playerName.length === player.data.name.length && quiz.playerName !== player.data.name;
    return { id: other ? 2 : 1, name: quiz.playerName };
  }

  /** La bolsa del original en modo dama (FavorLadyOpenBagMenu / QuizLadyOpenBagMenu): un objeto que no sea importante. */
  private async chooseItem(mode: 'favor_lady' | 'quiz_lady'): Promise<string | null> {
    return this.presenter.chooseBagItem(mode);
  }

  private async removeItem(id: string): Promise<void> {
    const item = await this.repository.getItem(ItemId(id)).catch(() => null);
    if (!item) return;
    const player = this.session.requirePlayer();
    const removed = player.inventory.remove(item.pocket, item.id, 1);
    if (removed.ok) this.session.player = player.withInventory(removed.value);
  }

  async run(action: string, _temps: Readonly<Record<string, number>>, selectedItem: string | null | undefined, resultVar: string | null): Promise<LadyOutcome> {
    const config = await this.gameConfig();
    const cfg = config.lilycoveLady;
    const out = (t: Record<string, number> = {}, s: Record<number, string> = {}, item?: string | null): LadyOutcome => ({ temps: t, strVars: s, ...(item !== undefined ? { selectedItem: item } : {}) });
    const result = (value: number): LadyOutcome => out({ [resultVar ?? 'VAR_RESULT']: value });
    if (!cfg) return out();
    const lady = this.lady(cfg);
    const player = this.session.requirePlayer();
    const favor = lady.favor ?? this.newFavor(cfg);
    const quiz = lady.quiz ?? this.newQuiz(cfg);
    const contest = lady.contest ?? this.newContest();
    const chosen = selectedItem ? selectedItem.replace(/^ITEM_/, '').toLowerCase() : null;
    switch (action) {
      case 'lilycove_lady.id':
        return result(lady.id);
      case 'lilycove_lady.gfx': {
        // SetLilycoveLadyGfx: el gráfico de la dama en VAR_OBJ_GFX_ID_0 y, la de concursos, su Pokémon en el 1.
        let p = this.session.requirePlayer().setVar('VAR_OBJ_GFX_ID_0', cfg.gfx[lady.id] ?? 0);
        if (lady.id === CONTEST) p = p.setVar('VAR_OBJ_GFX_ID_1', cfg.contest?.[contest.category]?.monGfx ?? 0);
        this.session.player = p;
        return result(lady.id === CONTEST ? 1 : 0);
      }
      // ---- concursos (Pokécubos)
      case 'lilycove_lady.contest_given':
        return result(contest.givenPokeblock ? 1 : 0);
      case 'lilycove_lady.contest_show_go_on_air':
        return result(contest.numGoodPokeblocksGiven >= cfg.threshold || contest.numOtherPokeblocksGiven >= cfg.threshold ? 1 : 0);
      case 'lilycove_lady.contest_category':
        return result(contest.category);
      case 'lilycove_lady.contest_buffer_names': {
        // Script_BufferContestLadyCategoryAndMonName: la categoría en STR_VAR_2 y el mote en STR_VAR_1.
        const values = cfg.contest?.[contest.category];
        return out({}, { 0: values ? text(values.monName) : '', 1: values ? text(values.categoryName) : '' });
      }
      case 'lilycove_lady.contest_mon_species':
        return out({ VAR_0x8005: this.speciesNumber(cfg.contest?.[contest.category]?.species ?? '') });
      case 'lilycove_lady.contest_set_given':
        this.save({ ...lady, contest: { ...contest, givenPokeblock: true } });
        return out();
      case 'lilycove_lady.contest_open_case': {
        // OpenPokeblockCaseForContestLady + PokeblockAction_GiveToContestLady: el estuche en modo DAR; el Pokécubo sale
        // del estuche, VAR_0x8004 = si era del sabor de su categoría y VAR_RESULT = su hueco (0xFFFF si no da ninguno).
        const blocks = player.data.pokeblocks ?? [];
        const index = (await this.presenter.choosePokeblock?.(blocks, 'lady')) ?? -1;
        const block = blocks[index];
        if (index < 0 || !block) return out({ VAR_RESULT: 0xffff });
        const flavor = (['spicy', 'dry', 'sweet', 'bitter', 'sour'] as const)[contest.category] ?? 'spicy';
        const sheen = block[flavor];
        const good = sheen !== 0;
        let next: Contest = good ? { ...contest, numGoodPokeblocksGiven: contest.numGoodPokeblocksGiven + 1 } : { ...contest, numOtherPokeblocksGiven: contest.numOtherPokeblocksGiven + 1 };
        // ContestLadySavePlayerNameIfHighSheen.
        if (good && contest.maxSheen <= sheen) next = { ...next, maxSheen: sheen, playerName: player.data.name };
        this.session.player = this.session.requirePlayer().with({ lilycoveLady: { ...lady, contest: next }, pokeblocks: blocks.filter((_b, k) => k !== index) });
        return out({ VAR_0x8004: good ? 1 : 0, VAR_RESULT: index });
      }
      case 'lilycove_lady.contest_show_on_air': {
        // PutLilycoveContestLadyShowOnTheAir: quién dio el mejor Pokécubo, el mote, la categoría y cómo le fue.
        const values = cfg.contest?.[contest.category];
        const state = contest.numGoodPokeblocksGiven >= cfg.threshold ? 'good' : contest.numGoodPokeblocksGiven === 0 ? 'bad' : 'normal';
        const show: TvShow = {
          kind: 'lilycove_contest_lady', active: true,
          data: { playerName: contest.playerName, nickname: values ? text(values.monName) : '', contestName: values ? text(values.contestName) : '', pokeblockState: state },
        };
        const current = this.session.requirePlayer();
        this.session.player = current.with({ tv: { ...current.data.tv, shows: addTvShow(current.data.tv?.shows ?? [], show) } });
        return out();
      }
      // ---- favores
      case 'lilycove_lady.favor_state':
        return result(favor.state === PRIZE ? PRIZE : favor.state === COMPLETED ? COMPLETED : READY);
      case 'lilycove_lady.favor_request':
        return out({}, { 0: text(cfg.favors[favor.favorId]?.request ?? '') });
      case 'lilycove_lady.favor_other_player':
        return favor.playerName ? out({ [resultVar ?? 'VAR_RESULT']: 1 }, { 2: favor.playerName }) : result(0);
      case 'lilycove_lady.favor_item_name':
        return out({}, { 1: await this.itemName(favor.itemId) });
      case 'lilycove_lady.favor_player_name':
        return out({}, { 2: favor.playerName });
      case 'lilycove_lady.favor_did_like':
        return result(favor.likedItem ? 1 : 0);
      case 'lilycove_lady.favor_open_bag': {
        // ItemMenu_GiveFavorLady: el objeto se entrega (sale de la mochila) y VAR_RESULT = TRUE.
        const item = await this.chooseItem('favor_lady');
        if (!item) return out({ VAR_RESULT: 0 });
        await this.removeItem(item);
        return out({ VAR_RESULT: 1 }, {}, `ITEM_${item.toUpperCase()}`);
      }
      case 'lilycove_lady.favor_does_like': {
        // DoesFavorLadyLikeItem: se apunta el objeto y quién lo dio; si es de los que le gustan cuenta uno (el mejor,
        // todos de golpe).
        const items = cfg.favors[favor.favorId]?.items ?? [];
        const liked = !!chosen && items.includes(chosen);
        const next: Favor = {
          ...favor, state: COMPLETED, itemId: chosen, playerName: player.data.name, likedItem: liked,
          numItemsGiven: liked ? (chosen === favor.bestItem ? cfg.threshold : favor.numItemsGiven + 1) : favor.numItemsGiven,
        };
        this.setFavor(lady, next);
        return out({ [resultVar ?? 'VAR_RESULT']: liked ? 1 : 0 }, { 1: await this.itemName(chosen) });
      }
      case 'lilycove_lady.favor_threshold':
        return result(favor.numItemsGiven >= cfg.threshold ? 1 : 0);
      case 'lilycove_lady.favor_prize': {
        // FavorLadyGetPrize: el premio (su número en la variable) y su nombre en STR_VAR_2.
        const prize = cfg.favors[favor.favorId]?.prize ?? '';
        this.setFavor(lady, { ...favor, state: PRIZE });
        return out({ [resultVar ?? 'VAR_RESULT']: this.itemNumber(prize) }, { 1: await this.itemName(prize) });
      }
      case 'lilycove_lady.favor_complete':
        this.setFavor(lady, { ...this.newFavor(cfg), state: COMPLETED });
        return out();
      // ---- concurso de preguntas
      case 'lilycove_lady.quiz_state':
        return result(quiz.state === PRIZE ? PRIZE : quiz.state === COMPLETED ? COMPLETED : READY);
      case 'lilycove_lady.quiz_author': {
        // GetQuizAuthor: si el jugador aún no puede escribir la respuesta, se pasa a la siguiente pregunta que sí.
        let q = quiz;
        if (!(await this.wordUnlocked(q.correctAnswer, player, config))) {
          let i = q.questionId;
          for (let k = 0; k < cfg.quiz.length; k++) {
            i = (i + 1) % cfg.quiz.length;
            if (await this.wordUnlocked(cfg.quiz[i]?.answer ?? EC_EMPTY_WORD, player, config)) break;
          }
          const next = cfg.quiz[i];
          q = { ...q, question: [...(next?.question ?? [])], correctAnswer: next?.answer ?? EC_EMPTY_WORD, prize: next?.prize ?? null, questionId: i, playerName: '' };
          this.setQuiz(lady, q);
        }
        const author = this.authorName(q, player);
        const notPlayer = q.playerTrainerId !== (player.data.trainerId >>> 0);
        const value = author.id === 0 ? 2 : author.id === 2 || notPlayer ? 1 : 0;
        return out({ [resultVar ?? 'VAR_RESULT']: value }, { 0: author.name });
      }
      case 'lilycove_lady.quiz_author_is_lady': {
        const author = this.authorName(quiz, player);
        return out({ [resultVar ?? 'VAR_RESULT']: author.id === 0 ? 1 : 0 }, { 0: author.name });
      }
      case 'lilycove_lady.quiz_waiting':
        return result(quiz.waitingForChallenger ? 1 : 0);
      case 'lilycove_lady.quiz_show_question':
      case 'lilycove_lady.quiz_get_answer': {
        // La pantalla de la pregunta ("X's quiz"), con el hueco de la respuesta.
        const data = await this.repository.getEasyChat().catch(() => null);
        if (!data) return out({ VAR_RESULT: 0 });
        const groups = availableGroups(data, config.easyChat, player, config.pokedex.nationalFlag);
        const title = text('gText_F700sQuiz').replace('{DYNAMIC 0}', this.authorName(quiz, player).name);
        const words = await this.presenter.composeEasyChat({
          title, columns: 2, words: [quiz.playerAnswer], groups,
          quiz: { mode: 'take', question: quiz.question, createText: text('gText_CreateAQuiz'), selectAnswerText: text('gText_SelectTheAnswer') },
        });
        if (!words) return out({ VAR_RESULT: 0, VAR_0x8004: 0 });
        this.setQuiz(lady, { ...quiz, playerAnswer: words[0] ?? EC_EMPTY_WORD });
        return out({ VAR_RESULT: 1, VAR_0x8004: 0 });
      }
      case 'lilycove_lady.quiz_is_correct': {
        const a = await this.word(quiz.correctAnswer);
        const b = await this.word(quiz.playerAnswer);
        return out({ [resultVar ?? 'VAR_RESULT']: a === b ? 1 : 0 }, { 0: a, 1: b });
      }
      case 'lilycove_lady.quiz_correct_answer':
        return out({}, { 2: await this.word(quiz.correctAnswer) });
      case 'lilycove_lady.quiz_prize_name':
        return out({}, { 0: await this.itemName(quiz.prize) });
      case 'lilycove_lady.quiz_prize_item':
        return out({ VAR_0x8005: quiz.prize ? this.itemNumber(quiz.prize) : 0 });
      case 'lilycove_lady.quiz_complete':
        this.setQuiz(lady, { ...quiz, state: COMPLETED });
        return out();
      case 'lilycove_lady.quiz_give_prize':
        this.setQuiz(lady, { ...quiz, state: PRIZE });
        return out();
      case 'lilycove_lady.quiz_clear_answer':
        this.setQuiz(lady, { ...quiz, playerAnswer: EC_EMPTY_WORD });
        return out();
      case 'lilycove_lady.quiz_open_bag': {
        // ItemMenu_ConfirmQuizLady: el premio de la pregunta del jugador se elige (se quita después).
        const item = await this.chooseItem('quiz_lady');
        return item ? out({ VAR_RESULT: 1 }, {}, `ITEM_${item.toUpperCase()}`) : out({ VAR_RESULT: 0 });
      }
      case 'lilycove_lady.quiz_pick_new': {
        // QuizLadyPickNewQuestion.
        const lady0 = this.authorName(quiz, player).id === 0;
        this.setQuiz(lady, this.pickQuestion(cfg, { ...quiz, prevQuestionId: lady0 ? quiz.questionId : cfg.quiz.length }));
        return out();
      }
      case 'lilycove_lady.quiz_clear_question':
        this.setQuiz(lady, { ...quiz, question: Array.from({ length: QUESTION_LEN }, () => EC_EMPTY_WORD), correctAnswer: EC_EMPTY_WORD });
        return out();
      case 'lilycove_lady.quiz_set_custom': {
        // QuizLadySetCustomQuestion: escribir la pregunta y su respuesta (con los avisos si falta una de las dos).
        const data = await this.repository.getEasyChat().catch(() => null);
        if (!data) return out({ VAR_RESULT: 0 });
        const groups = availableGroups(data, config.easyChat, player, config.pokedex.nationalFlag);
        const screens = data.screens;
        const words = await this.presenter.composeEasyChat({
          title: screens['17']?.title ?? '', columns: 2, words: [...quiz.question, quiz.correctAnswer], groups,
          quiz: { mode: 'make', question: quiz.question, createText: text('gText_CreateAQuiz'), selectAnswerText: text('gText_SelectTheAnswer') },
        });
        if (!words) return out({ VAR_RESULT: 0 });
        this.setQuiz(lady, { ...quiz, question: words.slice(0, QUESTION_LEN), correctAnswer: words[QUESTION_LEN] ?? EC_EMPTY_WORD });
        return out({ VAR_RESULT: 1 });
      }
      case 'lilycove_lady.quiz_take_prize':
        if (chosen) await this.removeItem(chosen);
        return out();
      case 'lilycove_lady.quiz_record':
        this.setQuiz(lady, { ...quiz, prize: chosen, playerTrainerId: player.data.trainerId >>> 0, playerName: player.data.name });
        return out();
      case 'lilycove_lady.quiz_set_waiting':
        this.setQuiz(lady, { ...quiz, waitingForChallenger: true });
        return out();
      default:
        return out();
    }
  }
}
