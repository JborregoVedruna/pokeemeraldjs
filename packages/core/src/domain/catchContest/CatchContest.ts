import { PlayerState, type PlayerStateData } from '../player/PlayerState';
import { MAX_PARTY_SIZE, type PokemonData } from '../pokemon/PokemonInstance';
import type { RandomSource } from '../services/RandomSource';
import * as Storage from '../storage/PokemonStorage';

/** Uno de los que salen en el concurso. */
export interface ContestWild {
  readonly species: string;
  readonly min: number;
  readonly max: number;
  /** Sale si el azar (de 0 a 99) es igual o mayor; se miran por orden. */
  readonly from: number;
  /** Los puntos que da solo por ser de esa especie. */
  readonly score: number;
}

/** Lo que puede traer un rival: la especie y sus puntos, con `spread` arriba o abajo. */
export interface ContestCatch {
  readonly species: string;
  readonly score: number;
  readonly spread: number;
  /** Solo ese día de la semana (0, domingo). */
  readonly day?: number;
  /** Solo con la Pokédex Nacional. */
  readonly national?: true;
}

/** Un concurso de capturas: con un solo Pokémon y unas pocas bolas, gana quien trae el mejor antes de que se acabe el tiempo. */
export interface CatchContestConfig {
  /** La bandera de que se está jugando (la ponen los guiones). */
  readonly flag: string;
  readonly nationalFlag?: string;
  readonly ball: string;
  readonly balls: number;
  readonly minutes: number;
  /** Los que salen: el primer grupo es el de siempre y los demás, con la Pokédex Nacional, los de un día. */
  readonly wilds: readonly { readonly day?: number; readonly mons: readonly ContestWild[] }[];
  /** Todos los que pueden presentarse, y cuántos lo hacen cada vez. */
  readonly rivals: readonly (readonly ContestCatch[])[];
  readonly entrants: number;
  /** Los premios: uno al azar para el primero (sin la Pokédex Nacional, el que va delante), y los demás puestos por orden (el último, para el resto). */
  readonly prizes: { readonly first: readonly string[]; readonly others: readonly string[] };
  /** Donde se dicen los resultados, y los guiones de cuando se acaba el tiempo o las bolas y de retirarse. */
  readonly judging: { readonly map: string; readonly x: number; readonly y: number };
  readonly scripts: { readonly timeUp: string; readonly ballsUp: string; readonly retire: string };
}

/** Un puesto de la clasificación: el rival (`null`, el jugador), lo que trae y sus puntos. */
export interface CatchEntry {
  readonly rival: number | null;
  readonly species: string | null;
  readonly score: number;
}

/** El concurso en marcha. */
export interface CatchContestState {
  /** Cuándo empezó, en milisegundos. */
  readonly startedAt: number;
  readonly balls: number;
  /** El grupo de `wilds` que sale. */
  readonly wilds: number;
  /** El equipo entero, tal y como se entregó, y el sitio en él del que compite. */
  readonly party: readonly PokemonData[];
  readonly lead: number;
  readonly rivals: readonly CatchEntry[];
  /** El que se ha quedado el jugador. */
  readonly mon: PokemonData | null;
  /** La clasificación, cuando ya se ha juzgado. */
  readonly ranking?: readonly CatchEntry[];
}

/** El sitio en el equipo del primero que puede luchar (0 si no hay ninguno). */
export const firstAble = (party: readonly PokemonData[]): number => Math.max(0, party.findIndex((m) => !m.isEgg && m.currentHp > 0));

/** BugContest_New: se guarda el equipo, menos el primero que puede luchar, y se eligen los rivales, con lo que van a traer. */
export const startCatchContest = (player: PlayerState, config: CatchContestConfig, day: number, now: number, random: RandomSource): PlayerState => {
  const national = !config.nationalFlag || player.hasFlag(config.nationalFlag);
  const { party } = player.data;
  const lead = firstAble(party);
  // Con la Pokédex Nacional, cada día salen otros.
  const today = national ? config.wilds.findIndex((g) => g.day === day) : 0;
  // BugContest_InitOpponents: cada rival se elige al azar entre los que quedan.
  const left = config.rivals.map((_, i) => i);
  const rivals = Array.from({ length: Math.min(config.entrants, left.length) }, (): CatchEntry => {
    const rival = left.splice(random.nextInt(left.length), 1)[0]!;
    // De lo que puede traer, lo que toca hoy.
    const catches = config.rivals[rival]!.filter((c) => (!c.national || national) && (c.day === undefined || c.day === day));
    const pick = catches[random.nextInt(catches.length)]!;
    return { rival, species: pick.species, score: pick.score + random.nextInt(2 * pick.spread) - pick.spread };
  });
  const contest: CatchContestState = { startedAt: now, balls: config.balls, wilds: Math.max(0, today), party, lead, rivals, mon: null };
  return player.with({ catchContest: contest, party: party.slice(lead, lead + 1) });
};

