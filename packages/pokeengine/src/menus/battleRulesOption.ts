import { BATTLE_RULES, CHAMPIONS, GAME_RULES, RULE_GENERATIONS, chosenGeneration, text as tr, withRule, type BattleRule, type RuleChoice } from '@pokejs/core';

/** Una fila del submenú de reglas: su nombre, la generación elegida y cómo se cambia. */
export interface RuleRow {
  readonly label: string;
  /** Lo que se ve a la derecha. */
  text(): string;
  /** Pasa a la generación siguiente (1) o a la anterior (-1). */
  step(by: 1 | -1): void;
}

/** De dónde sale y dónde se guarda la elección. */
export interface RuleStore {
  get(): RuleChoice;
  set(next: RuleChoice): void;
}

/** El nombre de una generación en el menú: GAME (las del juego), GEN n o CHAMP. */
export const generationLabel = (generation: number | null): string =>
  generation === null ? tr('rules.game') : generation === CHAMPIONS ? tr('rules.champions') : tr('rules.generation', { n: generation });

/** La generación que va detrás (o delante) de otra, dando la vuelta. */
export const nextGeneration = (generation: number | null, by: 1 | -1): number | null => {
  const at = RULE_GENERATIONS.indexOf(generation);
  return RULE_GENERATIONS[(at + by + RULE_GENERATIONS.length) % RULE_GENERATIONS.length] ?? null;
};

/**
 * Las filas de BATTLE RULES: la primera pone todas a la vez (y quita las sueltas) y luego va cada regla. Una regla suelta que vuelve
 * a valer lo mismo que todas deja de estar suelta.
 */
export const ruleRows = (store: RuleStore): readonly RuleRow[] => [
  {
    label: tr('rules.all'),
    text: () => generationLabel(store.get().all),
    step: (by) => store.set({ ...GAME_RULES, all: nextGeneration(store.get().all, by) }),
  },
  ...BATTLE_RULES.map((rule: BattleRule): RuleRow => ({
    label: tr(`rules.name.${rule}`),
    text: () => generationLabel(chosenGeneration(store.get(), rule)),
    step: (by) => {
      const choice = store.get();
      const next = nextGeneration(chosenGeneration(choice, rule), by);
      // `null` con una generación puesta para todas no se puede guardar suelta: se salta.
      const value = next === null && choice.all !== null ? nextGeneration(next, by) : next;
      store.set(withRule(choice, rule, value === choice.all ? null : value));
    },
  })),
];
