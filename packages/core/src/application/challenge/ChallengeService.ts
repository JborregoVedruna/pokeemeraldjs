import { trainedIvs } from '../../domain/pokemon/HyperTraining';
import { applyEvent, arcadeBoard, eventColor, ARCADE_EVENT, conditionPoints, majorStatus, type ArcadeBody } from '../../domain/challenge/Arcade';
import { addCastlePoints, castleEarned, castleRevive, CASTLE_PASS, CASTLE_START, ppLeft } from '../../domain/challenge/Castle';
import {
  brainAt, CHALLENGE_MODE, CHALLENGES, EMPTY_CHALLENGES, EMPTY_KEPT, keptKey, MAX_STREAK, pickSets, rivalGenes, rivalMind, roundLength, roundPoints, roundTrainers,
  type ChallengeData, type ChallengeFacility, type ChallengeKept, type ChallengeRival, type ChallengeRun, type ChallengeSet, type ChallengeState, type ChallengeTrainer,
} from '../../domain/challenge/Challenge';
import { mainType, pickFactoryRivals, pickRentals } from '../../domain/challenge/Factory';
import { hallLevel, hallRival, hallTrainer, HALL_CELLS, HALL_TOP } from '../../domain/challenge/Hall';
import { EMPTY_FRONTIER } from '../../domain/frontier/Frontier';
import { expForLevel } from '../../domain/mechanics/Experience';
import type { ItemId } from '../../domain/items/Item';
import type { MoveId } from '../../domain/pokemon/Move';
import type { Nature } from '../../domain/pokemon/Nature';
import type { PokemonData } from '../../domain/pokemon/PokemonInstance';
import { SpeciesId, type Species } from '../../domain/pokemon/Species';
import { fullyHealed } from '../../domain/mechanics/Healing';
import { calculateStats } from '../../domain/mechanics/StatCalculator';
import { statNature } from '../../domain/pokemon/PokemonInstance';
import type { PokemonFactory } from '../../domain/services/PokemonFactory';
import { TrainerId, type Trainer, type TrainerAiFlag, type TrainerPokemonTemplate } from '../../domain/trainer/Trainer';
import type { IDataRepositoryPort } from '../ports/driven/IDataRepositoryPort';
import type { IRandomPort } from '../ports/driven/IRandomPort';
import type { GameSession } from '../session/GameSession';

/** El nivel al que se lucha en las que no lo eligen: los que pasan de él bajan a él. */
const LEVEL = 50;
/** Lo más que se guarda de Puntos de Batalla. */
const MOST_POINTS = 9999;
/** De dónde se cuentan los aliados de la Torre, y cuántos hay. */
const FIRST_ALLY = 300;
const ALLIES = 5;
/** Cómo piensa el rival en cada escalón. */
const MINDS: readonly (readonly TrainerAiFlag[])[] = [[], ['check_bad_move'], ['check_bad_move', 'try_to_faint', 'check_viability']];
/** Lo que contesta la pista del tipo cuando no hay uno que se repita más. */
const NO_TYPE = 255;
/** El nivel mínimo para entrar en la Mansión. */
const HALL_LEVEL = 30;
/** Las características, en el orden en que las mira el juez, y el texto que dice cuál es la mejor. */
const JUDGED = [['hp', 122], ['attack', 123], ['defense', 124], ['speed', 127], ['spAttack', 125], ['spDefense', 126]] as const;
/** Los trofeos por la racha de la Torre. */
const TROPHIES = [20, 50, 100] as const;
/** La racha con la que se ganan las cintas en dobles y con aliado. */
const RIBBON_STREAK = 50;

/** Un combate de un reto, listo para empezar. */
export interface ChallengeBattle {
  readonly trainer: Trainer;
  readonly second: Trainer | null;
  readonly partner: Trainer | null;
  readonly double: boolean;
  readonly weather?: string;
}

/** Lo que pide una función a quien lleva los guiones. */
export interface ChallengeResult {
  /** Lo que se deja en la variable. */
  readonly value?: number;
  /** STR_VAR_n. */
  readonly strVars?: Readonly<Record<number, string>>;
  /** Una frase que decir, dejando el cuadro abierto. */
  readonly line?: string;
  readonly battle?: ChallengeBattle;
  /** Elegir equipo: cuántos y cuáles valen. */
  readonly choose?: { readonly count: number; readonly eligible: readonly number[]; readonly distinct: boolean };
  /** Enseñar los récords de una instalación en una modalidad. */
  readonly records?: { readonly facility: ChallengeFacility; readonly mode: number };
  readonly screen?: 'rentals' | 'swap' | 'hall' | 'heal' | 'scout' | 'arcade';
  /** Un Pokémon, un movimiento o un objeto: el guion lo quiere por su número. */
  readonly name?: { readonly kind: 'species' | 'move' | 'item'; readonly id: string };
  /** Guardar la partida para seguir otro día, y volver a la portada. */
  readonly save?: boolean;
  readonly reset?: boolean;
}

/** Lo que recibe cada función: los números del guion. */
type Handler = (args: readonly number[], data: ChallengeData) => ChallengeResult | number | void | Promise<ChallengeResult | number | void>;

/**
 * Los retos de combates seguidos: la Torre, la Fábrica, la Mansión, el Castillo y el Salón Recreativo. Los guiones lo llevan todo con la orden
 * `challenge <función> <variable> <números…>`; aquí está lo que hace cada una. Mientras se juega, el equipo del jugador es solo el del reto y el
 * suyo espera guardado (como en `FrontierService`).
 */
export class ChallengeService {
  constructor(
    private readonly session: GameSession,
    private readonly repository: IDataRepositoryPort,
    private readonly random: IRandomPort,
    private readonly factory: PokemonFactory,
  ) {}

