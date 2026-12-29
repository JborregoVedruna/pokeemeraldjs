import { brainAt, brainTrainer, type ChallengeData, type ChallengeRange, type ChallengeRival, type ChallengeRun, type Dice } from './Challenge';

/** Las casillas: una por tipo y la última, sin saber cuál tocará. */
export const HALL_CELLS = 18;
/** Hasta dónde sube una casilla: con diez ya no se puede elegir. */
export const HALL_TOP = 10;
/** El rango con el que cuentan las tablas. */
const clamp = (rank: number): number => Math.min(rank, 9);

/** El nivel del rival (BattleHallData_CalcOpponentLevel): sube con el rango de la casilla y con cuántas se han subido ya, sin pasar del jugador. */
export const hallLevel = (own: number, cells: readonly number[], cell: number): number => {
  const root = Math.sqrt(own);
  const others = cells.filter((rank, i) => i !== cell && rank > 0).length;
  const rank = cells[cell] ?? 0;
  // Por debajo del nivel 25 la casilla cuenta entera.
  const score = own / (5 * root) < 1 ? rank : (rank * own) / (5 * root);
  const level = Math.ceil(own - 3 * root + others / 2 + score);
  return Math.max(1, Math.min(own, level));
};

/** El rango de los números de un equipo entre los que elige el jefe: según lo fuerte que sea el Pokémon del jugador. */
const brainRange = (data: ChallengeData, species: string, print: 1 | 2): ChallengeRange => {
  const { matron } = data.hall;
  if (print === 2) return matron[4] as ChallengeRange;
  const own = Math.max(1, data.hallSets.findIndex((set) => set?.species === species));
  return matron.slice(0, 4).find(([, to]) => own < to) ?? (matron[3] as ChallengeRange);
};

/** Contra quién se lucha: la clase sale del rango o de la casilla, y de ella uno que no haya salido (BattleHall_PickTrainerIds). */
export const hallTrainer = (data: ChallengeData, run: Pick<ChallengeRun, 'mode' | 'streak' | 'trainers'>, cell: number, rank: number, dice: Dice): number => {
  const print = brainAt('hall', run.mode, run.streak + 1);
  if (print) return brainTrainer('hall', print);
  const own = data.hall.rankClasses[clamp(rank)] ?? [];
  const roll = dice(12);
  let wanted = roll < 8 ? own[roll] : data.hall.cellClasses[cell]?.[roll - 8];
  const { classes } = data.hall;
  // Se busca desde uno al azar; si de esa clase ya han salido todos, se prueba con otra.
  for (let tries = 0; tries < 50; tries++) {
    const start = dice(classes.length);
    for (let i = 0; i < classes.length; i++) {
      const trainer = (start + i) % classes.length;
      if (classes[trainer] === wanted && !run.trainers.includes(trainer)) return trainer;
    }
    wanted = own[dice(own.length)];
  }
  return 0;
};

/** El Pokémon del rival: del tipo de la casilla, que no sea la especie del jugador ni haya salido ya (BattleHall_PickSetIds). */
export const hallRival = (data: ChallengeData, run: Pick<ChallengeRun, 'mode' | 'streak' | 'used'>, cell: number, rank: number, species: string, level: number, own: number, dice: Dice): ChallengeRival => {
  const print = brainAt('hall', run.mode, run.streak + 1);
  const [from, to] = print ? brainRange(data, species, print) : data.hall.ranks[clamp(rank)] as ChallengeRange;
  // La última casilla no tiene tipo: puede salir cualquiera.
  const type = data.hall.cells[cell];
  const fits = (n: number): boolean => {
    const set = data.hallSets[n];
    return !!set && set.species !== species && (print !== 0 || type === undefined || (data.hall.types[n - 1] ?? []).includes(type));
  };
  const span = to - from + 1;
  const start = dice(span);
  const order = Array.from({ length: span }, (_, i) => from + ((start + i) % span)).filter(fits);
  // Si ya han salido todos, vuelve a valer cualquiera.
  const number = order.find((n) => !run.used?.includes(n)) ?? order[0] ?? from;
  return { hall: true, set: number, iv: print ? 31 : data.hall.ivs[clamp(rank)] ?? 0, level: print ? own : level, item: data.hallSets[number]?.item ?? null };
};
