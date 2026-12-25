import { describe, expect, it } from 'vitest';
import { ListCursor } from '../src/menus/ListCursor';

/** Dónde está: la primera fila a la vista y la del cursor. */
const at = (c: ListCursor): [number, number] => [c.scroll, c.row];

describe('el cursor de las listas largas (list_menu.c)', () => {
  it('con cinco a la vista baja hasta la cuarta, luego se mueve la lista y al final llega al borde', () => {
    const c = new ListCursor(8, 5);
    const steps: [number, number][] = [];
    while (c.move(true)) steps.push(at(c));
    expect(steps).toEqual([[0, 1], [0, 2], [0, 3], [1, 3], [2, 3], [3, 3], [3, 4]]);
    expect(c.index).toBe(7);
    expect(c.below).toBe(false);
  });

  it('subiendo se queda en la segunda y al principio llega arriba', () => {
    const c = new ListCursor(8, 5, 3, 4);
    const steps: [number, number][] = [];
    while (c.move(false)) steps.push(at(c));
    expect(steps).toEqual([[3, 3], [3, 2], [3, 1], [2, 1], [1, 1], [0, 1], [0, 0]]);
    expect(c.above).toBe(false);
  });

  it('si caben todas no hay flechas y no se sale por los lados', () => {
    const c = new ListCursor(3, 5);
    expect([c.shown, c.size, c.above, c.below]).toEqual([3, 3, false, false]);
    expect(c.move(false)).toBe(false);
    expect([c.move(true), c.move(true), c.move(true)]).toEqual([true, true, false]);
  });

  it('de una en una y vacía', () => {
    const one = new ListCursor(3, 1);
    expect([one.move(true), at(one), one.move(false), at(one)]).toEqual([true, [1, 0], true, [0, 0]]);
    const none = new ListCursor(0, 5);
    expect([none.index, none.move(true), none.move(false)]).toEqual([0, false, false]);
  });

  it('por páginas se para en los extremos', () => {
    const c = new ListCursor(12, 5);
    expect([c.page(true), c.index]).toEqual([true, 5]);
    expect([c.page(true), c.page(true), c.page(true), c.index]).toEqual([true, true, false, 11]);
    expect([c.page(false), c.index]).toEqual([true, 6]);
  });

  it('al cambiar de tamaño no se sale, y si hay más no se queda en la última fila', () => {
    const c = new ListCursor(9, 5, 4, 4);
    c.resize(6);
    expect([...at(c), c.index]).toEqual([1, 4, 5]);
    c.resize(2);
    expect(at(c)).toEqual([0, 1]);
    // Al volver a una lista larga con el cursor abajo, sube hasta donde se queda al bajar (TMCaseSetup_UpdateVisualMenuOffset).
    expect(at(new ListCursor(9, 5, 0, 4))).toEqual([1, 3]);
  });
});