  private data: Promise<ChallengeData | null> | null = null;
  /** Los datos de los retos, o `null` si el juego no los tiene. */
  load(): Promise<ChallengeData | null> {
    this.data ??= this.repository.getChallenges?.().catch(() => null) ?? Promise.resolve(null);
    return this.data;
  }

  /** Un número al azar menor que ese. */
  private readonly dice = (max: number): number => this.random.nextInt(Math.max(1, max));

  /** Lo guardado de los retos. */
  state(): ChallengeState {
    return (this.session.requirePlayer().data.frontier?.extra?.['challenges'] as ChallengeState | undefined) ?? EMPTY_CHALLENGES;
  }

  /** Lo guarda en la partida. */
  private save(state: ChallengeState): void {
    const player = this.session.requirePlayer();
    const frontier = player.data.frontier ?? EMPTY_FRONTIER;
    this.session.player = player.with({ frontier: { ...frontier, extra: { ...(frontier.extra ?? {}), challenges: state } } });
  }

  /** El reto en marcha. */
  get run(): ChallengeRun | null {
    return this.state().run;
  }

  /** El reto en marcha; sin él, falla: un guion se ha saltado empezarlo. */
  private current(): ChallengeRun {
    const { run } = this.state();
    if (!run) throw new Error('No hay ningún reto en marcha');
    return run;
  }

  /** Cambia el reto en marcha. */
  update(change: Partial<ChallengeRun>): void {
    this.save({ ...this.state(), run: { ...this.current(), ...change } });
  }

  /** Lo que se guarda de una modalidad. */
  kept(key = keptKey(this.current())): ChallengeKept {
    return this.state().kept[key] ?? EMPTY_KEPT;
  }

  /** Cambia lo que se guarda de la modalidad en marcha. */
  keep(change: Partial<ChallengeKept>, key = keptKey(this.current())): void {
    const state = this.state();
    this.save({ ...state, kept: { ...state.kept, [key]: { ...(state.kept[key] ?? EMPTY_KEPT), ...change } } });
  }

  /** El equipo con el que se juega. */
  party(): readonly PokemonData[] {
    return this.session.requirePlayer().data.party;
  }

  /** Cambia el equipo con el que se juega. */
  setParty(party: readonly PokemonData[]): void {
    this.session.player = this.session.requirePlayer().with({ party });
  }

  /** Hace una de las funciones. Sin datos o sin esa función, `null`. */
  async call(name: string, args: readonly number[]): Promise<ChallengeResult | null> {
    const data = await this.load();
    const handler = this.handlers[name];
    if (!data || !handler) return null;
    const out = await handler(args, data);
    return typeof out === 'number' ? { value: out } : out ?? {};
  }

