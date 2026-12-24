import { chooseContestMove, type ContestJson } from '../../domain/contest/ContestAi';
import { CONTEST_CATEGORIES, ContestGame, type ContestCategory, type Contestant, type ContestData, type ContestMoveInfo } from '../../domain/contest/ContestEngine';
import { markSeen } from '../../domain/pokedex/Pokedex';
import { CONTEST_WINNER_ARTIST, MUSEUM_CONTEST_WINNERS_START, NUM_CONTEST_HALL_WINNERS, NUM_CONTEST_WINNERS, NUM_PAINTING_CAPTIONS, type ContestWinner } from '../../domain/contest/ContestWinner';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { pokedexIds } from '../pokemon/pokedexIds';
import type { GameSession } from '../session/GameSession';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';

/** CONTEST_RANK_*. */
export const CONTEST_RANKS = ['normal', 'super', 'hyper', 'master'] as const;
const PLAYER_INDEX = 3;
/** Pañuelos que suben 20 una condición al concursar (CreateContestMonFromParty). */
const SCARVES: Readonly<Record<string, keyof Pick<Contestant, 'cool' | 'beauty' | 'cute' | 'smart' | 'tough'>>> = {
  red_scarf: 'cool', blue_scarf: 'beauty', pink_scarf: 'cute', green_scarf: 'smart', yellow_scarf: 'tough',
};

/** El nivel de cinta de una categoría (MON_DATA_COOL_RIBBON…: 0 ninguna, 1 normal… 4 master). */
export const contestRibbonLevel = (mon: PokemonData, category: ContestCategory): number => {
  let level = 0;
  CONTEST_RANKS.forEach((rank, i) => {
    if ((mon.ribbons ?? []).includes(`${category}_${rank}`)) level = Math.max(level, i + 1);
  });
  return level;
};

/** Un cuadro para mostrar: el ganador, su hueco (0–12) y si es el del artista. */
export interface ContestPainting {
  readonly winner: ContestWinner;
  readonly slot: number;
  readonly isForArtist: boolean;
}

export interface ContestEntry {
  readonly category: ContestCategory;
  readonly rank: number;
  readonly partyIndex: number;
  readonly contestants: readonly Contestant[];
  /** Gráfico (OBJ_EVENT_GFX_*) y especie de cada participante. */
  readonly gfx: readonly number[];
  readonly speciesIds: readonly string[];
  /** Personalidad y variocolor de cada participante (los rivales, 0 y no). */
  readonly personality: readonly number[];
  readonly shiny: readonly boolean[];
  game: ContestGame | null;
  standings: { readonly total: readonly number[]; readonly round2: readonly number[]; readonly place: readonly number[] } | null;
}

/** Lo que necesita la escena del concurso (startcontest) y la de resultados (showcontestresults). */
export interface ContestController {
  readonly entry: ContestEntry;
  readonly game: ContestGame;
  /** Los movimientos de la IA para la ronda (el del jugador lo elige la escena). */
  aiMoves(): Promise<(string | null)[]>;
  /** Al acabar las 5 rondas: la clasificación final. */
  finish(): void;
  /** Task_SetSeenWinnerMon: al pulsar A en los resultados, los cuatro Pokémon quedan vistos en la Pokédex. */
  markSeen(): Promise<void>;
}

/**
 * Los concursos del lado de los scripts (contest_util.c): inscribirse (TryEnterContestMon y SetContestants), los
 * datos que leen los scripts del salón, el juego (startcontest) y la cinta del ganador.
 */
