import { type ChallengeData, type ChallengeRival, type ChallengeSet, type Dice, type RentalTier } from './Challenge';

/** Los de alquiler que se ofrecen. */
const RENTALS = 6;
/** La primera fila que vale para ese rival. */
const tierIndex = (tiers: readonly RentalTier[], trainer: number): number => {
  const i = tiers.findIndex((t) => trainer < t.trainers);
  return i < 0 ? tiers.length - 1 : i;
};

/** Equipos seguidos de una fila (y, los últimos `better`, de la siguiente), sin repetir especie ni objeto (BattleFactory_PickSetIds). */
const pick = (tiers: readonly RentalTier[], row: number, sets: readonly (ChallengeSet | null)[], count: number, better: number, level: number, dice: Dice, taken: readonly ChallengeRival[]): ChallengeRival[] => {
  const out: ChallengeRival[] = [];
  while (out.length < count) {
    const own = tiers[row] as RentalTier;
    const tier = out.length >= count - better && own.better ? tiers[row + 1] ?? own : own;
    const number = tier.sets[1] - dice(tier.sets[1] - tier.sets[0] + 1);
    const set = sets[number];
    const clash = [...taken, ...out].some((o) => sets[o.set]?.species === set?.species || (set?.item !== undefined && o.item === set.item));
    if (set && !clash) out.push({ set: number, iv: tier.iv, level, item: set.item ?? null });
  }
  return out;
};

/** A qué nivel se lucha: 50 o 100. */
export const rentalLevel = (level: number): number => (level === 0 ? 50 : 100);

/** Los seis que se ofrecen en una ronda: cuantos más cambios se han hecho, más salen de la fila siguiente. */
export const pickRentals = (data: ChallengeData, round: number, level: number, swaps: number, dice: Dice): ChallengeRival[] => {
  const tiers = level === 0 ? data.factory.rentals50 : data.factory.rentals100;
  const step = data.factory.swaps.findIndex((top) => swaps <= top);
  const better = swaps === 0 ? 0 : step < 0 ? data.factory.swaps.length : step;
  const out = pick(tiers, Math.min(round, 7), data.sets, RENTALS, better, rentalLevel(level), dice, []);
  // Los dos últimos, que son los que pueden ser mejores, se mezclan con los demás.
  for (const i of [4, 5]) {
    const other = dice(RENTALS);
    [out[i], out[other]] = [out[other] as ChallengeRival, out[i] as ChallengeRival];
  }
  return out;
};

/** El equipo de un rival de la Fábrica, distinto de lo que se le ha ofrecido al jugador. */
export const pickFactoryRivals = (data: ChallengeData, trainer: number, level: number, taken: readonly ChallengeRival[], dice: Dice): ChallengeRival[] => {
  const tiers = level === 0 ? data.factory.rentals50 : data.factory.rivals100;
  return pick(tiers, tierIndex(tiers, trainer), data.sets, 3, 0, rentalLevel(level), dice, taken);
};

/** El tipo que más se repite en un equipo, o `null` si no hay uno solo (la pista de las rondas altas). */
export const mainType = (types: readonly (readonly string[])[]): string | null => {
  const counts = new Map<string, number>();
  for (const type of types.flatMap((own) => [...new Set(own)])) counts.set(type, (counts.get(type) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  const top = [...counts].filter(([, n]) => n === most);
  return top.length === 1 ? top[0]?.[0] ?? null : null;
};
