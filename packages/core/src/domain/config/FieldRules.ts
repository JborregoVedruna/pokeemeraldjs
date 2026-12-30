import { LATEST_GENERATION } from './BattleRules';

/**
 * Reglas de fuera del combate que han cambiado de una generación a otra: cada una es la función `mechanics.<nombre>` y su valor es
 * la generación cuya versión se usa (de la 1 a la 9). Lo que hace cada una lo cuenta su `#define` (overworld.h, pokemon.h, item.h,
 * fishing.h y contest.h de include/config); cuál es, en `data-pipeline/src/extractors/features.ts`. El valor es el de expansion.
 */
export const FIELD_RULES = {
  // Andar: correr bajo techo y el veneno
  runningIndoors: LATEST_GENERATION, poisonDamage: LATEST_GENERATION,
  // Las cajas del PC
  pcMenuOrder: LATEST_GENERATION, pcButtonB: LATEST_GENERATION, pcReleasedItem: LATEST_GENERATION,
  // Lo que hace fuera del combate la habilidad del primero del equipo
  synchronizeNature: LATEST_GENERATION, superLuck: LATEST_GENERATION, infiltrator: LATEST_GENERATION, harvest: LATEST_GENERATION,
  lightningRod: LATEST_GENERATION, stormDrain: LATEST_GENERATION, flashFire: LATEST_GENERATION,
  // Evolucionar
  evolutionLevelOneMoves: LATEST_GENERATION, friendshipEvolution: LATEST_GENERATION, splitEvolutionBall: LATEST_GENERATION, everstoneExceptions: LATEST_GENERATION,
  // La guardería
  maleSpeciesOffspring: LATEST_GENERATION, incenseBreeding: LATEST_GENERATION, ballInheritance: LATEST_GENERATION, moveInheritance: LATEST_GENERATION,
  natureInheritance: LATEST_GENERATION, abilityInheritance: LATEST_GENERATION, eggMoveTransfer: LATEST_GENERATION,
  // Los valores de cada Pokémon
  evCap: LATEST_GENERATION, legendaryIvs: LATEST_GENERATION, berryEvJump: LATEST_GENERATION,
  // Objetos
  formMenuBaseMove: LATEST_GENERATION, heldBerryJuice: LATEST_GENERATION, repelFainted: LATEST_GENERATION,
  // Pescar
  fishingMinigame: 3, fishingEnvironment: LATEST_GENERATION,
  // Los movimientos en los concursos (battle_generations.json)
  contestCategories: LATEST_GENERATION, contestEffects: LATEST_GENERATION,
} as const;

export type FieldRule = keyof typeof FIELD_RULES;

type FieldSpecs = { readonly [K in FieldRule as `mechanics.${K}`]: { readonly kind: 'number'; readonly default: number } };
export const FIELD_FEATURES = Object.fromEntries(Object.entries(FIELD_RULES).map(([id, value]) => [`mechanics.${id}`, { kind: 'number', default: value }])) as unknown as FieldSpecs;

/** De dónde se leen las reglas: la configuración del juego o cualquier cosa que lleve sus funciones. */
export interface FieldRuled {
  readonly features?: { readonly [K in keyof FieldSpecs]?: number };
}
/** La generación que toca en una regla de fuera del combate. */
export const fieldGen = (from: FieldRuled | null | undefined, id: FieldRule): number => from?.features?.[`mechanics.${id}`] ?? FIELD_RULES[id];
