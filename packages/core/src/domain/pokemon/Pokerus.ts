import type { RandomSource } from '../services/RandomSource';
import type { PokemonData } from './PokemonInstance';

/** Reglas del Pokérus del juego (include/config/pokerus.h). */
export interface PokerusRules {
  readonly enabled: boolean;
  /** Probabilidad de contagio tras un combate y de que se extienda, sobre 65536. */
  readonly infectionOdds: number;
  readonly spreadOdds: number;
  /** Peso de cada una de las 16 cepas. */
  readonly strainWeights: readonly number[];
}

const hadPokerus = (mon: PokemonData): boolean => mon.pokerus !== undefined;
const active = (mon: PokemonData): boolean => (mon.pokerus?.daysLeft ?? 0) > 0;

const weighted = (weights: readonly number[], random: RandomSource): number => {
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = random.nextInt(Math.max(1, total));
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i] ?? 0;
    if (roll < 0) return i;
  }
  return 0;
};

/**
 * Tras cada combate (ReturnFromBattleToOverworld): RandomlyGivePartyPokerus y
 * PartySpreadPokerus. Un Pokémon con la cepa activa la contagia a sus vecinos de equipo.
 */
export const pokerusAfterBattle = (party: readonly PokemonData[], rules: PokerusRules, random: RandomSource): PokemonData[] => {
  if (!rules.enabled) return [...party];
  let out = [...party];
  // Contagio nuevo: solo si nadie lo tiene activo, a uno que no lo haya tenido.
  if (!out.some(active) && random.nextInt(65536) < rules.infectionOdds) {
    const targets = out.map((m, i) => [m, i] as const).filter(([m]) => !hadPokerus(m));
    const pick = targets[random.nextInt(Math.max(1, targets.length))];
    if (pick) {
      const strain = weighted(rules.strainWeights, random);
      out = out.map((m, i) => (i === pick[1] ? { ...m, pokerus: { strain, daysLeft: (strain % 4) + 1 } } : m));
    }
  }
  if (random.nextInt(65536) >= rules.spreadOdds) return out;
  for (let i = 0; i < out.length; i++) {
    const mon = out[i];
    if (!mon?.pokerus || mon.pokerus.daysLeft === 0) continue;
    const infect = (j: number) => {
      const other = out[j];
      if (other && !hadPokerus(other)) out[j] = { ...other, pokerus: { ...mon.pokerus! } };
    };
    if (i > 0) infect(i - 1);
    if (i < out.length - 1) {
      infect(i + 1);
      i++;
    }
  }
  return out;
};

/** UpdatePartyPokerusTime: pasan los días; con 0 ya no contagia (la cepa 0 pasa a 1 para recordarlo). */
export const pokerusDaysPassed = (party: readonly PokemonData[], days: number): PokemonData[] =>
  party.map((m) => {
    if (!m.pokerus || m.pokerus.daysLeft === 0 || days <= 0) return m;
    const daysLeft = Math.max(0, m.pokerus.daysLeft - days);
    return { ...m, pokerus: { strain: daysLeft === 0 && m.pokerus.strain === 0 ? 1 : m.pokerus.strain, daysLeft } };
  });
