import type { RandomSource } from '../services/RandomSource';
import { ATHLETIC_COUNTERS, ATHLETIC_FPS, type AthleticCounter, type AthleticsTables } from './AthleticEvent';
import type { Performance } from './AthleticDay';
import type { Juice, JuiceFruit } from './Juice';

/**
 * Las reglas de una copa de pruebas (`src/pokeathlon/`): cuáles se juegan, cuántos puntos valen, los premios del final y lo que queda apuntado.
 * Las copas y las pruebas van por su número, en el orden del original.
 */

/** Las tres pruebas de cada copa. */
export const COURSE_EVENTS: readonly (readonly number[])[] = [[0, 1, 6], [3, 2, 9], [8, 9, 1], [7, 6, 3], [5, 4, 0]];
/** Las pruebas que hay, y las copas (una por medalla). */
export const ATHLETIC_EVENTS = 10;
export const ATHLETIC_COURSES = 5;
/** Lo más que da una prueba y lo más que se apunta de una copa. */
const MOST_POINTS = 200;
export const MOST_COURSE_POINTS = 999;
/** Lo más que se guarda de puntos de atleta y de cada cuenta. */
export const MOST_ATHLETE_POINTS = 99999;
const MOST_COUNT = 9999999;
/** Los resultados que se recuerdan de cada prueba. */
export const RECORD_RANKS = 5;
/** Lo que se paga por puesto en la prueba que no cuenta los puntos tal cual, y por cada tanto. */
const RANK_POINTS = [100, 80, 70, 60] as const;
const GOAL_POINTS = 5;
/** La carrera (0) la gana quien menos tarda; la última (9) reparte por puestos. */
const TIMED_EVENT = 0;
const RANKED_EVENT = 9;
/** El resultado que hay que lograr en cada prueba para la sala de la amistad, y para su trofeo. */
export const EVENT_GOALS: readonly number[] = [3000, 35, 40, 80, 40, 350, 0x3000, 70, 30, 3];
export const EVENT_TROPHIES: readonly number[] = [2400, 50, 60, 130, 70, 500, 0x4000, 100, 55, 9];
/** Los puntos de una copa que dan el trofeo de plata y el de oro. */
const COURSE_TROPHIES = [420, 450] as const;
/** Cuántas especies con las cinco medallas hacen falta para cada trofeo. */
const MEDALIST_TROPHIES = [1, 2, 5, 10, 25, 50, 75, 100, 150, 200] as const;

/** Las cuentas de toda la vida. */
export type AthleticStat =
  | AthleticCounter | 'joined' | 'won' | 'last' | 'bonuses' | 'instructions' | 'eventLast' | 'fans';

/** Un resultado que se recuerda, con el equipo que lo hizo. */
export interface AthleticRecord {
  readonly score: number;
  readonly team: readonly string[];
}

/** La mejor copa ganada: sus puntos, los de cada prueba y el equipo. */
export interface CourseRecord {
  readonly points: number;
  readonly rounds: readonly number[];
  readonly team: readonly string[];
}

/** Lo que se guarda de las copas. */
export interface AthleticsState {
  /** Las medallas de cada especie: un bit por copa. */
  readonly medals: Readonly<Record<string, number>>;
  /** Los mejores resultados de cada prueba y los puntos que valió el mejor. */
  readonly records: readonly (readonly AthleticRecord[])[];
  readonly best: readonly number[];
  readonly courses: readonly (CourseRecord | null)[];
  /** Las veces que se ha quedado primero en cada prueba, y las demás cuentas. */
  readonly eventWins: readonly number[];
  readonly stats: Readonly<Partial<Record<AthleticStat, number>>>;
  /** Los puntos de atleta para gastar. */
  readonly points: number;
  /** Lo comprado hoy (por su hueco) y las tarjetas compradas. */
  readonly bought: readonly number[];
  readonly cards: readonly number[];
  /** El último equipo que ganó: sale en estatuas. */
  readonly statues: readonly { readonly species: string; readonly gender: string }[];
}

