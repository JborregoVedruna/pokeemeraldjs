import { CHAMPIONS, gen } from '../../../config/BattleRules';
import { type FeatureConfig } from '../../../config/Features';
import type { PokemonData } from '../../../pokemon/PokemonInstance';
import type { PokemonType } from '../../../pokemon/PokemonType';
import type { MajorStatus, MajorStatusKind } from '../../../pokemon/StatusCondition';
import type { Weather } from '../../../battle/Weather';
import type { RandomSource } from '../../RandomSource';

const TYPE_IMMUNITY: Partial<Record<MajorStatusKind, readonly PokemonType[]>> = {
  burn: ['fire'],
  paralysis: ['electric'],
  poison: ['poison', 'steel'],
  toxic: ['poison', 'steel'],
  freeze: ['ice'],
  frostbite: ['ice'],
};

const ABILITY_IMMUNITY: Partial<Record<MajorStatusKind, readonly string[]>> = {
  burn: ['water_veil', 'water_bubble'],
  paralysis: ['limber'],
  poison: ['immunity'],
  toxic: ['immunity'],
  sleep: ['insomnia', 'vital_spirit', 'sweet_veil'],
  freeze: ['magma_armor'],
};

/** ¿Puede recibir el estado? (tipo, habilidad, ya tiene uno, sol para congelación). */
export const canReceiveStatus = (
  target: PokemonData,
  types: readonly PokemonType[],
  kind: MajorStatusKind,
  weather: Weather,
  rules?: { readonly features?: FeatureConfig },
): boolean => {
  if (kind === 'none' || target.currentHp === 0 || target.status.kind !== 'none') return false;
  // Hasta la 5.ª generación los de tipo Eléctrico se podían paralizar.
  const typed = kind === 'paralysis' && gen(rules, 'paralyzeElectric') < 6 ? [] : TYPE_IMMUNITY[kind] ?? [];
  if (typed.some((t) => types.includes(t))) return false;
  if ((ABILITY_IMMUNITY[kind] ?? []).includes(target.abilityId)) return false;
  if (kind === 'freeze' && (weather === 'sun' || weather === 'harsh_sun')) return false;
  return true;
};

/** Construye el estado con sus contadores. Sueño: 1-3 turnos sin actuar (generación 5+). */
export const buildStatus = (kind: MajorStatusKind, random: RandomSource, rules?: { readonly features?: FeatureConfig }): MajorStatus => {
  const generation = gen(rules, 'sleepTurns');
  switch (kind) {
    case 'sleep':
      // El contador se decrementa antes de comprobar: 2-4 equivale a 1-3 turnos dormido.
      // En la 3.ª y la 4.ª, hasta 4 turnos; en las dos primeras, hasta 7; en Champions, 2 (o 1, una de cada tres veces).
      return { kind: 'sleep', turnsLeft: generation >= CHAMPIONS ? (random.nextInt(3) === 0 ? 2 : 3) : random.range(2, generation >= 5 ? 4 : generation >= 3 ? 5 : 8) };
    case 'toxic':
      return { kind: 'toxic', counter: 0 };
    case 'none':
      return { kind: 'none' };
    default:
      return { kind } as MajorStatus;
  }
};

/** Nombres de efecto de pokeemerald -> estado del dominio. */
export const statusFromEffect = (name: string | number | boolean | undefined): MajorStatusKind | null => {
  switch (name) {
    case 'paralysis': return 'paralysis';
    case 'burn': return 'burn';
    case 'poison': return 'poison';
    case 'toxic': return 'toxic';
    case 'sleep': return 'sleep';
    case 'freeze':
    case 'freeze_or_frostbite': return 'freeze';
    case 'frostbite': return 'frostbite';
    default: return null;
  }
};
