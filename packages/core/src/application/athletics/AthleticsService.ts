import { friendshipContext } from '../pokemon/friendshipContext';
import { AthleticEvent, ATHLETIC_FPS, ATHLETIC_STAT, type Athlete, type AthleticSetup } from '../../domain/athletics/AthleticEvent';
import { dayStats, performanceOf } from '../../domain/athletics/AthleticDay';
import {
  addAthletePoints, addStats, addTallies, ATHLETIC_COURSES, ATHLETIC_EVENTS, awardPoints, chooseAwards, chooseCheer, COURSE_EVENTS, courseTrophy, EMPTY_ATHLETICS, eventPoints, eventRanks, EVENT_TROPHIES, eventTrophies, finalOrder, medalists,
  medalistTrophies, openRooms, pickRivals, reachesGoal, recordCourse, totalEventWins, type AthleticAwards, type AthleticRival, type AthleticsData, type AthleticsState, type AthleticStat, type AthleticTally, type AthleticWare,
} from '../../domain/athletics/AthleticsRules';
import { BlockSmash } from '../../domain/athletics/BlockSmash';
import { CirclePush } from '../../domain/athletics/CirclePush';
import { DiscCatch } from '../../domain/athletics/DiscCatch';
import { GoalRoll } from '../../domain/athletics/GoalRoll';
import { HurdleRace } from '../../domain/athletics/HurdleRace';
import { ageBlender, addFruit, EMPTY_BLENDER, juiceEffect, juicePrice, JUICE_STATS, juiceTotal, mainFlavor, mixLevel, NO_JUICE, stepBlender, useServing, type Juice, type JuiceBlender } from '../../domain/athletics/Juice';
import { LampJump } from '../../domain/athletics/LampJump';
import { PennantRace } from '../../domain/athletics/PennantRace';
import { RelayRace } from '../../domain/athletics/RelayRace';
import { RingDrop } from '../../domain/athletics/RingDrop';
import { SnowThrow } from '../../domain/athletics/SnowThrow';
import { ItemId } from '../../domain/items/Item';
import { OBJ_EVENT_MON } from '../../domain/scripting/ScriptEngine';
import { adjustFriendship } from '../../domain/pokemon/Friendship';
import type { Pocket } from '../../domain/items/Item';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import type { RandomSource } from '../../domain/services/RandomSource';
import { text, textPages } from '../../shared/Texts';
import type { GameSession } from '../session/GameSession';
import type { AthleticRow, AthleticStageLine, AthleticsScreen, AthleticTeamView } from '../ports/driven/AthleticsScreens';
import type { IAudioPort } from '../ports/driven/IAudioPort';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IScriptPresenterPort } from '../ports/driven/IScriptPresenterPort';

/** Las pruebas, por su número. */
const EVENTS: readonly (new (setup: AthleticSetup) => AthleticEvent)[] = [HurdleRace, PennantRace, CirclePush, BlockSmash, DiscCatch, LampJump, RelayRace, RingDrop, SnowThrow, GoalRoll];
/** La característica de cada copa, en el orden de las copas. */
const COURSE_STATS = ['speed', 'power', 'skill', 'stamina', 'jump'] as const;
/** Las pruebas de una copa, y los equipos que juegan. */
const ROUNDS = 3;
const TEAM_SIZE = 3;
/** Lo que se pregunta por su número (GetPokeathlonStat): las diez primeras son las victorias de cada prueba. */
const ASKED: readonly AthleticStat[] = ['won', 'fans', 'joined', 'instructions', 'jumps', 'tackles', 'dashes', 'switches'];
/** Lo que se enseña en cada hoja de los registros; la de en medio es de las pruebas. */
const PAGES: readonly (readonly (AthleticStat | 'eventWins')[])[] = [['joined', 'won', 'last', 'bonuses', 'eventWins', 'eventLast'], [], ['instructions', 'dashes', 'jumps', 'tackles', 'switches', 'selfHits', 'points', 'failures', 'falls']];
/** La vuelta de la carrera de relevos. */
const [RELAY, LAP] = [6, 1024] as const;
/** Los rótulos de los trofeos y de cuánto en cuánto se enseñan. */
const DAYS = 7;
/** Dónde va el cuadro de puntos, en casillas. */
const POINTS_BOX = { left: 20, top: 1, width: 9, height: 2 } as const;
/** Lo que se deja en los textos del guion: el cuarto hueco es del motor. */
const OFFER_SLOTS = [0, 1, 2, 4, 5] as const;

