import { feature, featureOn, type FeatureConfig } from '../config/Features';
import type { PlayerState } from '../player/PlayerState';
import type { RandomSource } from '../services/RandomSource';
import type { PokemonData } from './PokemonInstance';

/** Reglas del Pokérus del juego (`pokerus.*` de las funciones opcionales). */
export interface PokerusRules {
  readonly enabled: boolean;
  /** Probabilidad de contagio tras un combate y de que se extienda, sobre 65536. */
  readonly infectionOdds: number;
  readonly spreadOdds: number;
  /** Cómo se reparten las 16 cepas. */
  readonly strains: 'gen2' | 'gen3' | 'gen4';
  /** Pasa a los dos de al lado (si no, a uno al azar). */
  readonly bothSides: boolean;
  /** El contagiado hereda los días que le quedaban a quien se lo pasa (si no, los de su cepa). */
  readonly keepsDays: boolean;
  /** Solo se coge si nadie del equipo lo tiene activo. */
  readonly onlyWhenHealthy: boolean;
  readonly infectEggs: boolean;
  /** Los que ya lo han pasado también pueden salir elegidos, y entonces no se contagia nadie. */
  readonly herdImmunity: boolean;
  /** La cepa 0 la borra otra más fuerte. */
  readonly weakVariant: boolean;
}

/** Las reglas de este juego ahora mismo (con `pokerus.flag`, no se puede coger hasta que está puesta). */
export const pokerusRules = (config: { readonly features?: FeatureConfig } | null | undefined, player?: PlayerState): PokerusRules => ({
  enabled: feature(config, 'pokerus.enabled'),
  infectionOdds: feature(config, 'pokerus.flag') !== null && player && !featureOn(config, 'pokerus.flag', player) ? 0 : feature(config, 'pokerus.infectionOdds'),
  spreadOdds: feature(config, 'pokerus.spreadOdds'),
  strains: feature(config, 'pokerus.strains'),
  bothSides: feature(config, 'pokerus.spreadBothSides'),
  keepsDays: feature(config, 'pokerus.spreadKeepsDays'),
  onlyWhenHealthy: feature(config, 'pokerus.onlyWhenHealthy'),
  infectEggs: feature(config, 'pokerus.infectEggs'),
  herdImmunity: feature(config, 'pokerus.herdImmunity'),
  weakVariant: feature(config, 'pokerus.weakVariant'),
});

/** Peso de cada una de las 16 cepas (GetRandomPokerusStrain). */
const STRAINS = {
  gen2: [15, 30, 30, 30, 30, 30, 30, 30, 30, 1, 1, 1, 1, 1, 1, 1],
  gen3: [30, 31, 31, 31, 31, 31, 31, 31, 1, 1, 1, 1, 1, 1, 1, 1],
  gen4: [0, 31, 31, 31, 31, 31, 31, 31, 0, 1, 1, 1, 1, 1, 1, 1],
} as const;
/** GetDaysLeftBasedOnStrain */
const daysOf = (strain: number): number => (strain % 4) + 1;

/** Lo que se ve en el equipo y en la ficha: contagioso, ya curado (el puntito) o nada (ShouldPokemonShow*Pokerus). */
export const pokerusShown = (mon: PokemonData, config: { readonly features?: FeatureConfig } | null | undefined): 'active' | 'cured' | null => {
  if (!mon.pokerus || !feature(config, 'pokerus.enabled') || (mon.isEgg && !feature(config, 'pokerus.visibleOnEgg'))) return null;
  return mon.pokerus.daysLeft > 0 ? 'active' : 'cured';
};

/** ¿Lo tiene o lo ha tenido? (CheckPartyHasHadPokerus). */
const hadPokerus = (mon: PokemonData): boolean => mon.pokerus !== undefined;
/** ¿Lo tiene todavía y lo puede contagiar? (CheckPartyPokerus). */
const active = (mon: PokemonData): boolean => (mon.pokerus?.daysLeft ?? 0) > 0;

/** Un índice al azar, cada uno con su peso. */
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
  // Contagio nuevo: solo si nadie lo tiene activo, a uno que no lo haya tenido (y que no sea un huevo).
  if (!(rules.onlyWhenHealthy && out.some(active)) && random.nextInt(65536) < rules.infectionOdds) {
    const targets = out.map((m, i) => [m, i] as const).filter(([m]) => (rules.infectEggs || !m.isEgg) && (rules.herdImmunity || !hadPokerus(m)));
    const pick = targets[random.nextInt(Math.max(1, targets.length))];
    if (pick && !hadPokerus(pick[0])) {
      const strain = weighted(STRAINS[rules.strains], random);
      out = out.map((m, i) => (i === pick[1] ? { ...m, pokerus: { strain, daysLeft: daysOf(strain) } } : m));
    }
  }
  if (random.nextInt(65536) >= rules.spreadOdds) return out;
  for (let i = 0; i < out.length; i++) {
    const mon = out[i];
    if (!mon?.pokerus || mon.pokerus.daysLeft === 0) continue;
    const infect = (j: number) => {
      const other = out[j];
      const { strain, daysLeft } = mon.pokerus!;
      if (other && (rules.weakVariant ? !other.pokerus?.strain : !hadPokerus(other))) out[j] = { ...other, pokerus: { strain, daysLeft: rules.keepsDays ? daysLeft : daysOf(strain) } };
    };
    // Con un solo lado: al azar, y el último solo hacia arriba.
    const side = rules.bothSides ? null : i === out.length - 1 || random.nextInt(2) === 0 ? 'before' : 'after';
    if (i > 0 && side !== 'after') infect(i - 1);
    if (i < out.length - 1 && side !== 'before') {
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
