/** El Concurso de Captura de Bichos (`src/overlay_bug_contest.c` y `files/data/mushi/`): quién sale, quién se presenta y qué se gana. */
import type { CatchContestConfig, ContestCatch, ContestWild } from '@pokejs/core';
import { itemId, speciesId } from './ids';
import type { HeartGoldSource } from './source';

/** El fichero con sus reglas. */
export const CONTEST_FILE = 'src/overlay_bug_contest.c';
/** El banco de textos del concurso, y en él, el nombre del primer rival. */
export const CONTEST_BANK = '0246';
export const CONTEST_NAMES = 78;
/** El día que no es ninguno: vale siempre. */
const ANY_DAY = 7;
/** Los que salen en cada grupo (`BUGMON_COUNT`), y lo que puede traer cada rival. */
const [WILDS, CATCHES] = [10, 8];

/** Las filas de un fichero `.csv`, sin la de los títulos. */
const rowsOf = (source: HeartGoldSource, file: string): string[][] => source.text(file).trim().split(/\r?\n/).slice(1).map((row) => row.split(','));
/** Reparte una lista en grupos de ese tamaño. */
const groups = <T>(list: readonly T[], size: number): T[][] => Array.from({ length: Math.floor(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** El mapa de los resultados y la casilla en la que se aparece (`BugContest_WarpToJudging`), con las cuentas del original. */
export const JUDGING = { map: 'MAP_NATIONAL_PARK', x: 46, z: 50 } as const;

/** Un rival, para los guiones: el número de su clase y la bandera que lo esconde en el parque, con el número por el que la nombran. */
export interface Contestant {
  readonly trainerClass: number;
  readonly flag: string;
  readonly number: number;
}

/** Los rivales, por su número (`sBugContestOpponentClasses`); ninguno si el decompilado no lo trae. */
export const readContestants = (source: HeartGoldSource): readonly Contestant[] => {
  if (!source.exists(CONTEST_FILE)) return [];
  const classes = source.constants('include/constants/trainer_class.h');
  // Sus banderas van seguidas y en el mismo orden.
  const flags = [...source.constants('include/constants/flags.h')].filter(([name]) => name.startsWith('FLAG_HIDE_BUG_CONTESTANT_'));
  const table = /sBugContestOpponentClasses\[\] = \{([\s\S]*?)\n\};/.exec(source.text(CONTEST_FILE))?.[1] ?? '';
  return [...table.matchAll(/TRAINERCLASS_\w+/g)].map((m, i) => ({ trainerClass: classes.get(m[0]) ?? 0, flag: flags[i]?.[0] ?? '', number: flags[i]?.[1] ?? 0 }));
};

/** El concurso; `null` si el decompilado no lo trae. */
export const readBugContest = (source: HeartGoldSource, nationalFlag: string | undefined, judging: CatchContestConfig['judging'], script: (name: string) => string): CatchContestConfig | null => {
  if (!source.exists(CONTEST_FILE)) return null;
  const wilds = rowsOf(source, 'files/data/mushi/mushi_encount.csv').map(([species = '', min, max, from, score]): ContestWild => ({ species: speciesId(species), min: Number(min), max: Number(max), from: Number(from), score: Number(score) }));
  const catches = rowsOf(source, 'files/data/mushi/mushi_trainer.csv').map(([national, day, species = '', score, spread]): ContestCatch => ({
    species: speciesId(species), score: Number(score), spread: Number(spread), ...(Number(day) < ANY_DAY ? { day: Number(day) } : {}), ...(Number(national) ? { national: true as const } : {}),
  }));
  // Los premios del primero son objetos seguidos: seis desde la Piedra Solar y cuatro desde la Piedra Día.
  const numbers = [...source.constants('include/constants/items.h')].filter(([name]) => name.startsWith('ITEM_'));
  const from = (first: string, count: number): string[] => {
    const start = numbers.find(([name]) => name === first)?.[1] ?? 0;
    return Array.from({ length: count }, (_, i) => numbers.find(([, n]) => n === start + i)?.[0] ?? first).map((name) => itemId(name, new Map()));
  };
  return {
    flag: 'FLAG_BUG_CONTEST_ACTIVE', ...(nationalFlag ? { nationalFlag } : {}), ball: 'sport_ball', balls: 20, minutes: 20, entrants: 5,
    // El grupo es el día partido por dos: el martes, el primero; el jueves, el segundo, y el sábado, el tercero.
    wilds: groups(wilds, WILDS).map((mons, i) => ({ ...(i > 0 ? { day: i * 2 } : {}), mons })),
    rivals: groups(catches, CATCHES),
    prizes: { first: [...from('ITEM_SUN_STONE', 6), ...from('ITEM_SHINY_STONE', 4)], others: ['everstone', 'sitrus_berry', 'shed_shell'] },
    judging,
    scripts: { timeUp: script('std_bug_contest_time_up'), ballsUp: script('std_bug_contest_balls_up'), retire: script('std_bug_contest_retire') },
  };
};