export const EMPTY_ATHLETICS: AthleticsState = {
  medals: {}, records: Array.from({ length: ATHLETIC_EVENTS }, () => []), best: Array.from({ length: ATHLETIC_EVENTS }, () => 0), courses: Array.from({ length: ATHLETIC_COURSES }, () => null),
  eventWins: Array.from({ length: ATHLETIC_EVENTS }, () => 0), stats: {}, points: 0, bought: [], cards: [], statues: [],
};

/** Un equipo rival: quién lo lleva, su dibujo, lo que dice al presentarse y sus tres especies. */
export interface AthleticRival {
  readonly name: string;
  readonly picture: string;
  readonly line: string;
  readonly team: readonly string[];
}

/** Un artículo que se paga con puntos de atleta. */
export interface AthleticWare {
  readonly item: string;
  readonly price: number;
}

/** Los datos de las copas que trae el juego (`data/athletics.json`). */
export interface AthleticsData {
  readonly tables: AthleticsTables;
  /** Cómo rinde cada especie; con otra forma, la suya. */
  readonly performance: Readonly<Record<string, Performance>>;
  /** Lo que le va a cada naturaleza (`dayStats`). */
  readonly natures: readonly (readonly number[])[];
  /** Los rivales: los de cada copa y los de la Copa Suprema. */
  readonly rivals: { readonly courses: readonly (readonly AthleticRival[])[]; readonly supreme: readonly (readonly AthleticRival[])[] };
  /** Los frutos del zumo y los zumos que venden otros. */
  readonly fruits: readonly JuiceFruit[];
  readonly offers: readonly { readonly seller: string; readonly fans: number; readonly juice: Juice }[];
  /** Las banderas de las salas que se abren. */
  readonly rooms: { readonly trust: string; readonly potential: string; readonly friendship: string };
  /** La música: la de la presentación, la de las pruebas, la de la última y la del final. */
  readonly music: { readonly opening: string; readonly event: string; readonly last: string; readonly closing: string };
  /** Las estatuas de los campeones: la variable con su dibujo y la bandera que las esconde. */
  readonly statues: readonly { readonly look: string; readonly hide: string }[];
  /** Los sonidos de las pruebas, por su nombre en el motor (`AthleticEvent.sounds`). */
  readonly sounds: Readonly<Record<string, string>>;
  /** Lo que se vende cada día de la semana: al principio y con la Pokédex Nacional; y las tarjetas. */
  readonly shop: { readonly days: readonly (readonly AthleticWare[])[]; readonly nationalDays: readonly (readonly AthleticWare[])[]; readonly cards: readonly AthleticWare[] };
}

/** Si un resultado de una prueba es mejor que otro. */
export const beatsScore = (event: number, score: number, than: number): boolean => (event === TIMED_EVENT ? score < than : score > than);
/** Si un resultado llega a lo que se pide en una lista de metas. */
export const reachesGoal = (event: number, score: number | undefined, goals: readonly number[]): boolean =>
  score !== undefined && !beatsScore(event, goals[event] ?? 0, score);

/** El puesto de cada equipo en una prueba, contando desde 0; los empatados comparten el mejor. */
export const eventRanks = (event: number, scores: readonly number[]): number[] => scores.map((own) => scores.filter((other) => beatsScore(event, other, own)).length);

/** Los puntos que da a cada equipo una prueba (PokeathlonEvent_CalcPoints). */
export const eventPoints = (event: number, scores: readonly number[]): number[] => {
  /** Los puntos de un resultado, sin límite. */
  const worth: readonly ((score: number) => number)[] = [
    (frames) => (frames > 0 ? 11500 / (frames / ATHLETIC_FPS) : MOST_POINTS), (n) => n * 3, (n) => n * 3, (n) => n, (n) => 150 - 120 / (1 + 0.08 * n), (n) => n / 3.5, (n) => (n / 1024) * 10, (n) => n * 1.5, (n) => n * 3,
  ];
  if (event !== RANKED_EVENT) return scores.map((score) => Math.min(MOST_POINTS, Math.max(0, Math.floor((worth[event] ?? ((n: number) => n))(score)))));
  // Por puestos: los empatados cobran lo del peor de los suyos.
  const ranks = eventRanks(event, scores);
  return ranks.map((rank, team) => {
    const tied = ranks.filter((other) => other === rank).length - 1;
    return Math.min(MOST_POINTS, (RANK_POINTS[rank + tied] ?? 0) + (scores[team] ?? 0) * GOAL_POINTS);
  });
};