/** El concurso que está jugando, si es que juega alguno. */
export const activeContest = (player: Pick<PlayerStateData, 'flags' | 'catchContest'>, config: CatchContestConfig | undefined): CatchContestState | null =>
  config && player.flags.includes(config.flag) ? player.catchContest ?? null : null;

/** Los minutos que quedan; 0 si se ha acabado el tiempo. */
export const contestMinutesLeft = (contest: CatchContestState, config: CatchContestConfig, now: number): number =>
  Math.max(0, config.minutes - Math.floor((now - contest.startedAt) / 60_000));

/** BugContest_GetEncounterSlot: el que sale. */
export const contestWild = (contest: CatchContestState, config: CatchContestConfig, random: RandomSource): { readonly species: string; readonly level: number } => {
  const mons = config.wilds[contest.wilds]!.mons;
  const roll = random.nextInt(100);
  const found = mons.find((m) => roll >= m.from) ?? mons[mons.length - 1]!;
  return { species: found.species, level: found.min + random.nextInt(found.max - found.min + 1) };
};

/** BugContest_JudgePlayerMon: los puntos de la especie, más hasta 100 por el nivel, otros 100 por sus características y otros 100 por los PS que le quedan. */
export const scoreContestMon = (mon: PokemonData, wilds: readonly ContestWild[]): number => {
  const kind = wilds.find((w) => w.species === String(mon.speciesId));
  if (!kind) return 0;
  const ivs = Object.values(mon.ivs).reduce((n, iv) => n + iv, 0);
  return kind.score + Math.floor((mon.level * 100) / kind.max) + Math.floor((ivs * 100) / (31 * 6)) + Math.floor((mon.currentHp * 100) / mon.stats.hp);
};

/** BugContest_Judge: ordena a todos y da el puesto del jugador (0, el primero; 3, sin premio de los buenos) y lo que se lleva. */
export const judgeContest = (player: PlayerState, contest: CatchContestState, config: CatchContestConfig, random: RandomSource): { readonly contest: CatchContestState; readonly place: number; readonly prize: string } => {
  const { mon } = contest;
  const own: CatchEntry = { rival: null, species: mon ? String(mon.speciesId) : null, score: mon ? scoreContestMon(mon, config.wilds[contest.wilds]!.mons) : 0 };
  // Con los mismos puntos va delante el jugador.
  const ranking = [own, ...contest.rivals].sort((a, b) => b.score - a.score);
  const place = Math.min(3, ranking.indexOf(own));
  const national = !config.nationalFlag || player.hasFlag(config.nationalFlag);
  const { first, others } = config.prizes;
  const prize = place === 0 ? first[national ? random.nextInt(first.length) : 0]! : others[Math.min(place, others.length) - 1]!;
  return { contest: { ...contest, ranking }, place, prize };
};

/** ¿Irá al PC el que se ha quedado? Es que el equipo entregado estaba lleno. */
export const contestMonToBox = (contest: CatchContestState): boolean => contest.mon !== null && contest.party.length >= MAX_PARTY_SIZE;

/** BugContest_Delete: vuelve el equipo, con el que ha competido como ha quedado, y el capturado entra en él o va al PC. */
export const endCatchContest = (player: PlayerState): PlayerState => {
  const { catchContest: contest, ...rest } = player.data;
  if (!contest) return player;
  const [fighter] = rest.party;
  const party = contest.party.map((m, i) => (i === contest.lead && fighter ? fighter : m));
  const fits = party.length < MAX_PARTY_SIZE;
  const back = PlayerState.fromJSON({ ...rest, party: contest.mon && fits ? [...party, contest.mon] : party });
  if (!contest.mon || fits) return back;
  const stored = Storage.storeMon(back, contest.mon);
  return stored.ok ? stored.value.player : back;
};
