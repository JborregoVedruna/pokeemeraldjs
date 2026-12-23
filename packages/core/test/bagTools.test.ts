import { describe, expect, it } from 'vitest';
import { BAG_SORTS, moveSlot, otherAbility, sortStacks, statNature, type Item } from '../src';
import { pyramidBagFull } from '../src/domain/frontier/Pyramid';
import { makePlayer } from './helpers';

const item = (id: string, name: string, extra: Partial<Item> = {}): Item => ({ id, name, pocket: 'items', price: 0, usage: 'none', effect: { kind: 'none' }, description: '', icon: '', ...extra }) as unknown as Item;

describe('mochila: mover y ordenar', () => {
  it('mover deja el objeto delante del hueco elegido', () => {
    expect(moveSlot(['a', 'b', 'c', 'd'], 0, 3)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveSlot(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(moveSlot(['a', 'b', 'c'], 0, 3)).toEqual(['b', 'c', 'a']);
    // En su sitio o justo detrás no cambia nada.
    expect(moveSlot(['a', 'b'], 0, 1)).toEqual(['a', 'b']);
  });

  it('ordena por nombre, tipo (sin tipo, al final), cantidad y número (las MO tras las MT)', () => {
    const items = new Map([['a', item('a', 'Zinc', { sortType: 1 })], ['b', item('b', 'Antidote')], ['hm_cut', item('hm_cut', 'Cut', { number: 1 })], ['tm_dig', item('tm_dig', 'Dig', { number: 28 })]]);
    const stacks = (ids: [string, number][]) => ids.map(([itemId, quantity]) => ({ itemId, quantity })) as never;
    const run = (ids: [string, number][], by: 'name' | 'type' | 'amount' | 'index') => sortStacks(stacks(ids), by, (id) => items.get(id), (id) => items.get(id)?.name ?? id).map((s) => String(s.itemId));
    expect(run([['a', 1], ['b', 2]], 'name')).toEqual(['b', 'a']);
    expect(run([['b', 1], ['a', 2]], 'type')).toEqual(['a', 'b']);
    expect(run([['b', 1], ['a', 2]], 'amount')).toEqual(['a', 'b']);
    expect(run([['hm_cut', 1], ['tm_dig', 1]], 'index')).toEqual(['tm_dig', 'hm_cut']);
    expect(BAG_SORTS.key_items).toEqual(['name', 'cancel']);
  });

  it('en la Pirámide solo caben 10 objetos distintos y 99 de cada uno', () => {
    const base = makePlayer({ x: 0, y: 0 }, 'down');
    const items = Array.from({ length: 10 }, (_, i) => ({ itemId: `i${i}`, quantity: i === 0 ? 99 : 1 }));
    const inventory = { items, poke_balls: [], tm_hm: [], berries: [], key_items: [] } as never;
    const outside = base.with({ inventory });
    expect(pyramidBagFull(outside, 'nuevo')).toBe(false);
    const inside = outside.with({ frontier: { ...(base.data.frontier ?? {}), extra: { pyramidSavedBag: {} } } as never });
    expect(pyramidBagFull(inside, 'nuevo')).toBe(true);
    expect(pyramidBagFull(inside, 'i1')).toBe(false);
    expect(pyramidBagFull(inside, 'i0')).toBe(true);
  });
});

describe('objetos que cambian al Pokémon', () => {
  it('Cápsula y Parche Habilidad', () => {
    const species = { abilities: ['keen_eye', 'sand_veil'], hiddenAbility: 'big_pecks' } as never;
    expect(otherAbility(species, 'keen_eye', 'capsule')).toBe('sand_veil');
    expect(otherAbility(species, 'sand_veil', 'capsule')).toBe('keen_eye');
    expect(otherAbility(species, 'big_pecks', 'capsule')).toBeNull();
    expect(otherAbility(species, 'keen_eye', 'patch')).toBe('big_pecks');
    expect(otherAbility(species, 'big_pecks', 'patch')).toBe('keen_eye');
    expect(otherAbility({ abilities: ['levitate'], hiddenAbility: null } as never, 'levitate', 'patch')).toBeNull();
  });

  it('la menta solo cambia la naturaleza de las estadísticas', () => {
    expect(statNature({ nature: 'adamant' as never })).toBe('adamant');
    expect(statNature({ nature: 'adamant' as never, mintNature: 'timid' as never })).toBe('timid');
  });
});