  /** Lo que sabe hacer, por el nombre con el que lo piden los guiones. */
  private readonly handlers: Readonly<Record<string, Handler>> = {
    // Empezar, seguir, descansar y acabar.
    open: ([facility = 0, mode = 0, resume = 0, ...slots], data) => this.open(CHALLENGES[facility] ?? 'tower', mode, resume !== 0, slots, data),
    prepare: (_, data) => this.prepare(data),
    enter: () => this.enter(),
    leave: () => this.leave(),
    rest: () => this.rest(),
    save: () => ({ save: true }),
    reset: () => ({ reset: true }),
    continuing: () => (this.current().streak > 0 ? 1 : 0),
    battle_points: () => this.session.requirePlayer().data.frontier?.battlePoints ?? 0,
    give_points: ([amount = 0]) => this.addPoints(amount),
    take_points: ([amount = 0]) => this.addPoints(-amount),
    has_points: ([amount = 0]) => ((this.session.requirePlayer().data.frontier?.battlePoints ?? 0) >= amount ? 1 : 0),
    forget: () => this.save({ ...this.state(), run: null }),
    saved: () => (this.run?.saved ? 1 : 0),
    resume: () => (this.run ? this.update({ saved: false }) : undefined),
    forfeit: () => this.forfeit(),
    break: ([facility = 0, mode = 0, level = 0]) => this.breakStreak(keptKey({ facility: CHALLENGES[facility] ?? 'tower', mode, level })),
    // Cómo va.
    mode: () => this.run?.mode ?? 0,
    level: () => this.run?.level ?? 0,
    battle: () => this.current().battle,
    battle_number: () => this.current().battle + 1,
    round: () => this.current().round,
    streak: () => this.current().streak,
    round_won: () => (this.current().battle >= roundLength(this.current().facility) ? 1 : 0),
    next: () => this.next(),
    heal: () => this.heal(),
    complete: () => this.complete(),
    lose: () => this.lose(),
    points: () => this.points(false),
    award: () => this.points(true),
    // Quién viene.
    brain: () => brainAt(this.current().facility, this.current().mode, this.current().streak + 1),
    beaten: () => (this.current().beaten ? 1 : 0),
    defeat_brain: () => this.update({ beaten: true }),
    warned: () => this.warned(),
    rival_object: ([which = 0], data) => this.trainerOf(data, which).object,
    rival_name: ([slot = 0, which = 0], data) => ({ strVars: { [slot]: this.trainerOf(data, which).name } }),
    rival_line: ([line = 0, which = 0], data) => ({ line: this.trainerOf(data, which).lines[line] ?? '' }),
    call_rivals: (_, data) => this.callRivals(data),
    fight: (_, data) => this.fight(data),
    result: () => (this.session.lastBattleOutcome === 'win' ? 1 : 0),
    // El vestíbulo.
    can_enter: ([count = 0]) => this.canEnter(count || this.needed()),
    choose: ([count = 0]) => this.choose(count || this.needed()),
    picked: () => (this.picks.length > 0 ? 1 : 0),
    chosen: ([slot = 0]) => this.picks[slot] ?? NO_TYPE,
    judge: ([slot = 0, what = 0]) => this.judge(slot, what),
    repeated: () => this.repeated(),
    record: ([facility = 0, mode = 0, level = 0]) => this.kept(keptKey({ facility: CHALLENGES[facility] ?? 'tower', mode, level })).record,
    records: ([facility = 0, mode = 0]) => ({ records: { facility: CHALLENGES[facility] ?? 'tower', mode } }),
    // La racha que sigue viva en esa instalación, aunque ahora no se esté jugando.
    kept_streak: ([facility = 0, mode = 0, level = 0]) => {
      const { alive, streak } = this.kept(keptKey({ facility: CHALLENGES[facility] ?? 'tower', mode, level }));
      return alive ? streak : 0;
    },
    trophy: () => this.trophy(true),
    next_trophy: () => this.trophy(false),
    ribbon: () => (this.current().beaten ? 1 : 0),
    pair_ribbon: () => (this.current().mode !== CHALLENGE_MODE.single && this.current().streak >= RIBBON_STREAK ? 1 : 0),
    ally: ([ally = 0]) => this.update({ ally }),
    allied: () => this.run?.ally ?? 0,
    ally_object: (_, data) => data.trainers[FIRST_ALLY + (this.run?.ally ?? 0)]?.object ?? 0,
    make_allies: (_, data) => this.makeAllies(data),
    ally_mon: ([ally = 0, which = 0, what = 0], data) => this.allyMon(data, ally, which, what),
    // La Fábrica.
    rent: () => ({ screen: 'rentals' }),
    trade: () => ({ screen: 'swap' }),
    hint_species: ([slot = 0], data) => this.hintSpecies(slot, data),
    hint_move: (_, data) => this.hintMove(data),
    hint_type: (_, data) => this.hintType(data),
    type_name: ([slot = 0, type = 0], data) => ({ strVars: { [slot]: data.typeNames[type]?.[1] ?? '' } }),
    // La Mansión.
    can_hall: ([count = 1]) => this.canHall(count),
    choose_hall: ([mode = 0]) => this.chooseHall(mode),
    hall_alive: ([mode = 0]) => (this.hallKept(mode).alive ? 1 : 0),
    hall_species: ([mode = 0]) => ({ name: { kind: 'species', id: this.hallKept(mode).species ?? '' } }),
    used_species: () => Object.values(this.hallKept(0).best ?? {}).filter((streak) => streak > 0).length,
    total_streak: () => this.totalStreak(),
    hall_prize: ([given = 0, ...slots], data) => this.hallPrize(given, slots, data),
    hall_prizes: (_, data) => data.hall.prizes.filter(([streak]) => streak <= this.totalStreak()).length,
    hall_board: () => ({ screen: 'hall' }),
    hall_raise: () => this.raiseCell(),
    cell_rank: () => this.kept().cells?.[this.current().cell ?? 0] ?? 0,
    hall_maxed: () => this.kept().cells?.filter((rank) => rank >= HALL_TOP).length ?? 0,
    own_species: ([slot = 0]) => ({ name: { kind: 'species', id: String(this.party()[slot]?.speciesId ?? '') } }),
    // El Castillo.
    earn: () => this.earn(),
    lost_someone: () => (this.current().fainted ? 1 : 0),
    castle_points: () => this.kept().points ?? 0,
    spend: ([amount = 0]) => this.spend(amount),
    heal_counter: () => ({ screen: 'heal' }),
    scout_counter: () => ({ screen: 'scout' }),
    // El salón recreativo.
    arcade_board: () => ({ screen: 'arcade' }),
    event: () => this.current().event ?? ARCADE_EVENT.nothing,
    event_name: ([slot = 0, which = 0], data) => ({ strVars: { [slot]: eventColor(this.current().event ?? 0) === 0 ? this.trainerOf(data, which).name : this.session.requirePlayer().data.name } }),
    event_missed: () => (this.current().missed ? 1 : 0),
    event_gift: () => ({ name: { kind: 'item', id: this.current().gift ?? '' } }),
    event_points: () => (this.current().event === ARCADE_EVENT.points ? 1 : 3),
  };

  /** Empieza un reto nuevo o sigue el que se dejó a medias. */
  private async open(facility: ChallengeFacility, mode: number, resume: boolean, slots: readonly number[], data: ChallengeData): Promise<void> {
    const old = this.run;
    if (resume && old) {
      await this.equip();
      return this.update({ saved: false });
    }
    // La Fábrica no juega con el equipo del jugador: ahí el primer número es su nivel.
    const rental = facility === 'factory';
    const level = rental ? slots[0] ?? 0 : 0;
    const base = { facility, mode, level };
    const kept = this.kept(keptKey(base));
    const streak = kept.alive ? kept.streak : 0;
    const run: ChallengeRun = { ...base, battle: 0, streak, round: Math.floor(streak / roundLength(facility)), slots: rental ? [] : slots.filter((s) => s !== NO_TYPE), trainers: [], rivals: [], speed: 3 };
    this.save({ ...this.state(), run });
    // Con la racha rota, todo lo que se fue ganando por el camino vuelve al principio.
    if (!kept.alive) this.keep({ points: 0, ranks: [1, 1, 1], swaps: 0, cells: Array.from({ length: HALL_CELLS }, () => 0) });
    if (facility === 'castle') this.keep({ points: addCastlePoints(this.kept().points ?? 0, CASTLE_START) });
    // La Torre elige equipo después, en el mostrador.
    if (facility === 'tower') return;
    await this.equip();
    if (facility !== 'hall') await this.prepare(data);
  }

