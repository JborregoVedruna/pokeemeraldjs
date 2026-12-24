import type { PokemonData } from '../pokemon/PokemonInstance';
import type { RandomSource } from '../services/RandomSource';

/** Los objetos que salen de las rocas, por lista (rock_smash_items.h). */
export type RockSmashTable = 'default' | 'cliff' | 'ruins' | 'fossil';
export interface RockSmashConfig {
  /** Con las reglas de la 4.ª generación, cada lista de más a menos probable; con las de la 6.ª, todos por igual. */
  readonly gen4: Readonly<Record<RockSmashTable, readonly string[]>>;
  readonly gen6: Readonly<Record<RockSmashTable, readonly string[]>>;
  readonly weights: readonly number[];
  /** Los mapas que, sin decir nada sus rocas, usan la lista de los acantilados. */
  readonly cliffMaps: readonly string[];
}
export type RockSmashRules = 'none' | 'gen4' | 'gen6';

/** Las habilidades del que rompe la roca que dan más objetos o mejores (ow_abilities.c). */
const LIKELIER = new Set(['keen_eye', 'magnet_pull', 'suction_cups']);
const RARER = new Set(['serene_grace', 'super_luck']);

/** rockSmashRNG: qué sale de la roca. `encounterRate`, la de los salvajes de las rocas del mapa (0, ninguno). */
export const rockSmashResult = (rules: RockSmashRules, encounterRate: number, chance: number, smasher: Pick<PokemonData, 'abilityId'> | undefined, follower: boolean, random: RandomSource): 'nothing' | 'encounter' | 'item' => {
  if (rules === 'gen6') return encounterRate > 0 ? (['nothing', 'encounter', 'item'] as const)[random.nextInt(3)]! : random.nextInt(3) === 2 ? 'item' : 'nothing';
  if (random.nextInt(2880) < encounterRate * 16) return 'encounter';
  const likelier = LIKELIER.has(String(smasher?.abilityId ?? '')) ? 5 : 0;
  return rules === 'gen4' && random.nextInt(100) < chance + likelier + (follower ? 5 : 0) ? 'item' : 'nothing';
};

/** GetRockSmashRandomItem: el objeto de la roca, o null si ese sitio no da ninguno. */
export const rockSmashItem = (config: RockSmashConfig, rules: RockSmashRules, map: { readonly id: string; readonly mapType?: string | undefined }, smasher: Pick<PokemonData, 'abilityId'> | undefined, random: RandomSource): string | null => {
  if (rules === 'none') return null;
  const cliff = map.mapType === 'ocean_route' || config.cliffMaps.includes(map.id);
  if (!cliff && map.mapType === 'indoor') return null;
  const table = config[rules][cliff ? 'cliff' : 'default'];
  if (rules === 'gen6') return table[random.nextInt(table.length)] ?? null;
  let roll = random.nextInt(config.weights.reduce((a, b) => a + b, 0));
  let i = config.weights.findIndex((w) => (roll -= w) < 0);
  if (i < table.length - 1 && RARER.has(String(smasher?.abilityId ?? ''))) i++;
  return table[i] ?? null;
};
