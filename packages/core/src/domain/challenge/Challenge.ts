import type { PokemonData } from '../pokemon/PokemonInstance';

/** De un número a otro, los dos incluidos o no según la tabla. */
export type ChallengeRange = readonly [from: number, to: number];

/** Las instalaciones de los retos de combates seguidos. */
export const CHALLENGES = ['tower', 'factory', 'hall', 'castle', 'arcade'] as const;
export type ChallengeFacility = (typeof CHALLENGES)[number];

/** Con qué reglas se juega: de uno en uno, por parejas, o con un aliado del juego. */
export const CHALLENGE_MODE = { single: 0, double: 1, multi: 2 } as const;

/** Un Pokémon ya preparado que puede llevar un rival. */
export interface ChallengeSet {
  readonly species: string;
  readonly moves: readonly string[];
  readonly evs: Readonly<Record<string, number>>;
  readonly nature: string;
  readonly item?: string;
}

/** Un rival de los retos. */
export interface ChallengeTrainer {
  readonly trainerClass: string;
  readonly classNumber: number;
  readonly name: string;
  readonly gender: 'male' | 'female';
  /** Su dibujo en combate, y el número del que lleva por el mapa. */
  readonly sprite: string;
  readonly object: number;
  /** Lo que dice al llegar, al ganarle al jugador y al perder. */
  readonly lines: readonly string[];
  /** Los equipos entre los que elige, por su número. */
  readonly sets: readonly number[];
}

/** Una fila de la Fábrica: hasta qué rival vale, de qué equipo a cuál, sus genes y si puede traer alguno de la siguiente. */
export interface RentalTier {
  readonly trainers: number;
  readonly sets: ChallengeRange;
  readonly iv: number;
  readonly better: boolean;
}

/** Lo que trae el juego para sus retos (`data/challenges.json`). */
export interface ChallengeData {
  readonly trainers: readonly ChallengeTrainer[];
  readonly sets: readonly (ChallengeSet | null)[];
  readonly hallSets: readonly (ChallengeSet | null)[];
  /** Cuántos rivales son corrientes: detrás van los aliados y los jefes. */
  readonly regular: number;
  /** De qué rival a cuál salen en cada ronda, y en su último combate. */
  readonly rounds: readonly { readonly trainers: ChallengeRange; readonly last: ChallengeRange }[];
  /** Los objetos que se ponen cuando no hay manera de no repetirlos. */
  readonly spareItems: readonly string[];
  /** La música de los combates, y la de los jefes. */
  readonly music: string;
  readonly brainMusic: string;
  /** Los dibujos con los que se presenta el jefe de cada instalación (`Trainer.showcase`). */
  readonly brainShowcases?: Readonly<Partial<Record<ChallengeFacility, string>>>;
  /** El dibujo de espaldas de cada aliado. */
  readonly allyBack: readonly string[];
  /** Los tipos y cómo se llaman, por su número en los guiones. */
  readonly typeNames: readonly (readonly [id: string, name: string])[];
  /** Lo que alquila el Castillo. */
  readonly castleItems: readonly import('./Castle').CastleItem[];
  readonly castleBerries: readonly import('./Castle').CastleItem[];
  readonly factory: { readonly swaps: readonly number[]; readonly rentals50: readonly RentalTier[]; readonly rentals100: readonly RentalTier[]; readonly rivals100: readonly RentalTier[] };
  readonly hall: {
    /** El tipo de cada casilla (la última, sin tipo, no va). */
    readonly cells: readonly string[];
    readonly ivs: readonly number[];
    readonly ranks: readonly ChallengeRange[];
    readonly matron: readonly ChallengeRange[];
    readonly cellClasses: readonly (readonly number[])[];
    readonly rankClasses: readonly (readonly number[])[];
    readonly classes: readonly number[];
    readonly types: readonly (readonly string[])[];
    /** Los Puntos de Batalla que se dan al llegar a cada suma de récords. */
    readonly prizes: readonly ChallengeRange[];
  };
  readonly arcade: {
    readonly thresholds: readonly number[];
    readonly odds: readonly (readonly number[])[];
    readonly streaks: readonly number[];
    readonly rounds: readonly number[];
    readonly delays: readonly number[];
    readonly berries: readonly (readonly string[])[];
    readonly items: readonly (readonly string[])[];
  };
}

/** Un Pokémon del rival de ahora: qué equipo es y lo que se le ha hecho antes de luchar. */
export interface ChallengeRival {
  /** De qué lista sale (la Mansión tiene la suya) y su número en ella. */
  readonly hall?: boolean;
  readonly set: number;
  readonly iv: number;
  readonly level: number;
  readonly item: string | null;
  readonly status?: string;
  /** Los PS con los que sale, en tanto por ciento. */
  readonly hp?: number;
  /** Lo que se ha pagado por saber de él (1 quién es, 2 sus datos, 4 sus movimientos). */
  readonly known?: number;
}

