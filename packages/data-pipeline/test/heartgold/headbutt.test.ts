import { describe, expect, it } from 'vitest';
import { readShakeTrees, treeKinds } from '../../src/heartgold/headbutt';
import type { HeartGoldSource } from '../../src/heartgold/source';

const row = (...kinds: string[]): string => `    { ${kinds.map((k) => `TREETYPE_${k}`).join(', ')} },\n`;
const table = (name: string, columns: number, text: string): string => `static const s8 sRareTreeLUT_${name}[][${columns}] = {\n${text}};\n`;
const CODE = table('1', 1, row('COMMON') + row('RARE').repeat(11)) + table('2', 2, row('COMMON', 'NONE')) + table('3', 3, row('RARE', 'NONE', 'COMMON')) + table('4', 4, '') + table('5Plus', 5, '');
const mon = (species: unknown) => ({ species, minLevel: 2, maxLevel: 3 });
const TABLES = {
  tables: [
    { Map: 'NOTHING', CommonMons: [], RareMons: [], SecretMons: [], Trees: [], SecretTrees: [] },
    {
      Map: 'R29', CommonMons: [mon('SPECIES_HOOTHOOT'), mon({ gold: 'SPECIES_SPINARAK', silver: 'SPECIES_LEDYBA' }), mon('SPECIES_NONE')], RareMons: [], SecretMons: [mon({ gold: 'SPECIES_AIPOM', silver: 'SPECIES_AIPOM' })],
      Trees: [[{ x: 105, y: 207 }]], SecretTrees: [[{ x: 101, y: 201 }]],
    },
    { Map: 'R99', CommonMons: [], RareMons: [], SecretMons: [], Trees: [[{ x: 1, y: 1 }]], SecretTrees: [] },
  ],
};

describe('los árboles de Golpe Cabeza', () => {
  it('cómo es cada uno, según cuántos hay: diez filas como mucho', () => {
    const kinds = treeKinds(CODE);
    expect(kinds.map((k) => k.length)).toEqual([10, 1, 1, 0, 0]);
    expect(kinds[2]).toEqual([['rare', null, 'common']]);
    expect(treeKinds('')).toEqual([[], [], [], [], []]);
  });

  it('sus casillas en el mapa y sus Pokémon, con los de las dos versiones a medias', () => {
    const warnings: string[] = [];
    const source = { json: () => TABLES, text: () => CODE } as unknown as HeartGoldSource;
    const { maps } = readShakeTrees(source, (code) => (code === 'R29' ? { name: 'Route29', origin: { x: 100, z: 200 } } : null), (m) => warnings.push(m));
    expect(Object.keys(maps)).toEqual(['Route29']);
    expect(maps['Route29']).toMatchObject({ trees: [[[5, 7]]], secretTrees: [[[1, 1]]] });
    expect(maps['Route29']?.slots.common.map((s) => [s.speciesId, s.weight])).toEqual([['hoothoot', 100], ['spinarak', 15], ['ledyba', 15]]);
    expect(maps['Route29']?.slots.secret.map((s) => [s.speciesId, s.weight])).toEqual([['aipom', 100]]);
    expect(warnings).toEqual(['Árboles de un mapa que no está: R99']);
  });
});