  /** Decide los rivales de la ronda y el equipo del primero. */
  private prepare(data: ChallengeData): Promise<void> | void {
    const run = this.current();
    // En la Mansión salen de uno en uno, según la casilla que se elija.
    if (run.facility === 'hall') return;
    if (run.trainers.length === 0) this.update({ trainers: roundTrainers(data, run, run.mode === CHALLENGE_MODE.multi ? 2 : 1, this.dice) });
    if (run.facility === 'factory' && !run.rentals) this.update({ rentals: pickRentals(data, run.round, run.level, this.kept().swaps ?? 0, this.dice) });
    return this.callRivals(data);
  }

  /** Prepara el equipo del rival que toca ahora. */
  private async callRivals(data: ChallengeData): Promise<void> {
    const run = this.current();
    if (run.facility === 'hall') return this.callHallRival(data);
    // Con aliado son dos, con dos Pokémon cada uno.
    const pair = run.mode === CHALLENGE_MODE.multi;
    const size = pair ? 2 : run.facility === 'tower' && run.mode === CHALLENGE_MODE.double ? 4 : 3;
    const numbers = pair ? [run.battle * 2, run.battle * 2 + 1] : [run.battle];
    const rivals: ChallengeRival[] = [];
    for (const n of numbers) {
      const id = run.trainers[n] ?? 0;
      if (run.facility === 'factory') rivals.push(...pickFactoryRivals(data, id, run.level, run.rentals ?? [], this.dice));
      else rivals.push(...pickSets(data.trainers[id]?.sets ?? [], data.sets, size, rivalGenes(id), LEVEL, this.dice, this.taken(rivals, data), data.spareItems));
    }
    // En el salón recreativo llegan sin nada en las manos: lo que lleven lo dirá el tablero.
    this.update({ rivals: run.facility === 'arcade' ? rivals.map((r) => ({ ...r, item: null })) : rivals, ...(run.rivals.length > 0 ? { beatenRivals: run.rivals } : {}), weather: '', gift: '', missed: false });
  }

  /** Las especies y los objetos de unos equipos, para no repetirlos. */
  private taken(rivals: readonly ChallengeRival[], data: ChallengeData): { species: string; item: string | null }[] {
    return rivals.map((r) => ({ species: this.setOf(data, r)?.species ?? '', item: r.item }));
  }

  /** Quién espera detrás de la casilla elegida de la Mansión. */
  private callHallRival(data: ChallengeData): void {
    const run = this.current();
    const cells = this.kept().cells ?? [];
    const cell = run.cell ?? 0;
    const rank = cells[cell] ?? 0;
    const mon = this.party()[0];
    const own = mon?.level ?? LEVEL;
    const trainer = hallTrainer(data, run, cell, rank, this.dice);
    // Contra la jefa el rango es el del nivel del jugador.
    const rival = hallRival(data, run, cell, rank, String(mon?.speciesId ?? ''), hallLevel(own, cells, cell), own, this.dice);
    this.update({
      trainers: [...run.trainers.slice(0, run.battle), trainer], used: [...(run.used ?? []), rival.set],
      rivals: run.mode === CHALLENGE_MODE.double ? [rival, rival] : [rival],
    });
  }

  /** Pone como equipo del jugador el del reto y guarda aparte el suyo. */
  private async equip(): Promise<void> {
    const run = this.current();
    const player = this.session.requirePlayer();
    const frontier = player.data.frontier ?? EMPTY_FRONTIER;
    // Ya puesto: seguir un reto o entrar en la sala no lo cambia dos veces.
    if (frontier.savedParty) return;
    const own = player.data.party;
    let party = run.party ?? run.slots.flatMap((slot) => own[slot] ?? []);
    if (!run.party && run.facility !== 'factory') {
      const bare = run.facility === 'castle' || run.facility === 'arcade';
      party = await Promise.all(party.map(async (mon) => {
        // La Mansión se juega al nivel que se traiga; en las demás, nadie pasa de 50.
        const fair = run.facility !== 'hall' && mon.level > LEVEL ? await this.atLevel(mon, LEVEL) : mon;
        const healed = await this.healed(fair);
        return bare ? { ...healed, heldItemId: null } : healed;
      }));
    }
    const { party: _rested, ...rest } = run;
    this.session.player = player.with({ party, frontier: { ...frontier, savedParty: own } });
    this.save({ ...this.state(), run: rest });
  }

  /** Entra en la sala: desde aquí se juega con el equipo del reto. */
  private async enter(): Promise<void> {
    if (this.run && this.run.facility === 'tower') await this.equip();
  }

  /** Sale de la sala: vuelve el equipo de siempre. */
  private leave(): void {
    const player = this.session.requirePlayer();
    const frontier = player.data.frontier;
    if (frontier?.savedParty) this.session.player = player.with({ party: frontier.savedParty, frontier: { ...frontier, savedParty: null } });
  }

  /** Descansar: el reto se queda como está, con su equipo, hasta otro día. */
  private rest(): void {
    this.update({ saved: true, party: this.party() });
  }

  /** La racha se da por perdida: se dejó el reto sin descansar. */
  private forfeit(): number {
    const { run } = this.state();
    if (!run) return 0;
    this.keep({ alive: false });
    this.leave();
    this.save({ ...this.state(), run: null });
    return run.mode;
  }

  /** Una racha que se deja a medias sin descansar se pierde. */
  private breakStreak(key: string): void {
    this.leave();
    this.keep({ alive: false }, key);
    this.save({ ...this.state(), run: null });
  }

  /** Lo guardado de la Mansión con unas reglas. */
  private hallKept(mode: number): ChallengeKept {
    return this.kept(keptKey({ facility: 'hall', mode, level: 0 }));
  }

  /** La suma de los récords de cada especie en la Mansión, de uno en uno. */
  private totalStreak(): number {
    return Object.values(this.hallKept(0).best ?? {}).reduce((sum, streak) => sum + streak, 0);
  }

