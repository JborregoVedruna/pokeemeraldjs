import { describe, expect, it } from 'vitest';
import { EMPTY_KEPT, recordLines, type RecordsView } from '../src';

/** Los textos de una pantalla: su clave y su cuenta, por orden. */
const said = (view: RecordsView): string[] => recordLines(view).map(({ key, vars }) => [key.replace('challenge.', ''), ...Object.values(vars ?? {})].join(' '));

describe('los récords de los retos', () => {
  it('la Torre: la racha viva y la mejor', () => {
    expect(said({ facility: 'tower', mode: 1, kept: [{ alive: true, streak: 7, record: 21 }] })).toEqual(['records_tower', 'records_double', 'records_current', 'records_streak 7', 'records_best', 'records_streak 21']);
    // Perdida, es la última que se hizo.
    expect(said({ facility: 'tower', mode: 0, kept: [EMPTY_KEPT] })).toContain('records_prev');
    // Con otra consola también es por parejas.
    expect(said({ facility: 'tower', mode: 3, kept: [EMPTY_KEPT] })).toContain('records_multi');
  });

  it('la Fábrica: sus dos niveles, con los cambios', () => {
    const lines = said({ facility: 'factory', mode: 0, kept: [{ alive: false, streak: 3, record: 14, swaps: 2, atRecord: 9 }, { alive: true, streak: 0, record: 0 }] });
    expect(lines).toEqual(expect.arrayContaining(['records_level_0', 'records_level_1', 'records_trades', 'records_swaps 2', 'records_swaps 9', 'records_swaps 0']));
  });

  it('el Castillo lleva sus puntos y el Arcade, partidas', () => {
    expect(said({ facility: 'castle', mode: 0, kept: [{ alive: true, streak: 1, record: 2, points: 30, atRecord: 55 }] })).toEqual(expect.arrayContaining(['records_points', 'price 30', 'price 55']));
    expect(said({ facility: 'arcade', mode: 0, kept: [{ alive: true, streak: 1, record: 2 }] })).toEqual(expect.arrayContaining(['records_cleared 1', 'records_cleared 2']));
  });

  it('la Mansión: los de un Pokémon; sin decir cuál, los de la modalidad', () => {
    const kept = [{ alive: true, streak: 4, record: 10 }];
    expect(said({ facility: 'hall', mode: 0, kept, species: { name: 'PIKACHU', streak: 4, record: 10 } })).toEqual(['records_hall', 'records_single', 'records_species PIKACHU', 'records_current', 'records_streak 4', 'records_best', 'records_streak 10']);
    expect(said({ facility: 'hall', mode: 0, kept, species: { name: 'ABRA', streak: 0, record: 3 } })).toContain('records_prev');
    expect(said({ facility: 'hall', mode: 0, kept: [EMPTY_KEPT] })).toHaveLength(6);
  });

  it('todo cabe en la ventana', () => {
    for (const facility of ['tower', 'factory', 'hall', 'castle', 'arcade'] as const) {
      const kept = facility === 'factory' ? [EMPTY_KEPT, EMPTY_KEPT] : [EMPTY_KEPT];
      expect(recordLines({ facility, mode: 0, kept }).every(({ x, y }) => x >= 0 && x <= 224 && y >= 0 && y <= 144 - 14)).toBe(true);
    }
  });
});
