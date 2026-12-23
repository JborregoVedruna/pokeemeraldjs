import type { GameConfig } from '../config/GameConfig';
import type { FrontierMonData } from './Frontier';

type FactoryConfig = NonNullable<NonNullable<GameConfig['frontier']>['factory']>;

/** Un Pokémon de alquiler (struct RentalMon): su ficha del Frente, su IV y su habilidad. */
export interface RentalMon {
  readonly key: string;
  readonly iv: number;
  readonly abilityId?: string;
}

/** Las fichas de un roster por su índice (gFacilityTrainerMons[monId]). */
export const monsByIndex = (mons: Readonly<Record<string, FrontierMonData>>): (readonly [string, FrontierMonData])[] => {
  const list: (readonly [string, FrontierMonData])[] = [];
  for (const [key, mon] of Object.entries(mons)) list[mon.index] = [key, mon];
  return list;
};

/**
 * GetFactoryMonId: un índice al azar del rango del desafío (los 8 primeros rangos son del nivel 50, los otros del
 * abierto); `better`, del rango del desafío siguiente; desde el desafío 7, siempre el del 7.
 */
export const factoryMonId = (cfg: FactoryConfig, lvl50: boolean, challengeNum: number, better: boolean, roll: (n: number) => number): number => {
  const adder = lvl50 ? 0 : 8;
  const row = challengeNum < 7 ? adder + challengeNum + (better ? 1 : 0) : adder + 7;
  const [first = 0, last = 0] = cfg.rentalRanges[row] ?? [];
  return first + roll(last - first + 1);
};

/** GetFactoryMonFixedIV (con el BUGFIX del índice): [normal, último combate] del desafío. */
export const factoryFixedIv = (cfg: FactoryConfig, challengeNum: number, lastBattle: boolean): number => {
  const row = cfg.fixedIvs[Math.min(challengeNum, cfg.fixedIvs.length - 1)] ?? [0, 0];
  return row[lastBattle ? 1 : 0] ?? 0;
};

/** GetNumPastRentalsRank: cuántos de los seis salen del rango mejor, según los cambios hechos. */
export const pastRentalsRank = (cfg: FactoryConfig, rents: number): number => {
  const i = cfg.pastRentalRanks.findIndex((limit) => rents < limit);
  return i < 0 ? cfg.pastRentalRanks.length : i;
};

/**
 * Los seis de alquiler (GenerateInitialRentalMons de battle_factory.c y de battle_tent.c): sin repetir ficha, como
 * mucho una especie repetida una vez (`currSpecies`) y sin objetos repetidos; se descartan los Unown.
 */
export const generateRentals = (
  pick: (i: number) => number,
  byIndex: readonly (readonly [string, FrontierMonData] | undefined)[],
  count: number,
  skipUnown: boolean,
): number[] => {
  const ids: number[] = [];
  let currSpecies = '';
  for (let guard = 0; ids.length < count && guard < 100000; guard++) {
    const id = pick(ids.length);
    const mon = byIndex[id]?.[1];
    if (!mon || (skipUnown && mon.speciesId === 'unown')) continue;
    let ok = true;
    for (const other of ids) {
      if (other === id) { ok = false; break; }
      if (byIndex[other]?.[1].speciesId === mon.speciesId) {
        if (!currSpecies) currSpecies = mon.speciesId;
        else { ok = false; break; }
      }
    }
    if (!ok) continue;
    if (mon.heldItemId && ids.some((other) => byIndex[other]?.[1].heldItemId === mon.heldItemId)) {
      if (mon.speciesId === currSpecies) currSpecies = '';
      continue;
    }
    ids.push(id);
  }
  return ids;
};

/**
 * GenerateOpponentMons: los tres del rival, sin especies de los alquileres del jugador, sin repetir especie ni objeto
 * (en el nivel 50, nada por encima del tramo alto).
 */