/** Lo que se cuenta de un Pokémon en toda la copa. */
export type AthleticTally = Readonly<Record<AthleticCounter, number>>;
/** Los contadores de dos pruebas, sumados. */
export const addTallies = (a: AthleticTally, b: AthleticTally): AthleticTally => Object.fromEntries(ATHLETIC_COUNTERS.map((name) => [name, a[name] + b[name]])) as Record<AthleticCounter, number>;

/** El premio al esfuerzo: de qué es. */
const EFFORTS = ['jumps', 'tackles', 'failures', 'dashes'] as const;
export type AthleticEffort = (typeof EFFORTS)[number];
/** Lo que valen los premios. */
export const AWARD_POINTS = { noMiss: 10, leader: 20, effort: 10 } as const;

/** Los premios de la ceremonia. Los Pokémon van por `[equipo, puesto]`. */
export interface AthleticAwards {
  /** La prima de cada equipo por ir con Pokémon a los que se les da mal. */
  readonly challenge: readonly number[];
  readonly noMiss: readonly (readonly [number, number])[];
  readonly leaders: readonly (readonly [number, number])[];
  readonly effort: { readonly kind: AthleticEffort | null; readonly most: number; readonly winners: readonly (readonly [number, number])[] };
}

/** Los premios de una copa (PokeathlonCourseCeremony_ChooseAwards). `bases`: las características de siempre de cada Pokémon. */
export const chooseAwards = (tallies: readonly (readonly AthleticTally[])[], bases: readonly (readonly (readonly number[])[])[], random: RandomSource): AthleticAwards => {
  const all = tallies.flatMap((team, t) => team.map((tally, m) => ({ at: [t, m] as const, tally })));
  /** Los que tienen eso. */
  const who = (test: (tally: AthleticTally) => boolean): (readonly [number, number])[] => all.filter(({ tally }) => test(tally)).map(({ at }) => at);
  /** Lo más que tiene uno de una cuenta. */
  const most = (name: AthleticCounter): number => all.reduce((best, { tally }) => Math.max(best, tally[name]), 0);
  // El premio al esfuerzo es de una cuenta al azar; si nadie tiene, de la siguiente.
  const first = random.nextInt(EFFORTS.length);
  const kind = EFFORTS.map((_, i) => EFFORTS[(first + i) % EFFORTS.length] ?? EFFORTS[0]).find((name) => most(name) > 0) ?? null;
  const top = kind ? most(kind) : 0;
  return {
    // Setenta y cinco menos lo que rinden entre los tres: cada característica cuenta uno más que su nivel.
    challenge: bases.map((team) => Math.max(0, Math.min(75, 75 - team.flat().reduce((sum, one) => sum + one + 1, 0)))),
    noMiss: who((tally) => tally.failures === 0 && tally.falls === 0 && tally.selfHits === 0),
    leaders: who((tally) => tally.points === most('points')),
    effort: { kind, most: top, winners: kind ? who((tally) => tally[kind] === top) : [] },
  };
};

/** Los puntos de los premios de un equipo. */
export const awardPoints = (awards: AthleticAwards, team: number): number => {
  /** Los Pokémon del equipo que hay en una lista. */
  const own = (list: readonly (readonly [number, number])[]): number => list.filter(([t]) => t === team).length;
  return (awards.challenge[team] ?? 0) + own(awards.noMiss) * AWARD_POINTS.noMiss + own(awards.leaders) * AWARD_POINTS.leader + own(awards.effort.winners) * AWARD_POINTS.effort;
};

/** El orden final de los equipos, con un sorteo entre los que empatan. `tied`: si hubo que sortear el primer puesto. */
export const finalOrder = (totals: readonly number[], random: RandomSource): { readonly order: readonly number[]; readonly tied: boolean } => {
  const start = random.nextInt(totals.length);
  /** El número de un equipo en el sorteo. */
  const lot = (team: number): number => (team + start) % totals.length;
  const order = totals.map((_, team) => team).sort((a, b) => (totals[b] ?? 0) - (totals[a] ?? 0) || lot(a) - lot(b));
  return { order, tied: totals[order[0] ?? 0] === totals[order[1] ?? 0] };
};