/** El reto que se está jugando. Todo son datos sueltos: se guarda tal cual en la partida. */
export interface ChallengeRun {
  readonly facility: ChallengeFacility;
  readonly mode: number;
  /** Fábrica: nivel 50 (0) o 100 (1). */
  readonly level: number;
  /** Combates ganados en esta ronda, y seguidos en total. */
  readonly battle: number;
  readonly streak: number;
  /** La ronda en la que se empezó. */
  readonly round: number;
  /** Los puestos del equipo con los que se juega. */
  readonly slots: readonly number[];
  /** Los rivales de la ronda, por su número. */
  readonly trainers: readonly number[];
  readonly rivals: readonly ChallengeRival[];
  /** El equipo con el que se lucha, mientras se descansa. */
  readonly party?: readonly PokemonData[];
  /** Descansando: se puede seguir. */
  readonly saved?: boolean;
  /** Ya se avisó de que viene el jefe. */
  readonly warned?: boolean;
  /** Si se le ha ganado al jefe en esta ronda. */
  readonly beaten?: boolean;
  /** Torre: el aliado y su equipo. */
  readonly ally?: number;
  readonly allies?: readonly (readonly ChallengeRival[])[];
  /** Fábrica: los de alquiler (los tres primeros, los elegidos). */
  readonly rentals?: readonly ChallengeRival[];
  /** Y los que llevaba el último rival vencido, para cambiar. */
  readonly beatenRivals?: readonly ChallengeRival[];
  /** Mansión: la casilla elegida y los equipos que ya han salido. */
  readonly cell?: number;
  readonly used?: readonly number[];
  /** Castillo: los PP con los que se empezó el combate, y si se cayó alguno. */
  readonly startPp?: number;
  readonly fainted?: boolean;
  /** Salón de juegos: lo que ha tocado, la velocidad del cursor y si va por libre. */
  readonly event?: number;
  /** Cómo quedó el equipo en el combate anterior: de ahí sale lo bueno que es el tablero. */
  readonly condition?: number;
  readonly missed?: boolean;
  readonly gift?: string;
  readonly speed?: number;
  readonly random?: boolean;
  readonly weather?: string;
}

/** Lo que queda guardado de cada modalidad. */
export interface ChallengeKept {
  /** Si la racha sigue viva. */
  readonly alive: boolean;
  readonly streak: number;
  readonly record: number;
  /** Fábrica: cuántos cambios se han hecho. */
  readonly swaps?: number;
  /** Castillo: los puntos, y el rango de sus tres mostradores. */
  readonly points?: number;
  readonly ranks?: readonly number[];
  /** Los cambios o los puntos que se llevaban al hacer el récord. */
  readonly atRecord?: number;
  /** Mansión: el rango de cada tipo, con quién se jugaba y el récord de cada Pokémon. */
  readonly cells?: readonly number[];
  readonly species?: string;
  readonly best?: Readonly<Record<string, number>>;
}

/** Todo lo que guardan los retos. */
export interface ChallengeState {
  readonly run: ChallengeRun | null;
  readonly kept: Readonly<Record<string, ChallengeKept>>;
}

export const EMPTY_CHALLENGES: ChallengeState = { run: null, kept: {} };
export const EMPTY_KEPT: ChallengeKept = { alive: false, streak: 0, record: 0 };

/** Lo más que cuenta una racha. */
export const MAX_STREAK = 9999;
/** Cuántos combates tiene una ronda. */
export const roundLength = (facility: ChallengeFacility): number => (facility === 'hall' ? 10 : 7);
/** Dónde se guarda lo de una modalidad: la Fábrica lleva aparte sus dos niveles. */
export const keptKey = (run: Pick<ChallengeRun, 'facility' | 'mode' | 'level'>): string => `${run.facility}:${run.mode}${run.facility === 'factory' ? `:${run.level}` : ''}`;

/** Los números de los jefes, por instalación: el de plata y el de oro. */
const BRAINS: Readonly<Record<ChallengeFacility, readonly [number, number]>> = { tower: [305, 306], hall: [307, 308], factory: [309, 310], arcade: [311, 312], castle: [313, 314] };
/** En qué combate de la racha sale el jefe. */
const BRAIN_BATTLES = { hall: [50, 170], other: [21, 49] } as const;

