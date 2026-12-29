import { describe, expect, it } from 'vitest';
import { shakenSlots, treeKindAt, type ShakeTreesConfig } from '../src';

const slot = (speciesId: string) => [{ speciesId, minLevel: 2, maxLevel: 3, weight: 1 }] as never;
const CONFIG: ShakeTreesConfig = {
  kinds: [
    [['common'], ['rare']],
    [['common', null], ['rare', 'common']],
  ],
  maps: {
    Solo: { trees: [[[1, 1], [2, 1]]], secretTrees: [[[9, 9]]], slots: { common: slot('hoothoot'), rare: slot('aipom'), secret: slot('heracross') } },
    Bosque: { trees: [[[0, 0]], [[1, 0]], [[2, 0]], [[3, 0]]], secretTrees: [], slots: { common: slot('ledyba'), rare: [], secret: [] } },
  },
};

describe('los árboles que se sacuden', () => {
  it('lo que vive en cada uno depende del número de entrenador y de cuántos hay', () => {
    expect([10, 21].map((id) => treeKindAt(CONFIG, 'Solo', 2, 1, id))).toEqual(['common', 'rare']);
    // Con más árboles que en la última tabla, se vuelve a empezar por ella.
    expect([0, 1, 2, 3].map((x) => treeKindAt(CONFIG, 'Bosque', x, 0, 0))).toEqual(['common', null, 'common', null]);
    // Un número sin fila: nadie.
    expect(treeKindAt(CONFIG, 'Solo', 1, 1, 5)).toBeNull();
  });

  it('los escondidos son iguales para todos; en lo demás no hay nada', () => {
    expect([0, 7].map((id) => treeKindAt(CONFIG, 'Solo', 9, 9, id))).toEqual(['secret', 'secret']);
    expect(treeKindAt(CONFIG, 'Solo', 5, 5, 0)).toBeNull();
    expect(treeKindAt(CONFIG, 'Otro', 1, 1, 0)).toBeNull();
  });

  it('los Pokémon que caen, o nada si ahí no vive nadie', () => {
    expect(shakenSlots(CONFIG, 'Solo', 1, 1, 0)?.[0]?.speciesId).toBe('hoothoot');
    expect(shakenSlots(CONFIG, 'Bosque', 1, 0, 0)).toBeNull();
    expect(shakenSlots(CONFIG, 'Bosque', 0, 0, 1)).toBeNull();
  });
});