/** Cómo acabó una copa, para apuntarlo. */
export interface CourseOutcome {
  readonly course: number;
  /** El equipo del jugador: cada especie (con su forma) y su género. */
  readonly team: readonly { readonly species: string; readonly gender: string }[];
  /** Los resultados y los puntos de cada equipo en cada prueba: `[prueba][equipo]`. */
  readonly scores: readonly (readonly number[])[];
  readonly points: readonly (readonly number[])[];
  readonly total: number;
  /** El puesto del jugador: 0, campeón. */
  readonly place: number;
  readonly tallies: readonly AthleticTally[];
  /** Los premios que se llevó y los botones que pulsó. */
  readonly bonuses: number;
  readonly instructions: number;
}

/** Una lista con uno de sus elementos cambiado. */
const withAt = <T>(list: readonly T[], at: number, value: T): T[] => list.map((one, i) => (i === at ? value : one));

/** Suma a las cuentas de toda la vida. */
export const addStats = (state: AthleticsState, more: Partial<Record<AthleticStat, number>>): AthleticsState => {
  const stats = { ...state.stats };
  for (const [name, amount] of Object.entries(more) as [AthleticStat, number][]) stats[name] = Math.max(0, Math.min(MOST_COUNT, (stats[name] ?? 0) + amount));
  return { ...state, stats };
};

/** Suma o quita puntos de atleta. */
export const addAthletePoints = (state: AthleticsState, amount: number): AthleticsState => ({ ...state, points: Math.max(0, Math.min(MOST_ATHLETE_POINTS, state.points + amount)) });

/** Lo que queda apuntado tras una copa (PokeathlonCourse_SaveResults). */
export const recordCourse = (state: AthleticsState, outcome: CourseOutcome): AthleticsState => {
  const { course, team, total, place } = outcome;
  const species = team.map((one) => one.species);
  const teams = outcome.scores[0]?.length ?? 0;
  let next = addAthletePoints(state, total);
  if (place === 0) {
    // El campeón se lleva la medalla de la copa, su marca si es la mejor y las estatuas.
    const medals = { ...next.medals };
    for (const one of species) medals[one] = (medals[one] ?? 0) | (1 << course);
    next = { ...next, medals, statues: team };
    const points = Math.min(MOST_COURSE_POINTS, total);
    if (points > (next.courses[course]?.points ?? 0)) next = { ...next, courses: withAt(next.courses, course, { points, rounds: outcome.points.map((round) => round[0] ?? 0), team: species }) };
  }
  let eventLast = 0;
  (COURSE_EVENTS[course] ?? []).forEach((event, round) => {
    const scores = outcome.scores[round] ?? [];
    const score = scores[0] ?? 0;
    const old = next.records[event] ?? [];
    // Los puntos del mejor resultado, y los cinco mejores en orden; empatado, detrás.
    if (!old[0] || beatsScore(event, score, old[0].score)) next = { ...next, best: withAt(next.best, event, outcome.points[round]?.[0] ?? 0) };
    const at = old.findIndex((one) => beatsScore(event, score, one.score));
    const entry = { score, team: species };
    const list = at < 0 ? [...old, entry] : [...old.slice(0, at), entry, ...old.slice(at)];
    next = { ...next, records: withAt(next.records, event, list.slice(0, RECORD_RANKS)) };
    // Primero o último en la prueba.
    const ranks = eventRanks(event, scores);
    if (ranks[0] === 0) next = { ...next, eventWins: withAt(next.eventWins, event, Math.min(MOST_COUNT, (next.eventWins[event] ?? 0) + 1)) };
    else if (ranks[0] === Math.max(...ranks)) eventLast++;
  });
  const sums = Object.fromEntries(ATHLETIC_COUNTERS.map((name) => [name, outcome.tallies.reduce((sum, tally) => sum + tally[name], 0)]));
  return addStats(next, { ...sums, joined: 1, won: place === 0 ? 1 : 0, last: place > 0 && place === teams - 1 ? 1 : 0, eventLast, bonuses: outcome.bonuses, instructions: outcome.instructions });
};