export const generateOpponentMons = (
  pick: () => number,
  byIndex: readonly (readonly [string, FrontierMonData] | undefined)[],
  rentalSpecies: readonly string[],
  maxIndex: number,
  count = 3,
): number[] => {
  const ids: number[] = [];
  for (let guard = 0; ids.length < count && guard < 100000; guard++) {
    const id = pick();
    const mon = byIndex[id]?.[1];
    if (!mon || mon.speciesId === 'unown' || id > maxIndex) continue;
    if (rentalSpecies.includes(mon.speciesId)) continue;
    if (ids.some((o) => byIndex[o]?.[1].speciesId === mon.speciesId)) continue;
    if (mon.heldItemId && ids.some((o) => byIndex[o]?.[1].heldItemId === mon.heldItemId)) continue;
    ids.push(id);
  }
  return ids;
};

/**
 * GetOpponentMostCommonMonType: el tipo más repetido del rival (contando los dos tipos de cada uno); si dos empatan
 * en lo más alto, ninguno (`types.length`). `types` es el orden del enum Type (TYPE_NONE = 0).
 */
export const mostCommonType = (monTypes: readonly (readonly string[])[], types: readonly string[]): number => {
  const counts = new Array<number>(types.length).fill(0);
  for (const t of monTypes) {
    const a = types.indexOf(t[0] ?? '');
    const b = types.indexOf(t[1] ?? t[0] ?? '');
    if (a >= 0) counts[a] = (counts[a] ?? 0) + 1;
    if (b >= 0 && b !== a) counts[b] = (counts[b] ?? 0) + 1;
  }
  let first = 0;
  let second = 0;
  for (let i = 1; i < types.length; i++) {
    if ((counts[first] ?? 0) < (counts[i] ?? 0)) first = i;
    else if ((counts[first] ?? 0) === (counts[i] ?? 0)) second = i;
  }
  if (!(counts[first] ?? 0)) return types.length;
  return (counts[first] ?? 0) > (counts[second] ?? 0) || first === second ? first : types.length;
};

/** Lo de un movimiento que mira GetMoveBattleStyle. */
export interface StyleMove {
  readonly effect: string;
  readonly accuracy: number;
  readonly recoil?: number;
  readonly recharge?: boolean;
  readonly selfStatDrop?: boolean;
  readonly status?: boolean;
  readonly explosion?: boolean;
}

/** GetMoveBattleStyle: el estilo de su efecto o, si no tiene, por su precisión, retroceso, recarga, estado o explosión. */
export const moveBattleStyle = (cfg: FactoryConfig, move: StyleMove): number => {
  const style = cfg.effectStyles[move.effect];
  if (style) return style;
  const high = cfg.styles.indexOf('HIGH_RISK');
  if (move.effect === 'two_turns_attack' && move.accuracy < 100 && move.accuracy !== 0) return high;
  if (move.effect === 'recoil' && (move.recoil ?? 0) >= 33) return high;
  if (move.recharge || move.selfStatDrop) return high;
  if (move.status) return cfg.styles.indexOf('SLOW_STEADY');
  if (move.explosion) return high;
  return 0;
};

/**
 * GetOpponentBattleStyle: los estilos de los doce movimientos del rival; el último que llega a su mínimo
 * (sRequiredMoveCounts) y, si son más de dos, "de todo" (FACTORY_NUM_STYLES).
 */
export const opponentBattleStyle = (cfg: FactoryConfig, styles: readonly number[]): number => {
  const points = new Array<number>(cfg.styles.length).fill(0);
  for (const s of styles) points[s] = (points[s] ?? 0) + 1;
  let result = 0;
  let count = 0;
  for (let i = 1; i < cfg.styles.length; i++) {
    if ((points[i] ?? 0) >= (cfg.requiredMoveCounts[i - 1] ?? 99)) {
      result = i;
      count++;
    }
  }
  return count > 2 ? cfg.styles.length : result;
};