  /** Premia la suma de los récords (BufferBattleHallStreak): 0, no hay ninguno; 1, toca premio; 2, todavía no; 3, ya se dieron todos. */
  private hallPrize(given: number, [total = 0, reached = 0, next = 0, points = 0]: readonly number[], data: ChallengeData): ChallengeResult {
    const { prizes } = data.hall;
    const streak = this.totalStreak();
    const now = prizes.filter(([target]) => target <= streak);
    const won = now.slice(given).reduce((sum, [, amount]) => sum + amount, 0);
    if (won > 0) this.addPoints(won);
    const last = prizes.length - 1;
    const strVars = { [total]: String(streak), [reached]: String(now.at(-1)?.[0] ?? prizes[0]?.[0] ?? 0), [next]: String(prizes[Math.min(last, now.length)]?.[0] ?? 0), [points]: String(won) };
    return { value: streak === 0 ? 0 : given > last ? 3 : now.length > given ? 1 : 2, strVars };
  }

  /** Un combate más de la racha, y a por el siguiente. */
  private next(): number {
    const run = this.current();
    this.update({ battle: run.battle + 1, streak: Math.min(MAX_STREAK, run.streak + 1) });
    return run.battle + 1;
  }

  /** Cura a los que juegan. */
  private async heal(): Promise<void> {
    this.setParty(await Promise.all(this.party().map((mon) => this.healed(mon))));
  }

  /** Apunta la racha y el récord. */
  private mark(alive: boolean): void {
    const run = this.current();
    const kept = this.kept();
    const species = String(this.party()[0]?.speciesId ?? '');
    const best = kept.best?.[species] ?? 0;
    const side = run.facility === 'factory' ? kept.swaps : run.facility === 'castle' ? kept.points : undefined;
    this.keep({
      alive, streak: run.streak, record: Math.max(kept.record, run.streak),
      // Con el récord se guardan los cambios o los puntos que se llevaban.
      ...(side !== undefined && run.streak > 0 && run.streak >= kept.record ? { atRecord: side } : {}),
      ...(run.facility === 'hall' ? { species, best: { ...(kept.best ?? {}), [species]: Math.max(best, run.streak) } } : {}),
    });
  }

  /** La ronda, ganada: la racha sigue viva para la próxima. */
  private complete(): void {
    this.mark(true);
    this.update({ round: this.current().round + 1 });
  }

  /** Se acabó la racha. */
  private lose(): void {
    this.mark(false);
  }

  /** Los Puntos de Batalla de la ronda; con `give`, además se dan. */
  private points(give: boolean): number {
    const run = this.current();
    // El jefe sale en el último combate de su ronda: al cobrar, la racha ya está en él.
    const amount = roundPoints(run.facility, run.round, brainAt(run.facility, run.mode, run.streak) !== 0);
    if (give) this.addPoints(amount);
    return amount;
  }

  /** Da (o quita) Puntos de Batalla. */
  addPoints(amount: number): void {
    const player = this.session.requirePlayer();
    const frontier = player.data.frontier ?? EMPTY_FRONTIER;
    this.session.player = player.with({ frontier: { ...frontier, battlePoints: Math.max(0, Math.min(MOST_POINTS, frontier.battlePoints + amount)) } });
  }

  /** Si ya se avisó de que viene el jefe; a partir de ahora, sí. */
  private warned(): number {
    const before = this.current().warned ? 1 : 0;
    this.update({ warned: true });
    return before;
  }

  /** Uno de los rivales de ahora. */
  private trainerOf(data: ChallengeData, which: number): ChallengeTrainer {
    const run = this.current();
    const per = run.mode === CHALLENGE_MODE.multi ? 2 : 1;
    return data.trainers[run.trainers[run.battle * per + which] ?? 0] as ChallengeTrainer;
  }

  /** El equipo preparado de un rival. */
  setOf(data: ChallengeData, rival: ChallengeRival): ChallengeSet | null {
    return (rival.hall ? data.hallSets : data.sets)[rival.set] ?? null;
  }

  /** Cómo se crea ese Pokémon. */
  private template(data: ChallengeData, rival: ChallengeRival): TrainerPokemonTemplate | null {
    const set = this.setOf(data, rival);
    if (!set) return null;
    const { iv } = rival;
    return {
      speciesId: SpeciesId(set.species), level: rival.level, nature: set.nature as Nature, evs: set.evs, moves: set.moves as readonly MoveId[],
      ivs: { hp: iv, attack: iv, defense: iv, spAttack: iv, spDefense: iv, speed: iv },
      ...(rival.item ? { heldItemId: rival.item as never } : {}), ...(rival.hp !== undefined ? { hpPercent: rival.hp } : {}),
      ...(rival.status ? { status: majorStatus(rival.status, this.dice) } : {}),
    };
  }

  /** Un Pokémon de los retos, ya hecho (los de alquiler y los que se enseñan). */
  async build(rival: ChallengeRival): Promise<PokemonData> {
    const template = this.template((await this.load()) as ChallengeData, rival) as TrainerPokemonTemplate;
    const player = this.session.requirePlayer().data;
    const [species, moves] = await Promise.all([this.repository.getSpecies(template.speciesId), this.repository.getAllMoves()]);
    const mon = this.factory.create({ species, level: rival.level, moves, originalTrainer: { name: player.name, id: player.trainerId }, template }, this.random).toJSON();
    return { ...mon, friendship: template.moves?.includes('frustration' as MoveId) ? 0 : 255, ...(rival.item ? { heldItemId: rival.item as never } : {}) };
  }