/** Las salas que se abren: la confianza, con las cinco copas ganadas; el potencial, con las cinco medallas en una especie; la amistad, con lo que se pide en las diez pruebas. */
export const openRooms = (state: AthleticsState): { readonly trust: boolean; readonly potential: boolean; readonly friendship: boolean } => ({
  trust: state.courses.every((one) => one !== null),
  potential: medalists(state).length > 0,
  friendship: state.records.every((list, event) => reachesGoal(event, list[0]?.score, EVENT_GOALS)),
});

/** Las especies con las cinco medallas. */
export const medalists = (state: AthleticsState): string[] => Object.entries(state.medals).filter(([, bits]) => bits === (1 << ATHLETIC_COURSES) - 1).map(([species]) => species);

/** El trofeo de una copa por sus puntos: 0, ninguno; 1, el de plata; 2, el de oro. */
export const courseTrophy = (points: number): number => COURSE_TROPHIES.filter((least) => points >= least).length;
/** Los trofeos por las especies que tienen las cinco medallas. */
export const medalistTrophies = (state: AthleticsState): number => MEDALIST_TROPHIES.filter((least) => medalists(state).length >= least).length;
/** Los trofeos por las pruebas que pasan de la meta alta. */
export const eventTrophies = (state: AthleticsState): number => state.records.filter((list, event) => reachesGoal(event, list[0]?.score, EVENT_TROPHIES)).length;

/** Tres rivales distintos de una copa. */
export const pickRivals = (list: readonly AthleticRival[], random: RandomSource): AthleticRival[] => {
  const left = [...list];
  return Array.from({ length: Math.min(3, left.length) }, () => left.splice(random.nextInt(left.length), 1)[0]).flatMap((one) => one ?? []);
};

/** Lo que pesa cada cuenta al elegir de qué se habla al presentar el equipo del jugador, en el orden de las frases; las tres vacías son de jugar con otros. */
const CHEERS: readonly (readonly [name: AthleticStat | 'eventWins' | null, weight: number])[] = [
  ['joined', 8], ['won', 6], ['last', 3], ['eventWins', 15], ['eventLast', 6], ['bonuses', 18], ['instructions', 3000], ['failures', 240], ['jumps', 360], ['points', 960], ['tackles', 480], ['falls', 12], ['dashes', 900], ['switches', 36],
  [null, 6], [null, 3], [null, 3], ...Array.from({ length: ATHLETIC_EVENTS }, () => ['eventWins', 2] as const), ['selfHits', 9], ['fans', 120],
];
/** Donde empiezan, entre ellas, las de cada prueba. */
const FIRST_EVENT_CHEER = 17;
/** Desde qué peso se dice la frase más animada, y las siguientes. */
const CHEER_LEVELS = [11, 6, 3, 0] as const;

/** Las veces que se ha quedado primero en alguna prueba. */
export const totalEventWins = (state: AthleticsState): number => state.eventWins.reduce((sum, one) => sum + one, 0);

/** La frase con la que se presenta el equipo del jugador: su número y lo que cuenta (PokeathlonCourseCeremony_ChooseOwnIntro). */
export const chooseCheer = (state: AthleticsState, random: RandomSource): { readonly line: number; readonly value: number } => {
  const values = CHEERS.map(([name], i) => (i >= FIRST_EVENT_CHEER && i < FIRST_EVENT_CHEER + ATHLETIC_EVENTS ? state.eventWins[i - FIRST_EVENT_CHEER] ?? 0 : name === 'eventWins' ? totalEventWins(state) : name ? state.stats[name] ?? 0 : 0));
  // Cada cuenta pesa según lo grande que sea, con algo de azar.
  const weights = CHEERS.map(([, weight], i) => random.nextInt(3) + Math.floor((values[i] ?? 0) / weight));
  const top = Math.max(...weights);
  const best = weights.flatMap((weight, i) => (weight === top ? [i] : []));
  const chosen = best[random.nextInt(best.length)] ?? 0;
  const level = 3 - CHEER_LEVELS.findIndex((least) => top >= least);
  return { line: chosen * 4 + level, value: values[chosen] ?? 0 };
};