export class ContestService {
  entry: ContestEntry | null = null;
  private json: ContestJson | null = null;

  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly random: IRandomPort,
  ) {}

  /** Los datos de los concursos, leídos una sola vez; `null` si el juego no los tiene. */
  async data(): Promise<ContestJson | null> {
    this.json ??= (await this.repository.getContest?.().catch(() => null)) ?? null;
    return this.json;
  }

  /** Los datos que pide el motor de reglas (moves.json y los efectos). */
  async rulesData(): Promise<ContestData> {
    const json = await this.data();
    const moves = await this.repository.getAllMoves();
    return {
      move: (id) => {
        const c = moves.get(id as never)?.contest;
        return c ? ({ category: c.category as ContestCategory, effect: c.effect, comboStarter: c.comboStarter, comboMoves: c.comboMoves } satisfies ContestMoveInfo) : undefined;
      },
      effect: (id) => json?.effects[id],
    };
  }

  /**
   * TryEnterContestMon: CANT_ENTER_CONTEST (0) si su cinta es de un rango menor, 1 si es igual, 2 si ya ganó uno
   * mayor, 3 si es un huevo y 4 si está debilitado. Si puede, elige los rivales (SetContestants) y calcula la
   * primera ronda.
   */
  async tryEnter(category: ContestCategory, rank: number, partyIndex: number, config: { readonly gameClearFlag: string; readonly playerGfx: { readonly male: number; readonly female: number } }): Promise<number> {
    const player = this.session.requirePlayer();
    const mon = player.data.party[partyIndex];
    if (!mon) return 0;
    if (mon.isEgg) return 3;
    if (mon.currentHp === 0) return 4;
    const ribbon = contestRibbonLevel(mon, category);
    const eligibility = ribbon > rank ? 2 : ribbon >= rank ? 1 : 0;
    if (!eligibility) return 0;
    const json = await this.data();
    if (!json) return 0;
    const postgame = player.hasFlag(config.gameClearFlag);
    const pool = json.opponents.filter((o) => o.rank === CONTEST_RANKS[rank] && (postgame ? o.filter !== 'no_postgame' : o.filter !== 'only_postgame') && o.categories.includes(category));
    const contestants: Contestant[] = [];
    const gfx: number[] = [];
    const speciesIds: string[] = [];
    for (let i = 0; i < 3; i++) {
      const pick = pool.splice(this.random.nextInt(65536) % Math.max(1, pool.length), 1)[0];
      if (!pick) break;
      contestants.push({ nickname: pick.nickname, trainerName: pick.trainerName, species: pick.species, moves: pick.moves, ...pick.condition, aiFlags: pick.aiFlags, isPlayer: false });
      gfx.push(pick.trainerGfx);
      speciesIds.push(pick.species);
    }
    // CreateContestMonFromParty (el jugador es el último, TryPutPlayerLast).
    const stats = { cool: mon.condition?.cool ?? 0, beauty: mon.condition?.beauty ?? 0, cute: mon.condition?.cute ?? 0, smart: mon.condition?.smart ?? 0, tough: mon.condition?.tough ?? 0 };
    const scarf = SCARVES[mon.heldItemId ?? ''];
    if (scarf) stats[scarf] = Math.min(255, stats[scarf] + 20);
    const species = await this.repository.getSpecies(mon.speciesId).catch(() => null);
    contestants.push({
      nickname: mon.nickname ?? species?.name.toUpperCase() ?? String(mon.speciesId),
      trainerName: player.data.name,
      species: String(mon.speciesId),
      moves: mon.moves.map((m) => String(m.moveId)),
      ...stats,
      sheen: mon.condition?.sheen ?? 0,
      aiFlags: [],
      isPlayer: true,
    });
    gfx.push(player.data.gender === 'female' ? config.playerGfx.female : config.playerGfx.male);
    speciesIds.push(String(mon.speciesId));
    const game = new ContestGame(category, contestants, await this.rulesData(), this.random);
    const personality = [...contestants.slice(0, -1).map(() => 0), mon.personality];
    const shiny = [...contestants.slice(0, -1).map(() => false), mon.shiny];
    this.entry = { category, rank, partyIndex, contestants, gfx, speciesIds, personality, shiny, game, standings: null };
    this.artistWinner = null;
    return eligibility;
  }

  /** GetContestEntryEligibility sin inscribir (para el script de antes de elegir). */
  get playerIndex(): number {
    return PLAYER_INDEX;
  }

  /** ContestAI: el movimiento de cada rival para esta ronda. */
  async aiMoves(): Promise<(string | null)[]> {
    const json = await this.data();
    const entry = this.entry;
    if (!entry?.game || !json) return [];
    return entry.contestants.map((c, i) => (c.isPlayer ? null : c.moves[chooseContestMove(entry.game!, i, json.ai, this.random)] ?? null));
  }

  /** El controlador de la escena del concurso inscrito. */
  controller(): ContestController | null {
    const entry = this.entry;
    if (!entry?.game) return null;
    return { entry, game: entry.game, aiMoves: () => this.aiMoves(), finish: () => this.finish(), markSeen: () => this.markSeen() };
  }

  /**
   * CalculateFinalScores al acabar; al empezar los resultados (Task_ShowContestResults) se guarda el ganador para el
   * cuadro del salón y para el del artista (SaveContestWinner con el rango y con CONTEST_SAVE_FOR_ARTIST).
   */
  finish(): void {
    if (!this.entry?.game) return;
    this.entry.standings = this.entry.game.finalStandings();
    // BravoTrainerPokemonProfile_BeforeInterview1 (el último movimiento) y _2 (el puesto y el Pokémon).
    const e = this.entry;
    const player = e.contestants[PLAYER_INDEX];
    const mon = this.session.requirePlayer().data.party[e.partyIndex];
    this.session.contestInterview = {
      move: e.game?.status[PLAYER_INDEX]?.prevMove ?? null, place: e.standings?.place[PLAYER_INDEX] ?? 3,
      category: CONTEST_CATEGORIES.indexOf(e.category), rank: e.rank, species: String(mon?.speciesId ?? player?.species ?? ''), nickname: player?.nickname ?? '',
    };
    void this.saveWinner('hall');
    void this.saveWinner('artist');
  }

  /** gCurContestWinner: el ganador del último concurso, para el cuadro del artista. */
  artistWinner: ContestWinner | null = null;

  /**
   * SaveContestWinner: el ganador al salón (desplazando los demás), al hueco del museo de la categoría (solo si es
   * el del jugador) o solo para el artista. La leyenda del museo y del artista es aleatoria (Random() % 3).
   */
  async saveWinner(kind: 'hall' | 'museum' | 'artist'): Promise<boolean> {
    const e = this.entry;
    if (!e?.standings) return false;
    let i = 0;
    while (i < 3 && e.standings.place[i] !== 0) i++;
    if (kind === 'museum' && i !== PLAYER_INDEX) return false;
    const c = e.contestants[i];
    if (!c) return false;
    const categoryIndex = CONTEST_CATEGORIES.indexOf(e.category);
    const caption = (this.random.nextInt(65536) % NUM_PAINTING_CAPTIONS) + NUM_PAINTING_CAPTIONS * categoryIndex;
    const winner: ContestWinner = {
      species: c.species, personality: e.personality[i] ?? 0, isShiny: e.shiny[i] ?? false, monName: c.nickname, trainerName: c.trainerName,
      rank: e.rank, category: kind === 'hall' ? categoryIndex : caption,
    };
    if (kind === 'artist') {
      this.artistWinner = winner;
      return true;
    }
    const winners = [...(await this.winners())];
    if (kind === 'hall') {
      for (let k = NUM_CONTEST_HALL_WINNERS - 1; k > 0; k--) winners[k] = winners[k - 1] ?? null;
      winners[0] = winner;
    } else {
      winners[MUSEUM_CONTEST_WINNERS_START + categoryIndex] = winner;
    }
    this.session.player = this.session.requirePlayer().with({ contestWinners: winners });
    return true;
  }

  /** Los 13 cuadros guardados (los del salón, por defecto, gDefaultContestWinners). */
  async winners(): Promise<readonly (ContestWinner | null)[]> {
    const saved = this.session.requirePlayer().data.contestWinners;
    if (saved) return saved;
    const json = await this.data();
    return Array.from({ length: NUM_CONTEST_WINNERS }, (_, k) => {
      const d = json?.defaultWinners[k];
      if (!d || k >= NUM_CONTEST_HALL_WINNERS) return null;
      return {
        species: d.species, personality: 0, isShiny: false, monName: d.monName, trainerName: d.trainerName,
        rank: Math.max(0, CONTEST_RANKS.indexOf(d.rank as never)), category: Math.max(0, CONTEST_CATEGORIES.indexOf(d.category as never)),
      };
    });
  }

  /** CountPlayerMuseumPaintings. */
  async countMuseumPaintings(): Promise<number> {
    return (await this.winners()).slice(MUSEUM_CONTEST_WINNERS_START).filter((w) => w?.species).length;
  }

  /** showcontestpainting: el cuadro (CONTEST_WINNER_ARTIST es el del último concurso, sin leyenda). */
  async painting(id: number): Promise<ContestPainting | null> {
    if (id === CONTEST_WINNER_ARTIST) return this.artistWinner ? { winner: this.artistWinner, slot: MUSEUM_CONTEST_WINNERS_START + Math.trunc(this.artistWinner.category / NUM_PAINTING_CAPTIONS), isForArtist: true } : null;
    const winner = (await this.winners())[id - 1];
    return winner ? { winner, slot: id - 1, isForArtist: false } : null;
  }

  /** GiveMonArtistRibbon: la cinta del artista si ganó un MASTER con 800 puntos o más y no la tenía. */
  giveArtistRibbon(): boolean {
    const e = this.entry;
    const player = this.session.requirePlayer();
    const mon = e ? player.data.party[e.partyIndex] : undefined;
    if (!e?.standings || !mon || (mon.ribbons ?? []).includes('artist')) return false;
    if (e.standings.place[PLAYER_INDEX] !== 0 || e.rank !== 3 || (e.standings.total[PLAYER_INDEX] ?? 0) < 800) return false;
    const party = player.data.party.map((p, k) => (k === e.partyIndex ? { ...p, ribbons: [...(p.ribbons ?? []), 'artist'] } : p));
    this.session.player = player.with({ party });
    return true;
  }

  /** Apunta en la Pokédex a los concursantes que se han visto. */
  async markSeen(): Promise<void> {
    const e = this.entry;
    if (!e) return;
    this.session.player = markSeen(this.session.requirePlayer(), await pokedexIds(this.repository, e.speciesIds));
  }

  /** GET_CONTEST_WINNER_ID. */
  winnerId(): number {
    return this.entry?.standings?.place.indexOf(0) ?? 0;
  }

  /** HasMonWonThisContestBefore. */
  hasWonBefore(): boolean {
    const e = this.entry;
    const mon = e ? this.session.requirePlayer().data.party[e.partyIndex] : undefined;
    return !!e && !!mon && contestRibbonLevel(mon, e.category) > e.rank;
  }

  /** GiveMonContestRibbon: al ganador, la cinta siguiente de la categoría (una por concurso, hasta MASTER). */
  giveRibbon(): void {
    const e = this.entry;
    if (!e?.standings || e.standings.place[PLAYER_INDEX] !== 0) return;
    const player = this.session.requirePlayer();
    const mon = player.data.party[e.partyIndex];
    if (!mon) return;
    const level = contestRibbonLevel(mon, e.category);
    if (level > e.rank || level >= 4) return;
    const ribbon = `${e.category}_${CONTEST_RANKS[level]}`;
    const party = player.data.party.map((p, i) => (i === e.partyIndex ? { ...p, ribbons: [...(p.ribbons ?? []), ribbon] } : p));
    this.session.player = player.with({ party });
  }

  /** ShouldReadyContestArtist: ganó un Master con 800 puntos o más. */
  shouldReadyArtist(): boolean {
    const e = this.entry;
    return !!e?.standings && e.standings.place[PLAYER_INDEX] === 0 && e.rank === 3 && (e.standings.total[PLAYER_INDEX] ?? 0) >= 800;
  }

  /** Categoría por número (CONTEST_CATEGORY_*). */
  static category(n: number): ContestCategory {
    return CONTEST_CATEGORIES[n] ?? 'cool';
  }
}
