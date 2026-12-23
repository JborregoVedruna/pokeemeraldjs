import { describe, expect, it } from 'vitest';
import { pokedexListing, searchPokedex, type Species } from '../src';

const mon = (id: string, nationalDex: number, regionalDex: number | undefined, types: string[], baseSpecies?: string): Species =>
  ({ id, name: id[0]!.toUpperCase() + id.slice(1), nationalDex, regionalDex, types, ...(baseSpecies ? { baseSpecies } : {}) }) as unknown as Species;
const species = [
  mon('bulbasaur', 1, undefined, ['grass', 'poison']), mon('zubat', 41, 3, ['poison', 'flying']), mon('treecko', 252, 1, ['grass']),
  mon('grovyle', 253, 2, ['grass']), mon('beldum', 374, 4, ['steel', 'psychic']), mon('grovyle_x', 253, undefined, ['fire'], 'grovyle'),
];
const tables = { alphabetical: [374, 1, 253, 252, 41], weight: [252, 1, 41, 253, 374], height: [252, 374, 1, 41, 253] };
const list = (mode: 'regional' | 'national', order: Parameters<typeof pokedexListing>[0]['order'], seen: string[], caught: string[] = []) =>
  pokedexListing({ species, seen: new Set(seen), caught: new Set(caught), mode, order, tables });
const names = (l: ReturnType<typeof list>): (string | undefined)[] => l.entries.map((e) => e.species?.id as string | undefined);

describe('lista de la Pokédex', () => {
  it('por número: la regional empieza en el 1 y la nacional en el primero visto; se baja hasta el último visto', () => {
    const hoenn = list('regional', 'numerical', ['grovyle']);
    expect(names(hoenn)).toEqual(['treecko', 'grovyle', 'zubat', 'beldum']);
    expect(hoenn.count).toBe(2);
    const national = list('national', 'numerical', ['zubat', 'treecko']);
    expect(national.entries[0]).toMatchObject({ number: 41, seen: true });
    expect(national.count).toBe(252 - 41 + 1);
    expect(list('national', 'numerical', []).count).toBe(0);
  });

  it('de la A a la Z salen los vistos y por peso o altura solo los capturados', () => {
    expect(names(list('regional', 'alphabetical', ['bulbasaur', 'beldum', 'zubat']))).toEqual(['beldum', 'zubat']);
    expect(names(list('national', 'heaviest', ['bulbasaur', 'beldum', 'zubat'], ['bulbasaur', 'beldum']))).toEqual(['beldum', 'bulbasaur']);
    expect(names(list('national', 'smallest', [], ['bulbasaur', 'beldum']))).toEqual(['beldum', 'bulbasaur']);
  });

  it('busca por letra, color y tipos (estos, solo entre los capturados)', () => {
    const all = list('national', 'numerical', species.map((s) => s.id), ['bulbasaur', 'treecko', 'zubat']);
    const none = { letters: null, color: null, types: [null, null] as const };
    const find = (query: Partial<Parameters<typeof searchPokedex>[1]>) => names(searchPokedex(all, { ...none, ...query }, (n) => (n === 41 ? 'purple' : 'green')));
    expect(find({ letters: 'STU' })).toEqual(['treecko']);
    expect(find({ color: 'purple' })).toEqual(['zubat']);
    expect(find({ types: [null, 'grass'] })).toEqual(['bulbasaur', 'treecko']);
    expect(find({ types: ['poison', 'grass'] })).toEqual(['bulbasaur']);
    expect(find({ types: ['grass', 'grass'] })).toEqual(['treecko']);
  });
});
