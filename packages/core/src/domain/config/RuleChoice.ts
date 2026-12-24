import { BATTLE_RULES, CHAMPIONS, type BattleRule } from './BattleRules';
import type { FeatureConfig } from './Features';

/**
 * Las reglas de combate que elige el jugador en OPCIONES: una generación para todas y, si quiere, otra para alguna suelta. Lo que no
 * elige queda como lo trae el juego.
 */
export interface RuleChoice {
  /** La generación de todas las reglas (de 1 a 9; 10, Pokémon Champions) o `null`: las del juego. */
  readonly all: number | null;
  /** Las que se apartan de lo anterior. */
  readonly each: { readonly [K in BattleRule]?: number };
}

/** Las reglas del juego, sin tocar. */
export const GAME_RULES: RuleChoice = { all: null, each: {} };

/** Los valores que se pueden elegir: los del juego y cada generación. */
export const RULE_GENERATIONS: readonly (number | null)[] = [null, ...Array.from({ length: CHAMPIONS }, (_, i) => i + 1)];

/** ¿Es una generación que existe (de la 1 a CHAMPIONS)? */
const valid = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= CHAMPIONS;

/**
 * Lo guardado en el navegador, quitando lo que no sea una elección válida (una regla que ya no existe, un número fuera de rango).
 * @param raw Lo que haya guardado (puede ser cualquier cosa).
 */
export const parseRuleChoice = (raw: unknown): RuleChoice => {
  if (typeof raw !== 'object' || raw === null) return GAME_RULES;
  const { all, each } = raw as { all?: unknown; each?: unknown };
  const known: ReadonlySet<string> = new Set(BATTLE_RULES);
  const entries = typeof each === 'object' && each !== null ? Object.entries(each).filter(([id, value]) => known.has(id) && valid(value)) : [];
  return { all: valid(all) ? all : null, each: Object.fromEntries(entries) as RuleChoice['each'] };
};

/** La generación elegida para una regla (`null`: la del juego). */
export const chosenGeneration = (choice: RuleChoice, rule: BattleRule): number | null => choice.each[rule] ?? choice.all;

/** La elección con una regla cambiada (`null`: vuelve a lo que digan todas). */
export const withRule = (choice: RuleChoice, rule: BattleRule, generation: number | null): RuleChoice => {
  const { [rule]: _old, ...rest } = choice.each;
  return { ...choice, each: generation === null ? rest : { ...rest, [rule]: generation } };
};

/** Las funciones del juego con las reglas elegidas encima. */
export const featuresWithRules = (features: FeatureConfig | undefined, choice: RuleChoice): FeatureConfig => {
  const chosen = BATTLE_RULES.flatMap((rule) => {
    const generation = chosenGeneration(choice, rule);
    return generation === null ? [] : [[`rules.${rule}`, generation] as const];
  });
  return { ...features, ...Object.fromEntries(chosen) } as FeatureConfig;
};
