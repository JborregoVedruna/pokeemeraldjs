import { BATTLE_RULES, CHAMPIONS, GAME_RULES, type RuleChoice } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import '../src/text';
import texts from '../src/text/ui-en.json';
import { generationLabel, nextGeneration, ruleRows } from '../src/menus/battleRulesOption';

const store = (first: RuleChoice = GAME_RULES): { get(): RuleChoice; set(next: RuleChoice): void } => {
  let value = first;
  return { get: () => value, set: (next) => void (value = next) };
};

describe('BATTLE RULES en OPCIONES', () => {
  it('una fila para todas y otra por regla, con su nombre y sin pasarse de ancho', () => {
    const rows = ruleRows(store());
    expect(rows).toHaveLength(BATTLE_RULES.length + 1);
    for (const rule of BATTLE_RULES) {
      const name = (texts as Record<string, string>)[`rules.name.${rule}`];
      expect([rule, typeof name, (name ?? '').length <= 25]).toEqual([rule, 'string', true]);
    }
    expect(new Set(rows.map((r) => r.label)).size).toBe(rows.length);
  });

  it('da la vuelta: GAME, GEN 1… GEN 9, CHAMP.', () => {
    expect([generationLabel(null), generationLabel(3), generationLabel(CHAMPIONS)]).toEqual(['GAME', 'GEN 3', 'CHAMP.']);
    expect([nextGeneration(null, 1), nextGeneration(null, -1), nextGeneration(CHAMPIONS, 1), nextGeneration(4, -1)]).toEqual([1, CHAMPIONS, null, 3]);
  });

  it('la primera cambia todas y quita las sueltas; las demás, solo la suya', () => {
    const s = store();
    const [all, crit, multiplier] = ruleRows(s);
    crit!.step(1);
    expect(s.get()).toEqual({ all: null, each: { [BATTLE_RULES[0]]: 1 } });
    expect([crit!.text(), multiplier!.text()]).toEqual(['GEN 1', 'GAME']);
    all!.step(1);
    expect(s.get()).toEqual({ all: 1, each: {} });
    expect([all!.text(), multiplier!.text()]).toEqual(['GEN 1', 'GEN 1']);
    // Hacia atrás desde la 1 no se para en GAME, que con todas puestas no vale para una sola.
    multiplier!.step(-1);
    expect(multiplier!.text()).toBe('CHAMP.');
    multiplier!.step(1);
    expect(s.get().each).toEqual({});
  });
});