  /** Un rival con su equipo, como los demás entrenadores. */
  private trainer(data: ChallengeData, id: number, rivals: readonly ChallengeRival[], brain: boolean): Trainer {
    const run = this.current();
    const own = data.trainers[id] as ChallengeTrainer;
    const rank = (this.kept().cells ?? [])[run.cell ?? 0] ?? 0;
    return {
      id: TrainerId(`CHALLENGE_${id}`), trainerClass: own.trainerClass, name: own.name, gender: own.gender, sprite: own.sprite,
      party: rivals.flatMap((r) => this.template(data, r) ?? []), items: [], aiFlags: MINDS[rivalMind(run, brain, rank)] ?? [], doubleBattle: false, baseReward: 0,
      introText: null, defeatText: own.lines[2] ?? null, encounterMusic: null, battleMusic: brain ? data.brainMusic : data.music,
      // Los jefes, con su propia presentación.
      ...(brain && data.brainShowcases?.[run.facility] ? { showcase: data.brainShowcases[run.facility] as string } : {}),
    };
  }

  /** El combate de ahora. */
  private async fight(data: ChallengeData): Promise<ChallengeResult> {
    const run = this.current();
    const print = brainAt(run.facility, run.mode, run.streak + 1);
    const pair = run.mode === CHALLENGE_MODE.multi;
    const half = run.rivals.length / 2;
    const id = (which: number): number => (pair ? run.trainers[run.battle * 2 + which] : run.trainers[run.battle]) ?? 0;
    const ally = FIRST_ALLY + (run.ally ?? 0);
    // Cambio de equipos: el jugador lucha con los del rival, y el rival con los suyos.
    const swapped = run.event === ARCADE_EVENT.swap && run.facility === 'arcade';
    let first = this.trainer(data, id(0), pair ? run.rivals.slice(0, half) : run.rivals, print !== 0);
    if (swapped) {
      const mine = this.party();
      this.setParty(await Promise.all(run.rivals.map((r) => this.build(r))));
      first = { ...first, party: mine.map((mon) => ownTemplate(mon)) };
    }
    if (run.facility === 'castle') this.update({ startPp: ppLeft(this.party()) });
    return {
      battle: {
        trainer: first, second: pair ? this.trainer(data, id(1), run.rivals.slice(half), false) : null,
        partner: pair ? { ...this.trainer(data, ally, run.allies?.[run.ally ?? 0] ?? [], false), id: TrainerId(`CHALLENGE_${ally}`), backSprite: data.allyBack[run.ally ?? 0] ?? '' } : null,
        double: run.mode !== CHALLENGE_MODE.single, ...(run.weather ? { weather: run.weather } : {}),
      },
    };
  }

  /** Lo que hay que recordar al acabar un combate: cómo quedó el equipo. Lo llama quien lleva los guiones al volver al campo. */
  async afterBattle(): Promise<void> {
    const run = this.run;
    if (!run) return;
    if (run.facility === 'arcade') {
      this.update({ condition: conditionPoints(this.party(), run.round) });
      // Tras el cambio de equipos, cada cual recupera el suyo; y nadie se queda con lo que repartió el tablero.
      const own = this.session.requirePlayer().data.frontier?.savedParty ?? [];
      const team = run.slots.flatMap((slot) => own[slot] ?? []);
      this.setParty(await Promise.all(team.map(async (mon) => ({ ...(await this.healed(mon.level > LEVEL ? await this.atLevel(mon, LEVEL) : mon)), heldItemId: null }))));
    }
    if (run.facility === 'factory' && run.rentals) {
      // Los de alquiler salen siempre nuevos, con su objeto.
      this.setParty(await Promise.all(this.party().map(async (mon, i) => ({ ...(await this.healed(mon)), heldItemId: run.rentals?.[i]?.item ?? null }))));
    }
  }

  /** Los puestos que se han elegido en el mostrador, hasta que empiece el reto. */
  private picks: readonly number[] = [];

  /** Cuántos hacen falta en el mostrador de la Torre. */
  private needed(): number {
    return [3, 4, 2][this.run?.mode ?? 0] ?? 3;
  }

  /** Lo que dice el juez de uno del equipo: la suma de sus genes (0), el texto de su mejor característica (1) o cuánto vale esa (2). */
  private judge(slot: number, what: number): number {
    const ivs = this.party()[slot]?.ivs;
    if (!ivs) return 0;
    const best = Math.max(...JUDGED.map(([stat]) => ivs[stat]));
    if (what === 0) return JUDGED.reduce((sum, [stat]) => sum + ivs[stat], 0);
    // Si empatan varias, cualquiera de ellas.
    const tied = JUDGED.filter(([stat]) => ivs[stat] === best);
    return what === 1 ? tied[this.dice(tied.length)]?.[1] ?? 0 : best;
  }

  /** Quiénes pueden entrar en la Mansión: además de lo de siempre, los que tienen nivel. */
  private async hallEligible(): Promise<number[]> {
    return (await this.eligible()).filter((slot) => (this.party()[slot]?.level ?? 0) >= HALL_LEVEL);
  }

  /** Si hay uno para entrar solo o, por parejas, dos de la misma especie. */
  private async canHall(count: number): Promise<number> {
    const species = (await this.hallEligible()).map((slot) => String(this.party()[slot]?.speciesId));
    return species.some((one) => species.filter((other) => other === one).length >= count) ? 1 : 0;
  }

  /** Elegir para la Mansión: por parejas solo valen los que tienen otro igual. */
  private async chooseHall(mode: number): Promise<ChallengeResult> {
    const count = mode === CHALLENGE_MODE.single ? 1 : 2;
    const slots = await this.hallEligible();
    const same = (slot: number): number => slots.filter((other) => this.party()[other]?.speciesId === this.party()[slot]?.speciesId).length;
    return { choose: { count, eligible: slots.filter((slot) => same(slot) >= count), distinct: false } };
  }

  /** Si unos elegidos valen todos juntos: en la Mansión, que sean de la misma especie. */
  sameKind(slots: readonly number[]): boolean {
    return new Set(slots.map((slot) => String(this.party()[slot]?.speciesId))).size <= 1;
  }

