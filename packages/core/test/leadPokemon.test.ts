import { describe, expect, it } from 'vitest';
import { attractedSlot, closestHiddenItem, directionToHiddenItem, leadEncounterRate, repelLevel, scaresAway, synchronizedGender, synchronizedNature, wildHeldItem, wildLevel } from '../src';

const seq = (...n: number[]) => ({ nextInt: (max: number) => (n.shift() ?? 0) % max, nextUint32: () => 0 }) as never;
const withLead = (lead: object, extra: object = {}) => {
  const data = { party: [{ level: 20, isEgg: false, abilityId: 'none', nature: 'bold', gender: 'female', ...lead }], repelStepsLeft: 0, ...extra };
  return { data, hasFlag: (f: string) => f === 'TAKEN', position: { x: 10, y: 10 } } as never;
};

describe('el Pokémon que va en cabeza (wild_encounter.c, ow_abilities.c)', () => {
  it('la flauta, el Amuleto y la habilidad cambian la tasa', () => {
    expect(leadEncounterRate(300, withLead({}), { flute: 'up' })).toBe(450);
    expect(leadEncounterRate(300, withLead({}), { flute: 'down' })).toBe(150);
    expect(leadEncounterRate(300, withLead({ abilityId: 'illuminate' }), { leadHoldEffect: 'repel' })).toBe(400);
    expect(leadEncounterRate(300, withLead({ abilityId: 'sand_veil' }), { weather: 'sandstorm' })).toBe(150);
    expect(leadEncounterRate(300, withLead({ abilityId: 'illuminate' }), { ignoreAbility: true })).toBe(300);
    expect(leadEncounterRate(300, withLead({ abilityId: 'illuminate', isEgg: true }), {})).toBe(300);
  });

  it('Imán atrae a los de acero, si los hay', () => {
    const table = { rate: 20, slots: [{ speciesId: 'a' }, { speciesId: 'b' }] } as never;
    const typesOf = (id: string) => (id === 'b' ? ['steel'] : ['normal']);
    expect(attractedSlot(withLead({ abilityId: 'magnet_pull' }), table, 'land', { typesOf }, seq(0, 0))?.speciesId).toBe('b');
    expect(attractedSlot(withLead({ abilityId: 'magnet_pull' }), table, 'land', { typesOf }, seq(1))).toBeNull();
    expect(attractedSlot(withLead({ abilityId: 'magnet_pull' }), table, 'fishing_old', { typesOf }, seq(0, 0))).toBeNull();
  });

  it('nivel, espanto y Repelente', () => {
    expect(wildLevel(withLead({ abilityId: 'pressure' }), 5, 9, seq(1, 0))).toBe(9);
    expect(wildLevel(withLead({ abilityId: 'pressure' }), 5, 9, seq(3, 1))).toBe(7);
    expect(wildLevel(withLead({}), 5, 9, seq(3))).toBe(8);
    expect(scaresAway(withLead({ abilityId: 'intimidate' }), 15, seq(0))).toBe(true);
    expect(scaresAway(withLead({ abilityId: 'intimidate' }), 16, seq(0))).toBe(false);
    expect(repelLevel(withLead({ currentHp: 0 }, { repelStepsLeft: 5 }))).toBe(20);
    // I_REPEL_INCLUDE_FAINTED: antes de la 6.ª generación, el que está sin PS no cuenta.
    expect(repelLevel(withLead({ currentHp: 0 }, { repelStepsLeft: 5 }), { features: { 'mechanics.repelFainted': 5 } })).not.toBe(20);
  });

  it('Sincronía, Gran Encanto y los objetos de los salvajes', () => {
    const nature = (generation: number, origin: 'wild' | 'static' | 'roamer' | 'gift', roll = 99, undiscovered = false, abilityId = 'synchronize') =>
      synchronizedNature(withLead({ abilityId }), origin, { rules: { features: { 'mechanics.synchronizeNature': generation } }, random: seq(roll), undiscovered });
    // En la 9.ª no hace nada; en la 8.ª, siempre con los salvajes; antes, la mitad de las veces.
    expect([nature(9, 'wild'), nature(8, 'wild'), nature(5, 'wild', 49), nature(5, 'wild', 50), nature(8, 'wild', 0, false, 'none')]).toEqual([null, 'bold', 'bold', null, null]);
    // Los regalos: en la 6.ª, solo los que no pueden criar; en la 7.ª, todos.
    expect([nature(6, 'gift'), nature(6, 'gift', 99, true), nature(7, 'gift'), nature(8, 'gift')]).toEqual([null, 'bold', 'bold', null]);
    expect(synchronizedGender(withLead({ abilityId: 'cute_charm' }), 'static', seq(1))).toBe('male');
    expect(synchronizedGender(withLead({ abilityId: 'cute_charm' }), 'wild', seq(0))).toBeNull();
    const items = { common: 'x', rare: 'y' };
    expect([44, 45, 94, 95].map((n) => wildHeldItem(items, withLead({}), seq(n)))).toEqual([null, 'x', 'x', 'y']);
    expect([19, 20, 80].map((n) => wildHeldItem(items, withLead({ abilityId: 'compound_eyes' }), seq(n)))).toEqual([null, 'x', 'y']);
    expect(wildHeldItem({ common: 'x', rare: 'x' }, withLead({}), seq(0))).toBe('x');
  });

  it('el Zahorí señala el objeto escondido más cercano, también en el mapa de al lado', () => {
    const map = (events: object[]) => ({ data: { width: 20, height: 12, events } }) as never;
    const at = (x: number, y: number, flag = 'F') => ({ kind: 'hidden_item', at: { x, y }, flag });
    const near = closestHiddenItem(withLead({}), map([at(16, 10), at(10, 6), at(11, 10, 'TAKEN')]))!;
    expect(near).toEqual({ dx: 0, dy: -4 });
    expect(directionToHiddenItem(near)).toBe('up');
    expect(closestHiddenItem(withLead({}), map([]), [{ map: map([at(9, 1)]), direction: 'down', offset: 2 }])).toEqual({ dx: 1, dy: 3 });
    expect(directionToHiddenItem({ dx: 0, dy: 0 })).toBeNull();
    expect(closestHiddenItem(withLead({}), map([at(18, 10)]))).toBeNull();
  });
});