/** Lo que hace falta de quien lleva los guiones. */
export interface AthleticsHost {
  /** La hora del aparato. */
  now(): number;
  /** El campo vuelve a verse tras una pantalla. */
  uncover(): Promise<void>;
  /** Vuelve la música del mapa. */
  restoreMusic(): void;
  /** El equipo ha cambiado: que lo sepan las pantallas. */
  partyChanged(): void;
  /** Dónde se está, para la amistad. */
  section(): string | null;
  /** El número de una especie (0, si no se sabe). */
  speciesNumber(id: string): number;
  /** ¿Tiene ya la Pokédex Nacional? */
  national(): Promise<boolean>;
}

/** Lo que se deja en el guion al volver. */
export interface AthleticsOutcome {
  readonly value?: number;
  readonly strVars?: Readonly<Record<number, string>>;
}

/** Cómo acabó la última copa, para el guion que la abrió. */
interface LastCourse { readonly total: number; readonly earned: number; readonly place: number }

/** Una función de los guiones. */
type Handler = (args: readonly number[], data: AthleticsData, silent: boolean) => AthleticsOutcome | number | void | Promise<AthleticsOutcome | number | void>;

/**
 * Las competiciones de Pokémon (`src/pokeathlon/`): elegir equipo, jugar una copa de tres pruebas con su ceremonia, los récords, las tiendas de
 * puntos y el zumo. Los guiones lo llevan todo con la orden `athletics <función> <variable> <números…>`.
 */