  /** Si hay bastantes que puedan entrar sin repetir especie ni objeto. */
  private async canEnter(count: number): Promise<number> {
    const eligible = await this.eligible();
    const party = this.party();
    const species = new Set(eligible.map((i) => String(party[i]?.speciesId)));
    if (species.size < count) return 0;
    // ¿Hay algún grupo de ese tamaño en el que nadie repita?
    const fits = (from: number, chosen: readonly PokemonData[]): boolean => {
      if (chosen.length === count) return true;
      return eligible.slice(from).some((slot, i) => {
        const mon = party[slot] as PokemonData;
        const clash = chosen.some((c) => c.speciesId === mon.speciesId || (!!c.heldItemId && c.heldItemId === mon.heldItemId));
        return !clash && fits(from + i + 1, [...chosen, mon]);
      });
    };
    return fits(0, []) ? 1 : 0;
  }

  /** Los puestos del equipo que valen: ni huevos ni especies prohibidas. */
  async eligible(): Promise<number[]> {
    const all = await this.repository.getAllSpecies();
    return this.party().flatMap((mon, i) => (mon.isEgg || all.get(mon.speciesId)?.frontierBanned ? [] : [i]));
  }

  /** Pide elegir equipo; quien lleva los guiones llama luego a `chose`. */
  private async choose(count: number): Promise<ChallengeResult> {
    return { choose: { count, eligible: await this.eligible(), distinct: true } };
  }

  /** Los que se han elegido. */
  chose(slots: readonly number[] | null): void {
    this.picks = slots ?? [];
    // La Torre ya ha empezado en el mostrador.
    if (slots && this.run) this.update({ slots });
  }

  /** Si entre los elegidos se repite la especie (1) o el objeto (2). */
  private repeated(): number {
    const mons = (this.run?.slots ?? []).flatMap((slot) => this.party()[slot] ?? []);
    const items = mons.flatMap((mon) => (mon.heldItemId ? [String(mon.heldItemId)] : []));
    if (new Set(mons.map((mon) => String(mon.speciesId))).size < mons.length) return 1;
    return new Set(items).size < items.length ? 2 : 0;
  }

  /** Qué trofeo toca por la racha de la Torre (1, 2 o 3), 4 si ya se dieron todos y 0 si no hay ninguno que dar. `take`: se lo lleva. */
  private trophy(take: boolean): number {
    const state = this.state();
    const record = this.kept(keptKey({ facility: 'tower', mode: CHALLENGE_MODE.single, level: 0 })).record;
    const given = state.kept['trophies']?.streak ?? 0;
    if (given >= TROPHIES.length) return TROPHIES.length + 1;
    if (record < (TROPHIES[given] as number)) return 0;
    if (take) this.keep({ streak: given + 1 }, 'trophies');
    return given + 1;
  }

  /** El equipo de los cinco aliados, distinto del que lleva el jugador. */
  private makeAllies(data: ChallengeData): void {
    const own = this.current().slots.flatMap((slot) => this.party()[slot] ?? []).map((mon) => ({ species: String(mon.speciesId), item: mon.heldItemId ? String(mon.heldItemId) : null }));
    this.update({ allies: Array.from({ length: ALLIES }, (_, i) => pickSets(data.trainers[FIRST_ALLY + i]?.sets ?? [], data.sets, 2, rivalGenes(FIRST_ALLY + i), LEVEL, this.dice, own, data.spareItems)) });
  }

  /** Lo que enseña un aliado de uno de sus dos Pokémon: la especie (0) o su primer movimiento (1). */
  private allyMon(data: ChallengeData, ally: number, which: number, what: number): ChallengeResult {
    const rival = this.run?.allies?.[ally]?.[which];
    const set = rival ? this.setOf(data, rival) : null;
    return { name: what === 0 ? { kind: 'species', id: set?.species ?? '' } : { kind: 'move', id: set?.moves[0] ?? '' } };
  }

  /** Los seis de alquiler, hechos. */
  rentals(): Promise<PokemonData[]> {
    return Promise.all((this.current().rentals ?? []).map((r) => this.build(r)));
  }

  /** Se queda con tres de los seis, en ese orden. */
  async rented(order: readonly number[]): Promise<void> {
    const all = this.current().rentals ?? [];
    const chosen = order.flatMap((i) => all[i] ?? []);
    this.update({ rentals: chosen });
    this.setParty(await Promise.all(chosen.map((r) => this.build(r))));
  }

  /** Los que llevaba el rival vencido: se puede cambiar uno por uno de los propios. */
  beatenRivals(): Promise<PokemonData[]> {
    return Promise.all(this.lastRivals.map((r) => this.build(r)));
  }

  /** El equipo del último rival de la Fábrica. */
  private get lastRivals(): readonly ChallengeRival[] {
    return this.current().beatenRivals ?? [];
  }

  /** Cambia uno de los propios por uno del rival vencido. */
  async swapped(own: number, theirs: number): Promise<void> {
    const taken = this.lastRivals[theirs];
    if (!taken) return;
    const rentals = (this.current().rentals ?? []).map((r, i) => (i === own ? taken : r));
    this.update({ rentals });
    this.keep({ swaps: (this.kept().swaps ?? 0) + 1 });
    const mon = await this.build(taken);
    this.setParty(this.party().map((old, i) => (i === own ? mon : old)));
  }

  /** Pista de la Fábrica: la especie de uno de los que vienen. */
  private hintSpecies(slot: number, data: ChallengeData): ChallengeResult {
    const rival = this.current().rivals[slot];
    return { name: { kind: 'species', id: rival ? this.setOf(data, rival)?.species ?? '' : '' } };
  }

  /** Pista de la Fábrica: un movimiento del primero que viene. */
  private hintMove(data: ChallengeData): ChallengeResult {
    const rival = this.current().rivals[0];
    const moves = rival ? this.setOf(data, rival)?.moves ?? [] : [];
    return { name: { kind: 'move', id: moves[this.dice(moves.length)] ?? '' } };
  }

