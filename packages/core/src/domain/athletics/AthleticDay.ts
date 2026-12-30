import { NATURES, type Nature } from '../pokemon/Nature';
import type { PokemonData } from '../pokemon/PokemonInstance';
import { JUICE_STATS } from './Juice';
import { ATHLETIC_STAT } from './AthleticEvent';

/** Cómo rinde una especie en las pruebas (`files/poketool/personal/performance.narc`). Las características van en el orden de `ATHLETIC_STAT`. */
export interface Performance {
  /** Lo que tiene de cada una un día normal, y entre qué límites se mueve. */
  readonly base: readonly number[];
  readonly least: readonly number[];
  readonly most: readonly number[];
  /** Lo grande que es para chocar (0 a 2) y si su dibujo es de los grandes. */
  readonly size: number;
  readonly large: boolean;
}

/** Lo que hace falta saber de un Pokémon para el rendimiento del día. */
export interface DayAthlete {
  readonly personality: number;
  readonly nature: Nature;
  /** Lo que le cambia el último zumo que bebió (`JUICE_STATS`). */
  readonly drink?: readonly number[];
}

/** Hasta qué puntos del día se baja cada escalón, y a partir de ahí cuánto se sube (PokeathlonStatScoreToStars). */
const STEPS: readonly (readonly [number, number])[] = [[-120, -4], [-80, -3], [-40, -2], [-15, -1], [14, 0], [39, 1], [79, 2], [119, 3]];

/** Lo que cambia una característica con esos puntos. */
export const dayStep = (points: number): number => STEPS.find(([most]) => points <= most)?.[1] ?? 4;

/** Una cifra de un número: la 0 es la de las unidades. */
const digit = (value: number, place: number): number => Math.floor(value / 10 ** place) % 10;

/**
 * Las características de un Pokémon ese día (CalcBoxmonPokeathlonStars): lo de su especie, más lo que diga su naturaleza, el día del mes, su
 * personalidad y el zumo. `natures`: lo que le va a cada naturaleza, en el orden de `NATURES` y de `JUICE_STATS`.
 */
export const dayStats = (species: Performance, mon: DayAthlete, day: number, natures: readonly (readonly number[])[]): number[] => {
  const mood = natures[NATURES.indexOf(mon.nature)] ?? [];
  const out = [...species.base];
  JUICE_STATS.forEach((name, i) => {
    const at = ATHLETIC_STAT[name];
    // El azar del día sale siempre igual para el mismo Pokémon.
    const luck = 2 * digit(digit(mon.personality >>> 0, i) + (day + 7 - i) * (day + i + 3), 0) - 9;
    const level = (species.base[at] ?? 0) + dayStep((mood[i] ?? 0) + luck + (mon.drink?.[i] ?? 0));
    out[at] = Math.max(species.least[at] ?? 0, Math.min(species.most[at] ?? 4, level));
  });
  return out;
};

/** Quita a un Pokémon lo que le hacía el zumo. */
export const withoutDrink = (mon: PokemonData): PokemonData => {
  if (!mon.drink) return mon;
  const { drink: _drink, ...rest } = mon;
  return rest;
};

/** Cómo rinde quien no está en la tabla (las especies que el juego no trae): lo justo en todo. */
const PLAIN: Performance = { base: [2, 2, 2, 2, 2], least: [1, 1, 1, 1, 1], most: [3, 3, 3, 3, 3], size: 1, large: false };

/** El rendimiento de una especie; una forma sin el suyo tiene el de la especie. */
export const performanceOf = (table: Readonly<Record<string, Performance>>, species: string): Performance => {
  const found = table[species];
  if (found) return found;
  // Sin la última palabra del nombre: de una forma, a su especie.
  const cut = species.lastIndexOf('_');
  return cut > 0 ? performanceOf(table, species.slice(0, cut)) : PLAIN;
};
