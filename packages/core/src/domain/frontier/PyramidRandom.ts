import type { Species } from '../pokemon/Species';
import type { RandomSource } from '../services/RandomSource';

/** El tema de una ronda (struct BattlePyramidRequirement): lo que no está no se mira. */
export interface PyramidRequirement {
  readonly type?: string;
  /** Movimientos: tiene que poder aprender alguno, y sale con uno. */
  readonly moves?: readonly string[];
  readonly abilities?: readonly string[];
  /** Tiene que venir de una evolución con uno de estos objetos. */
  readonly evolutionItems?: readonly string[];
}

export interface PyramidRandomMon {
  readonly species: Species;
  /** El movimiento del tema, que ocupa el sitio de uno de los suyos. */
  readonly move?: string;
  readonly ability?: string;
}

/** La suma de las características base de una especie. */
const total = ({ baseStats: s }: Species): number => s.hp + s.attack + s.defense + s.speed + s.spAttack + s.spDefense;

/**
 * GenerateBattlePyramidWildMon con BATTLE_PYRAMID_RANDOM_ENCOUNTERS: una especie al azar que cumpla el tema. Cuanto más raro
 * el hueco (`slot`, de 0 a 11) y más alta la ronda, más fuerte puede ser. Null si ninguna lo cumple.
 */
export const pickPyramidMon = (all: Iterable<Species>, requirement: PyramidRequirement, round: number, slot: number, random: RandomSource): PyramidRandomMon | null => {
  const species = [...all];
  const limit = 450 + 25 * round + 5 * slot;
  const { type, moves, abilities, evolutionItems } = requirement;
  const evolved = evolutionItems && new Set(species.flatMap((s) => s.evolutions.flatMap((e) => (e.method.kind === 'item' && evolutionItems.includes(e.method.itemId) ? [String(e.into)] : []))));
  const abilitiesOf = (s: Species): string[] => [...s.abilities, ...(s.hiddenAbility ? [s.hiddenAbility] : [])].map(String);
  const learns = (s: Species): string[] => (moves ?? []).filter((m) => s.teachableMoves?.includes(m as never));
  const able = species.filter((s) => !s.baseSpecies && total(s) <= limit && (!type || (s.types as readonly string[]).includes(type)) && (!evolved || evolved.has(String(s.id))));
  const learner = (s: Species): boolean => !moves || learns(s).length > 0;
  const gifted = (s: Species): boolean => !abilities || abilitiesOf(s).some((a) => abilities.includes(a));
  // Si con los movimientos que se enseñan en el juego nadie cumple las dos cosas (el original no saldría del bucle), una.
  const both = able.filter((s) => learner(s) && gifted(s));
  const fits = both.length > 0 || !moves || !abilities ? both : able.filter((s) => learner(s) || gifted(s));
  const found = fits[fits.length > 0 ? random.nextInt(fits.length) : 0];
  if (!found) return null;
  const pick = (list: readonly string[]): string | undefined => (list.length > 0 ? list[random.nextInt(list.length)] : undefined);
  const move = pick(learns(found));
  const ability = pick(abilitiesOf(found).filter((a) => abilities?.includes(a)));
  return { species: found, ...(move ? { move } : {}), ...(ability ? { ability } : {}) };
};

/** El nivel: por debajo de 50 (o del del equipo, en nivel libre), y más cerca cuanto más alta la ronda. */
export const pyramidRandomLevel = (base: number, open: boolean, round: number, rounds: number, random: RandomSource): number =>
  Math.max(1, base - 5 - Math.floor(random.nextInt(Math.max(1, rounds - round)) / (open ? 2 : 4)));