  /** Pista de la Fábrica: el tipo que más se repite, o 255 si no hay uno. */
  private async hintType(data: ChallengeData): Promise<ChallengeResult> {
    const types = await Promise.all(this.current().rivals.map(async (r) => (await this.speciesOf(this.setOf(data, r)?.species ?? '')).types));
    const type = mainType(types);
    return { value: type ? data.typeNames.findIndex(([id]) => id === type) : NO_TYPE };
  }

  /** Lo de una especie. */
  private speciesOf(id: string): Promise<Species> {
    return this.repository.getSpecies(SpeciesId(id));
  }

  /** La casilla elegida en la Mansión. */
  async chooseCell(cell: number): Promise<void> {
    this.update({ cell });
    this.callHallRival((await this.load()) as ChallengeData);
  }

  /** ¿El próximo combate de la Mansión es contra su jefa? */
  get bossNext(): boolean {
    return !!this.run && brainAt('hall', this.run.mode, this.run.streak + 1) !== 0;
  }

  /** Al ganar, la casilla sube un rango. */
  private raiseCell(): void {
    const cell = this.current().cell ?? 0;
    this.keep({ cells: (this.kept().cells ?? []).map((rank, i) => (i === cell ? Math.min(HALL_TOP, rank + 1) : rank)) });
  }

  /** Los puntos del Castillo que deja el combate; los caídos vuelven con un PS. */
  private earn(): number {
    const run = this.current();
    const party = this.party();
    const raised = run.rivals.filter((r) => r.level > LEVEL).length;
    const points = castleEarned(party, run.startPp ?? ppLeft(party), raised);
    this.keep({ points: addCastlePoints(this.kept().points ?? 0, points) });
    this.update({ fainted: party.some((mon) => mon.currentHp === 0) });
    this.setParty(castleRevive(party));
    return points;
  }

  /** Gasta puntos del Castillo. */
  spend(amount: number): void {
    this.keep({ points: addCastlePoints(this.kept().points ?? 0, -amount) });
  }

  /** Lo que cuesta pasar sin luchar un combate del Castillo. */
  readonly passPrice = CASTLE_PASS;

  /** El tablero del salón recreativo para este combate. */
  async board(): Promise<number[]> {
    const run = this.current();
    return arcadeBoard((await this.load()) as ChallengeData, run.round, run.battle, run.condition ?? 0, this.dice);
  }

  /** Lo que ha tocado en el tablero: se aplica a quien le caiga. */
  async drawn(event: number): Promise<void> {
    const run = this.current();
    const data = (await this.load()) as ChallengeData;
    const bodies = event < 9
      ? await Promise.all(run.rivals.map(async (r): Promise<ArcadeBody> => { const mon = await this.build(r); return { types: (await this.speciesOf(String(mon.speciesId))).types, ability: String(mon.abilityId) }; }))
      : await Promise.all(this.party().map(async (mon): Promise<ArcadeBody> => ({ types: (await this.speciesOf(String(mon.speciesId))).types, ability: String(mon.abilityId) })));
    // Los niveles que se regalan pueden pasar de 50.
    const species = new Map(await Promise.all(this.party().map(async (mon) => [String(mon.speciesId), await this.speciesOf(String(mon.speciesId))] as const)));
    const raise = (mon: PokemonData, levels: number): PokemonData => atLevel(mon, mon.level + levels, species.get(String(mon.speciesId)) as Species);
    const out = applyEvent(data, event, run.round, this.party(), run.rivals, bodies, raise, this.dice);
    this.setParty(out.party);
    const speed = run.speed ?? 3;
    this.update({
      event, rivals: out.rivals, weather: out.weather ?? '', missed: out.missed ?? false, gift: out.gift ?? '',
      // Más rápido, más lento o a su aire, desde el siguiente combate.
      speed: event === ARCADE_EVENT.faster ? Math.min(data.arcade.delays.length - 1, speed + 1) : event === ARCADE_EVENT.slower ? Math.max(0, speed - 1) : speed,
      random: event === ARCADE_EVENT.random,
    });
  }

  /** Un Pokémon con todo recuperado. */
  private async healed(mon: PokemonData): Promise<PokemonData> {
    return fullyHealed(mon, await this.repository.getAllMoves());
  }

  /** Ese Pokémon a otro nivel. */
  private async atLevel(mon: PokemonData, level: number): Promise<PokemonData> {
    return atLevel(mon, level, await this.speciesOf(String(mon.speciesId)));
  }
}

/** El mismo Pokémon a otro nivel, con sus estadísticas de ese nivel y los PS que le faltaran. */
export const atLevel = (mon: PokemonData, level: number, species: Species): PokemonData => {
  const stats = calculateStats(species.baseStats, trainedIvs(mon), mon.evs, level, statNature(mon), String(mon.speciesId) === 'shedinja' || !!species.singleHp);
  return { ...mon, level, experience: expForLevel(species.growthRate, level), stats, currentHp: Math.min(stats.hp, Math.max(mon.currentHp > 0 ? 1 : 0, mon.currentHp + stats.hp - mon.stats.hp)) };
};

/** La plantilla de un Pokémon ya hecho, para que lo lleve el rival. */
const ownTemplate = (mon: PokemonData): TrainerPokemonTemplate => ({
  speciesId: mon.speciesId, level: mon.level, abilityId: String(mon.abilityId), nature: mon.nature, ivs: trainedIvs(mon), evs: mon.evs, moves: mon.moves.map((slot) => slot.moveId),
  ...(mon.nickname ? { nickname: mon.nickname } : {}), ...(mon.heldItemId ? { heldItemId: mon.heldItemId as ItemId } : {}),
});