/** Contra qué jefe toca ese combate de la racha (contado desde 1): 0 ninguno, 1 el de plata y 2 el de oro. Solo de uno en uno. */
export const brainAt = (facility: ChallengeFacility, mode: number, battle: number): 0 | 1 | 2 => {
  if (mode !== CHALLENGE_MODE.single) return 0;
  const [silver, gold] = facility === 'hall' ? BRAIN_BATTLES.hall : BRAIN_BATTLES.other;
  return battle === silver ? 1 : battle === gold ? 2 : 0;
};
/** Su número entre los rivales. */
export const brainTrainer = (facility: ChallengeFacility, print: 1 | 2): number => BRAINS[facility][print - 1] as number;

/** Los genes de un rival, por su número (GetFrontierTrainerIVs): cuanto más tarde sale, mejores. */
export const rivalGenes = (trainer: number): number => {
  const step = [100, 120, 140, 160, 180, 200, 220].findIndex((top) => trainer < top);
  return step < 0 ? 31 : 3 + step * 3;
};

/** Los Puntos de Batalla de una ronda ganada, por instalación; más allá de la tabla, el último. */
const POINTS: Readonly<Record<ChallengeFacility, readonly number[]>> = {
  tower: [0, 3, 3, 4, 4, 5, 5, 7], factory: [0, 3, 3, 4, 4, 5, 5, 7], castle: [0, 3, 3, 4, 4, 5, 5, 7], arcade: [0, 2, 2, 2, 2, 4, 4, 5, 6],
  hall: [0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 6, 6, 8, 8, 10, 10, 12],
};
/** Lo que da ganarle a un jefe. */
const BRAIN_POINTS = 20;
/** Los puntos de la ronda recién ganada (contada desde 1). */
export const roundPoints = (facility: ChallengeFacility, round: number, brain: boolean): number =>
  brain ? BRAIN_POINTS : POINTS[facility][Math.min(round, POINTS[facility].length - 1)] ?? 0;

/** Cómo piensa el rival (sus rutinas): los jefes y los de la Torre, siempre con todo; en lo demás va subiendo. */
export const rivalMind = (run: Pick<ChallengeRun, 'facility' | 'round'>, brain: boolean, rank = 0): 0 | 1 | 2 => {
  if (brain || run.facility === 'tower') return 2;
  // En la Mansión depende del rango de la casilla (de 1 a 10) y no de la ronda.
  const step = run.facility === 'hall' ? (rank + 1 >= 8 ? 4 : rank + 1 >= 4 ? 2 : 0) : run.round;
  return step >= 4 ? 2 : step >= 2 ? 1 : 0;
};

/** Un número al azar menor que ese. */
export type Dice = (max: number) => number;

/** Los rivales de una ronda, sin repetirse: `count` por combate. El jefe ocupa el suyo. */
export const roundTrainers = (data: Pick<ChallengeData, 'rounds'>, run: Pick<ChallengeRun, 'facility' | 'mode' | 'streak' | 'round'>, count: number, dice: Dice): number[] => {
  const length = roundLength(run.facility);
  const row = data.rounds[Math.min(run.round, data.rounds.length - 1)];
  const out: number[] = [];
  while (row && out.length < length * count) {
    const battle = Math.floor(out.length / count);
    const print = brainAt(run.facility, run.mode, run.streak + battle + 1);
    const [from, to] = battle === length - 1 ? row.last : row.trainers;
    // El último de la tabla no sale: se resta antes de tirar, como en el original.
    const trainer = print ? brainTrainer(run.facility, print) : from + dice(to - from);
    if (!out.includes(trainer)) out.push(trainer);
  }
  return out;
};

/** Las veces que se intenta no repetir objeto antes de poner uno de repuesto. */
const TRIES = 50;

/** Elige equipos de una lista sin repetir ni especie ni objeto, tampoco con los de `taken`. */
export const pickSets = (
  list: readonly number[], sets: readonly (ChallengeSet | null)[], count: number, iv: number, level: number, dice: Dice,
  taken: readonly { readonly species: string; readonly item: string | null }[] = [], spare: readonly string[] = [],
): ChallengeRival[] => {
  const out: ChallengeRival[] = [];
  const used = [...taken];
  for (let tries = 0; out.length < count && tries < TRIES * 8; tries++) {
    const number = list[dice(list.length)] ?? 0;
    const set = sets[number];
    if (!set || used.some((u) => u.species === set.species)) continue;
    const repeated = set.item !== undefined && used.some((u) => u.item === set.item);
    if (repeated && tries < TRIES) continue;
    // Ya se ha intentado bastante: se queda con uno de los de repuesto.
    const item = repeated ? spare[out.length % Math.max(1, spare.length)] ?? null : set.item ?? null;
    used.push({ species: set.species, item });
    out.push({ set: number, iv, level, item });
  }
  return out;
};