export class AthleticsService {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly presenter: IScriptPresenterPort,
    private readonly audio: IAudioPort,
    private readonly random: RandomSource,
    private readonly host: AthleticsHost,
  ) {}

  private loading: Promise<AthleticsData | null> | null = null;
  private last: LastCourse = { total: 0, earned: 0, place: 0 };

  /** Los datos de las competiciones, o `null` si el juego no las tiene. */
  load(): Promise<AthleticsData | null> {
    this.loading ??= this.repository.getAthletics?.().catch(() => null) ?? Promise.resolve(null);
    return this.loading as Promise<AthleticsData | null>;
  }

  /** Lo guardado. */
  state(): AthleticsState {
    return this.session.requirePlayer().data.athletics ?? EMPTY_ATHLETICS;
  }

  /** Lo guarda en la partida. */
  private save(athletics: AthleticsState): void {
    this.session.player = this.session.requirePlayer().with({ athletics });
  }

  /** La batidora. */
  blender(): JuiceBlender {
    return this.session.requirePlayer().data.juice ?? EMPTY_BLENDER;
  }

  /** Cambia la batidora. */
  private saveBlender(juice: JuiceBlender): void {
    this.session.player = this.session.requirePlayer().with({ juice });
  }

  /** Hace una función. Sin datos o sin esa función, `null`. `silent`: sin pantallas. */
  async run(name: string, args: readonly number[], silent: boolean): Promise<AthleticsOutcome | null> {
    const data = await this.load();
    const handler = this.handlers[name];
    if (!data || !handler) return null;
    const out = await handler(args, data, silent);
    return typeof out === 'number' ? { value: out } : out ?? {};
  }

  /** Lo que sabe hacer, por el nombre con el que lo piden los guiones. */
  private readonly handlers: Readonly<Record<string, Handler>> = {
    // Una copa: 1 si se deja sin empezar. Cómo ha ido se pregunta después.
    course: async ([course = 0, supreme = 0], data, silent) => (!silent && (await this.course(course, supreme !== 0, data)) ? 0 : 1),
    total: () => this.last.total,
    earned: () => this.last.earned,
    place: () => this.last.place,
    course_name: ([slot = 0, course = 0]) => ({ strVars: { [slot]: text(`athletics.course.${course}`) } }),
    // Las cuentas de siempre, los seguidores y los puntos para gastar.
    stat: ([n = 0]) => (n < ATHLETIC_EVENTS ? this.state().eventWins[n] : this.state().stats[ASKED[n - ATHLETIC_EVENTS] ?? 'won']) ?? 0,
    fans: ([less = 0, amount = 0]) => this.save(addStats(this.state(), { fans: less ? -amount : amount })),
    give_points: ([amount = 0]) => this.save(addAthletePoints(this.state(), amount)),
    take_points: ([amount = 0]) => this.save(addAthletePoints(this.state(), -amount)),
    has_points: ([amount = 0]) => (this.state().points >= amount ? 1 : 0),
    points: () => this.state().points,
    points_box: ([open = 0], _, silent) => (silent ? undefined : this.pointsBox(open !== 0)),
    candidates: () => this.candidates().length,
    // Los registros y las estatuas del último equipo campeón.
    statues: (_, data) => this.statues(data),
    records: ([page = 0], _, silent) => (silent ? undefined : this.records(page)),
    board: ([board = 0], _, silent) => (silent ? undefined : this.board(board)),
    // Las tiendas de puntos.
    daily_shop: (_, data, silent) => (silent ? undefined : this.dailyShop(data)),
    card_shop: (_, data, silent) => (silent ? undefined : this.cardShop(data)),
    in_stock: async (_, data) => ((await this.wares(data)).length > this.state().bought.length ? 1 : 0),
    cards: () => this.state().cards.length,
    // El zumo.
    offer: ([stand = 0], data) => this.offer(stand, data),
    offer_price: ([index = 0], data) => this.priceOf(index, data),
    offer_fans: ([index = 0], data) => data.offers[index]?.fans ?? 0,
    drink: async ([index = 0], data, silent) => (!silent && (await this.drink(data.offers[index]?.juice ?? NO_JUICE)) ? 1 : 0),
    juice: (_, data, silent) => (silent ? undefined : this.openBlender(data)),
  };

  // --- Una copa ---

  /** Las características de hoy de un Pokémon del jugador. */
  private today(mon: PokemonData, data: AthleticsData): number[] {
    return dayStats(performanceOf(data.performance, mon.speciesId), mon, new Date(this.host.now()).getDate(), data.natures);
  }

  /** Los que pueden competir: los del equipo y los de las cajas, sin los huevos. */
  private candidates(): PokemonData[] {
    const { party, boxes } = this.session.requirePlayer().data;
    return [...party, ...boxes.flat()].filter((mon): mon is PokemonData => mon !== null && !mon.isEgg);
  }

  /** Un Pokémon listo para competir. */
  private athlete(species: string, stats: readonly number[], data: AthleticsData): Athlete {
    const { size, large } = performanceOf(data.performance, species);
    return { stats, size, large };
  }

  /** Cómo se llama una especie. */
  private async speciesName(species: string): Promise<string> {
    return (await this.repository.getSpecies(species as PokemonData['speciesId']).catch(() => null))?.name ?? species;
  }

  /** El equipo de un rival, como se ve. */
  private async rivalView(rival: AthleticRival): Promise<AthleticTeamView> {
    return { name: rival.name, picture: rival.picture, mons: await Promise.all(rival.team.map(async (species) => ({ species, name: await this.speciesName(species), female: false, shiny: false }))) };
  }

  /** Enseña una pantalla. Sin ella, no hay nada que elegir. */
  private async show(screen: AthleticsScreen): Promise<readonly number[] | null> {
    return (await this.presenter.athletics?.(screen)) ?? null;
  }

  /** Una copa entera: elegir equipo, tres pruebas y la ceremonia. Devuelve si se ha jugado. */
  private async course(course: number, supreme: boolean, data: AthleticsData): Promise<boolean> {
    const candidates = this.candidates();
    const state = this.state();
    const focus = ATHLETIC_STAT[COURSE_STATS[course] ?? 'speed'];
    const picks = await this.show({
      kind: 'pick', title: text(`athletics.course.${course}`), focus, medal: course, mons: candidates.map((mon) => ({ mon, stats: this.today(mon, data), medals: state.medals[mon.speciesId] ?? 0 })),
    });
    const own = (picks ?? []).flatMap((at) => candidates[at] ?? []);
    if (own.length < TEAM_SIZE) {
      await this.host.uncover();
      return false;
    }
    // Los tres rivales, con sus Pokémon tal como son de siempre.
    const rivals = pickRivals((supreme ? data.rivals.supreme : data.rivals.courses)[course] ?? [], this.random);
    const player = this.session.requirePlayer().data;
    const teams: AthleticTeamView[] = [
      { name: player.name, picture: null, mons: await Promise.all(own.map(async (mon) => ({ species: mon.speciesId as string, name: mon.nickname ?? (await this.speciesName(mon.speciesId)), female: mon.gender === 'female', shiny: mon.shiny }))) },
      ...(await Promise.all(rivals.map((rival) => this.rivalView(rival)))),
    ];
    const athletes: Athlete[][] = [
      own.map((mon) => this.athlete(mon.speciesId, this.today(mon, data), data)), ...rivals.map((rival) => rival.team.map((species) => this.athlete(species, performanceOf(data.performance, species).base, data))),
    ];
    this.audio.playMusic(data.music.opening);
    await this.show({ kind: 'stage', teams, lines: this.openingLines(course, teams, rivals, state) });

    // Las tres pruebas.
    const scores: number[][] = [];
    const points: number[][] = [];
    let tallies: AthleticTally[][] | null = null;
    let instructions = 0;
    for (let round = 0; round < ROUNDS; round++) {
      const index = COURSE_EVENTS[course]?.[round] ?? 0;
      const event = await this.playEvent(index, round, { teams: athletes, data: data.tables, random: this.random }, teams, data);
      const result = event.scores();
      scores.push(result);
      points.push(eventPoints(index, result));
      const counts = event.counts;
      tallies = tallies === null ? counts.map((team) => team.map((tally) => ({ ...tally }))) : tallies.map((team, t) => team.map((tally, m) => addTallies(tally, counts[t]?.[m] ?? tally)));
      instructions += event.presses;
      await this.showResults(index, round, result, points, teams);
    }

    // La ceremonia: los premios se suman a lo que ya se tenía.
    const all = tallies ?? [];
    const awards = chooseAwards(all, [own.map((mon) => performanceOf(data.performance, mon.speciesId).base), ...rivals.map((rival) => rival.team.map((species) => performanceOf(data.performance, species).base))], this.random);
    const before = teams.map((_, team) => points.reduce((sum, round) => sum + (round[team] ?? 0), 0));
    const totals = before.map((sum, team) => sum + awardPoints(awards, team));
    const { order, tied } = finalOrder(totals, this.random);
    const winner = order[0] ?? 0;
    const total = totals[0] ?? 0;
    const mine = (list: readonly (readonly [number, number])[]): number => list.filter(([team]) => team === 0).length;
    this.save(recordCourse(state, {
      course, team: own.map((mon) => ({ species: mon.speciesId as string, gender: mon.gender })), scores, points, total, place: order.indexOf(0), tallies: all[0] ?? [],
      bonuses: mine(awards.noMiss) + mine(awards.leaders) + mine(awards.effort.winners), instructions,
    }));
    this.last = { total, earned: total, place: order.indexOf(0) };
    this.openRooms(data);
    const lines = this.closingLines({ course, teams, awards, before, totals, winner, tied, record: winner === 0 && total > (state.courses[course]?.points ?? 0) });
    this.audio.playMusic(data.music.closing);
    await this.show({ kind: 'stage', teams, lines });
    this.host.restoreMusic();
    await this.host.uncover();
    return true;
  }

  /** Una prueba: su cartel y ella misma, hasta que acaba. */
  private async playEvent(index: number, round: number, setup: AthleticSetup, teams: readonly AthleticTeamView[], data: AthleticsData): Promise<AthleticEvent> {
    const best = this.state().records[index]?.[0];
    await this.show({
      kind: 'card', event: index, round, name: text(`athletics.event.${index}`), place: text(`athletics.place.${index}`), rules: text(`athletics.rules.${index}`), about: text(`athletics.about.${index}`), needs: text(`athletics.needs.${index}`),
      best: best ? this.scoreText(index, best.score) : null,
    });
    const event = new (EVENTS[index] ?? HurdleRace)(setup);
    this.audio.playMusic(round === ROUNDS - 1 ? data.music.last : data.music.event);
    await this.show({ kind: 'event', index, event, teams, sounds: data.sounds, units: index === 0 ? 'time' : index === RELAY ? 'laps' : 'count' });
    // Si nadie la ha enseñado, se juega sola.
    while (!event.over) event.step({ pressed: new Set(), held: new Set() });
    return event;
  }

  /** Un resultado, con sus unidades. */
  scoreText(event: number, score: number): string {
    // La carrera se mide en segundos con dos decimales; los relevos, en vueltas con uno.
    const [whole, decimals] = event === 0 ? [Math.floor(score / ATHLETIC_FPS), String(Math.floor(((score % ATHLETIC_FPS) * 100) / ATHLETIC_FPS)).padStart(2, '0')] : event === RELAY ? [Math.floor(score / LAP), String(Math.floor(((score % LAP) * 10) / LAP))] : [score, ''];
    return text(`athletics.score.${event}`, { STR_VAR_1: whole, STR_VAR_2: decimals });
  }

  /** La tabla de resultados de una prueba, con lo que se dice al acabar cada una. */
  private async showResults(index: number, round: number, scores: readonly number[], points: readonly (readonly number[])[], teams: readonly AthleticTeamView[]): Promise<void> {
    const ranks = eventRanks(index, scores);
    const first = ranks.flatMap((rank, team) => (rank === 0 ? [team] : []));
    // Quién ha ganado, si es uno solo, y un comentario al azar de los de ese momento.
    const comments = [['first', 3], ['final', 5], ['results', 5]] as const;
    const [group, count] = comments[round] ?? comments[2];
    const lines = [
      first.length === 1 ? textPages('athletics.eventWinner', { STR_VAR_1: teams[first[0] ?? 0]?.name ?? '' }) : textPages('athletics.eventTie'),
      textPages(`athletics.${group}.${this.random.nextInt(count)}`),
    ].flat();
    await this.show({
      kind: 'results', name: text(`athletics.event.${index}`), teams, lines,
      rows: scores.map((score, team) => ({ place: ranks[team] ?? 0, score: this.scoreText(index, score), points: points.at(-1)?.[team] ?? 0, total: points.reduce((sum, one) => sum + (one[team] ?? 0), 0) })),
    });
  }

  /** Lo que se dice al empezar: la bienvenida y cada equipo con su frase. */
  private openingLines(course: number, teams: readonly AthleticTeamView[], rivals: readonly AthleticRival[], state: AthleticsState): AthleticStageLine[] {
    const cheer = chooseCheer(state, this.random);
    /** Las páginas de una frase, mirando a un equipo. */
    const pages = (list: readonly string[], team?: number): AthleticStageLine[] => list.map((page) => ({ text: page, ...(team === undefined ? {} : { team }) }));
    return [
      ...pages(textPages('athletics.welcome', { STR_VAR_1: text(`athletics.course.${course}`) })),
      ...teams.flatMap((team, i) => [
        ...pages(textPages('athletics.team', { STR_VAR_1: team.name, STR_VAR_2: team.mons[0]?.name ?? '', STR_VAR_3: team.mons[1]?.name ?? '', STR_VAR_5: team.mons[2]?.name ?? '' }), i),
        // El jugador se presenta con lo que mejor se le da; los demás, con su frase de siempre.
        ...pages(i === 0 ? textPages(`athletics.cheer.${cheer.line}`, { STR_VAR_2: cheer.value }) : (rivals[i - 1]?.line ?? '').split('\\p').map((page) => page.replace(/\\[nl]/g, '\n')), i),
      ]),
      ...pages(textPages('athletics.go')),
    ];
  }

  /** La ceremonia: los premios uno a uno, la suma y quién gana. */
  private closingLines(end: { readonly course: number; readonly teams: readonly AthleticTeamView[]; readonly awards: AthleticAwards; readonly before: readonly number[]; readonly totals: readonly number[]; readonly winner: number; readonly tied: boolean; readonly record: boolean }): AthleticStageLine[] {
    const { course, teams, awards, before, totals, winner, tied, record } = end;
    const lines: AthleticStageLine[] = [];
    /** Unas páginas, con los puntos que hay en ese momento. */
    const say = (key: string, vars: Readonly<Record<string, string | number>> = {}, more: Omit<AthleticStageLine, 'text'> = {}): void => { for (const page of textPages(`athletics.${key}`, vars)) lines.push({ text: page, ...more }); };
    /** El nombre de un equipo y el de uno de sus Pokémon, para un texto. */
    const names = ([team, member]: readonly [number, number]): Record<string, string> => ({ STR_VAR_1: teams[team]?.name ?? '', STR_VAR_2: teams[team]?.mons[member]?.name ?? '' });
    say('closing', {}, { totals: before });
    // La prima por ir con Pokémon a los que se les da mal, y los premios de cada uno.
    say('challenge');
    awards.challenge.forEach((points, team) => say('challengePoints', { STR_VAR_1: teams[team]?.name ?? '', STR_VAR_2: points }, { team }));
    say('individual');
    say('noMiss');
    if (awards.noMiss.length === 0) say('noMissNone');
    for (const one of awards.noMiss) say('noMissTeam', names(one), { team: one[0] });
    say('leader');
    for (const one of awards.leaders) say('leaderTeam', names(one), { team: one[0] });
    if (awards.effort.kind) {
      say('effort');
      say(`effort.${awards.effort.kind}`);
      for (const one of awards.effort.winners) say('effortTeam', names(one), { team: one[0] });
    }
    // La suma, y quién gana; si empatan, a sorteo.
    say('sum', {}, { totals });
    if (tied) say('tie');
    say('winner', { STR_VAR_1: totals[winner] ?? 0 });
    say('winnerTeam', { STR_VAR_1: teams[winner]?.name ?? '' }, { team: winner, winner });
    if (winner === 0) say('medal', { STR_VAR_1: teams[0]?.name ?? '', STR_VAR_2: text(`athletics.medal.${course}`) }, { team: 0, winner });
    if (record) say('record', { STR_VAR_1: teams[0]?.name ?? '', STR_VAR_2: text(`athletics.course.${course}`) }, { team: 0, winner });
    say('end');
    return lines;
  }

  /** El cuadro con los puntos que quedan, o se cierra. */
  private async pointsBox(open: boolean): Promise<void> {
    if (!open) return this.presenter.closeTextWindow();
    return this.presenter.showTextWindow(POINTS_BOX, [{ text: text('athletics.price', { points: this.state().points }), y: 1 }]);
  }

  /** Coloca las estatuas de los que ganaron la última copa; sin ellos, no se ven (ScrCmd_CreatePokeathlonFriendshipRoomStatues). */
  private statues(data: AthleticsData): void {
    const champions = this.state().statues;
    let player = this.session.requirePlayer();
    data.statues.forEach(({ look, hide }, i) => {
      const number = this.host.speciesNumber(champions[i]?.species ?? '');
      player = number > 0 ? player.setVar(look, OBJ_EVENT_MON | number).clearFlag(hide) : player.setFlag(hide);
    });
    this.session.player = player;
  }

  /** Pone las banderas de las salas que ya se pueden abrir. */
  private openRooms(data: AthleticsData): void {
    const open = openRooms(this.state());
    for (const room of ['trust', 'potential', 'friendship'] as const) if (open[room]) this.session.player = this.session.requirePlayer().setFlag(data.rooms[room]);
  }

  // --- Los registros ---

  /** Una hoja de los registros: lo general, las pruebas o lo que han hecho los Pokémon (PokeathlonRecords_Show). */
  private async records(page: number): Promise<void> {
    const state = this.state();
    /** Lo que vale una cuenta. */
    const value = (name: AthleticStat | 'eventWins'): number => (name === 'eventWins' ? totalEventWins(state) : state.stats[name] ?? 0);
    const rows: AthleticRow[] = page === 1 ? state.eventWins.map((wins, i) => ({ label: text(`athletics.eventWins.${i}`), value: String(wins) })) : (PAGES[page] ?? []).map((name) => ({ label: text(`athletics.${name}`), value: String(value(name)) }));
    await this.table(text(`athletics.page.${page}`), rows);
  }

  /** Los paneles de las salas: 0, la mejor marca de cada copa; 1, las medallas; 2, los récords de las pruebas; 3, los trofeos. */
  private async board(board: number): Promise<void> {
    const state = this.state();
    if (board === 0) {
      return this.table(text('athletics.courseRecord'), state.courses.map((one, course) => ({
        label: text(`athletics.course.${course}`), value: one ? String(one.points) : '---', ...(one ? { team: one.team, trophy: courseTrophy(one.points) } : {}),
      })));
    }
    if (board === 1) {
      const names = await Promise.all(Object.keys(state.medals).map(async (species) => [species, await this.speciesName(species)] as const));
      return this.table(text('athletics.medalists', { STR_VAR_1: medalists(state).length }), names.map(([species, name]) => ({ label: name, team: [species], medals: state.medals[species] ?? 0 })));
    }
    if (board === 2) {
      return this.table(text('athletics.eventRecord'), state.records.map((list, event) => ({
        label: text(`athletics.event.${event}`), value: list[0] ? this.scoreText(event, list[0].score) : '---', ...(list[0] ? { team: list[0].team, trophy: reachesGoal(event, list[0].score, EVENT_TROPHIES) ? 2 : 0 } : {}),
      })));
    }
    // Los trofeos: los de las copas, los de las especies con todas las medallas y los de las pruebas.
    const cups = state.courses.reduce((sum, one) => sum + courseTrophy(one?.points ?? 0), 0);
    return this.table(text('athletics.trophies', { STR_VAR_1: this.session.requirePlayer().data.name }), [
      { label: text('athletics.collectiveTrophy'), value: `${cups}/${ATHLETIC_COURSES * 2}` }, { label: text('athletics.trustTrophy'), value: String(medalistTrophies(state)) }, { label: text('athletics.potentialTrophy'), value: `${eventTrophies(state)}/${ATHLETIC_EVENTS}` },
    ]);
  }

  /** Enseña una lista y vuelve al mapa. */
  private async table(title: string, rows: readonly AthleticRow[]): Promise<void> {
    await this.show({ kind: 'table', title, rows });
    await this.host.uncover();
  }

  // --- Las tiendas de puntos ---

  /** El día de hoy, contado desde siempre: lo comprado se olvida al cambiar. */
  private weekday(): number {
    return new Date(this.host.now()).getDay();
  }

  /** Lo que se vende hoy. */
  private async wares(data: AthleticsData): Promise<readonly AthleticWare[]> {
    const { days, nationalDays } = data.shop;
    return ((await this.host.national()) ? nationalDays : days)[this.weekday() % DAYS] ?? [];
  }

  /** La tienda del día: cada cosa se vende una vez. */
  private async dailyShop(data: AthleticsData): Promise<void> {
    const wares = await this.wares(data);
    await this.shop(() => wares.map((ware, at) => ({ ...ware, sold: this.state().bought.includes(at) })), (at) => { const state = this.state(); this.save({ ...state, bought: [...state.bought, at] }); });
  }

  /** La tienda de tarjetas: van de seis en seis, y al comprar todas las de una tanda salen las siguientes. */
  private async cardShop(data: AthleticsData): Promise<void> {
    const { cards } = data.shop;
    /** Dónde empieza la tanda de ahora. */
    const from = (): number => {
      const next = cards.findIndex((_, i) => !this.state().cards.includes(i));
      return next < 0 ? -1 : Math.floor(next / 6) * 6;
    };
    const batch = from();
    if (batch < 0) return;
    await this.shop(() => cards.slice(batch, batch + 6).map((ware, i) => ({ ...ware, sold: this.state().cards.includes(batch + i) })), (at) => { const state = this.state(); this.save({ ...state, cards: [...state.cards, batch + at].sort((a, b) => a - b) }); });
  }

  /** Un mostrador en el que se paga con puntos: se compra de uno en uno hasta que se sale. */
  private async shop(wares: () => readonly (AthleticWare & { readonly sold: boolean })[], bought: (at: number) => void): Promise<void> {
    for (;;) {
      const list = wares();
      const items = await this.repository.getAllItems();
      /** Cómo se llama lo que se vende. */
      const nameOf = (id: string): string => items.get(ItemId(id))?.name ?? id;
      const at = await this.presenter.chooseFromList({
        title: text('athletics.points_left', { points: this.state().points }), cancellable: true,
        rows: list.map(({ item, price, sold }) => ({ label: nameOf(item), value: sold ? text('athletics.sold_out') : text('athletics.price', { points: price }) })),
      });
      const ware = list[at];
      if (!ware) return;
      if (ware.sold) await this.say(text('athletics.already_bought'));
      else if (ware.price > this.state().points) await this.say(text('athletics.not_enough'));
      else {
        const player = this.session.requirePlayer();
        const pocket = items.get(ItemId(ware.item))?.pocket;
        const added = pocket ? player.inventory.add(pocket, ItemId(ware.item), 1) : null;
        if (!added?.ok) {
          await this.say(text('athletics.no_room'));
          continue;
        }
        // Se cobra al meterlo en la mochila.
        this.session.player = player.withInventory(added.value);
        this.save(addAthletePoints(this.state(), -ware.price));
        bought(at);
        await this.say(text('athletics.bought', { item: nameOf(ware.item) }));
      }
    }
  }

  /** Dice una frase y espera a que se lea. */
  private async say(line: string): Promise<void> {
    await this.presenter.showMessage([line], { ask: 'none' });
    await this.presenter.closeMessage();
  }

  // --- El zumo ---

  /** El puesto de zumo de hoy: qué zumo tiene ese mostrador, y su dueño, su sabor, su precio, lo cargado que está y lo suave que es. */
  private offer(stand: number, data: AthleticsData): AthleticsOutcome {
    const index = data.offers.length > 0 ? (this.weekday() + 2 * stand) % data.offers.length : 0;
    const one = data.offers[index];
    if (!one) return { value: 0 };
    const words = [one.seller, text(`athletics.juice.${mainFlavor(one.juice)}`), this.priceOf(index, data), juiceTotal(one.juice), one.juice.mildness];
    return { value: index, strVars: Object.fromEntries(words.map((word, i) => [OFFER_SLOTS[i] ?? 0, String(word)])) };
  }

  /** Lo que cuesta uno de esos zumos. */
  private priceOf(index: number, data: AthleticsData): number {
    const one = data.offers[index];
    return one ? juicePrice(one.juice, one.fans) : 0;
  }

  /** Da un zumo a uno del equipo. Devuelve si alguien se lo ha bebido. */
  private async drink(juice: Juice): Promise<boolean> {
    const at = (await this.presenter.choosePartyMon?.()) ?? -1;
    const { party } = this.session.requirePlayer().data;
    const mon = party[at];
    if (!mon) return false;
    if (mon.isEgg) {
      await this.say(text('athletics.no_egg'));
      return false;
    }
    // Lo de antes se olvida: solo cuenta el último. Y le gusta.
    const drink = juiceEffect(juice);
    const happier = adjustFriendship(mon, 'vitamin', { ...(await friendshipContext(this.session, this.repository)), mapSection: this.host.section() });
    this.session.player = this.session.requirePlayer().with({ party: party.map((one, i) => (i === at ? { ...happier, drink } : one)) });
    this.host.partyChanged();
    /** Las características que cambian hacia un lado. */
    const which = (sign: number): string => JUICE_STATS.flatMap((_, i) => ((drink[i] ?? 0) * sign > 0 ? [text(`athletics.stat.${i}`)] : [])).join(', ');
    const [up, down] = [which(1), which(-1)];
    await this.presenter.showMessage([
      text('athletics.drank', { name: mon.nickname ?? (await this.speciesName(mon.speciesId)) }), ...(up ? [text('athletics.better', { stats: up })] : []), ...(down ? [text('athletics.worse', { stats: down })] : []),
    ], { ask: 'none' });
    await this.presenter.closeMessage();
    return true;
  }

  /** La caja con la batidora: lo que hay de cada fruto, echar uno, ver cómo va y dar de beber. */
  private async openBlender(data: AthleticsData): Promise<void> {
    const items = await this.repository.getAllItems();
    for (;;) {
      const player = this.session.requirePlayer();
      const blender = this.blender();
      /** Los que quedan de un fruto. */
      const count = (item: string): number => player.inventory.quantityOf(ItemId(item));
      const rows = [
        ...data.fruits.map(({ item }) => ({ label: items.get(ItemId(item))?.name ?? item, value: `×${count(item)}` })),
        { label: text('athletics.look'), value: blender.queue.length > 0 ? `+${blender.queue.length}` : '' }, { label: text('athletics.give'), value: `×${blender.servings}` },
      ];
      const at = await this.presenter.chooseFromList({ title: text('athletics.blender'), rows, cancellable: true });
      if (at < 0 || at >= rows.length) return;
      const fruit = data.fruits[at];
      if (fruit) await this.blend(at, fruit.item, items.get(ItemId(fruit.item))?.pocket ?? 'items');
      else if (at === data.fruits.length) await this.say(this.blendText(blender));
      else if (blender.servings === 0 || !blender.juice) await this.say(text('athletics.empty'));
      else if (await this.drink(blender.juice)) this.saveBlender(useServing(blender));
    }
  }

  /** Echa un fruto en la batidora, si hay y si cabe. */
  private async blend(at: number, item: string, pocket: Pocket): Promise<void> {
    const player = this.session.requirePlayer();
    const left = player.inventory.remove(pocket, ItemId(item), 1);
    if (!left.ok) return this.say(text('athletics.no_fruit'));
    const next = addFruit(this.blender(), at);
    if (!next) return this.say(text('athletics.full'));
    this.session.player = player.withInventory(left.value);
    this.saveBlender(next);
    return this.say(text('athletics.added'));
  }

  /** Cómo va lo que hay en la batidora. */
  private blendText(blender: JuiceBlender): string {
    if (blender.queue.length > 0) return text(`athletics.mixing.${mixLevel(blender)}`);
    if (!blender.juice || blender.servings === 0) return text('athletics.empty');
    return text('athletics.juice_is', { juice: text(`athletics.juice.${mainFlavor(blender.juice)}`), strong: juiceTotal(blender.juice), mild: blender.juice.mildness });
  }

  /** Un paso andando: la batidora se mueve. */
  async afterStep(): Promise<void> {
    const juice = this.session.player?.data.juice;
    if (!juice) return;
    const data = await this.load();
    const next = stepBlender(juice, data?.fruits ?? []);
    if (next !== juice) this.saveBlender(next);
  }

  /** Pasan los días: el zumo se suaviza y las tiendas vuelven a tener de todo. */
  daysPassed(days: number): void {
    const { juice, athletics } = this.session.requirePlayer().data;
    if (juice) this.saveBlender(ageBlender(juice, days));
    if (athletics && athletics.bought.length > 0) this.save({ ...athletics, bought: [] });
  }
}
