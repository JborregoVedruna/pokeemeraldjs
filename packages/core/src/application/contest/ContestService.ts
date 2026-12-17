import { chooseContestMove, type ContestJson } from '../../domain/contest/ContestAi';
import { CONTEST_CATEGORIES, ContestGame, type ContestCategory, type Contestant, type ContestData, type ContestMoveInfo } from '../../domain/contest/ContestEngine';
import { markSeen } from '../../domain/pokedex/Pokedex';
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

export interface ContestEntry {
  readonly category: ContestCategory;
  readonly rank: number;
  readonly partyIndex: number;
  readonly contestants: readonly Contestant[];
  /** Gráfico (OBJ_EVENT_GFX_*) y especie de cada participante. */
  readonly gfx: readonly number[];
  readonly speciesIds: readonly string[];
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
    this.entry = { category, rank, partyIndex, contestants, gfx, speciesIds, game, standings: null };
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

  /** CalculateFinalScores al acabar. */
  finish(): void {
    if (this.entry?.game) this.entry.standings = this.entry.game.finalStandings();
  }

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
