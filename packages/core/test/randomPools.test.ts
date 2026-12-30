import { describe, expect, it } from 'vitest';
import { randomItem, randomSpecies, type Item, type RandomSpeciesOption, type Species } from '../src';
import { macroArgs } from '../src/domain/scripting/MacroArgs';

/** Una especie con lo justo: su número, cuánto suma y lo demás que se diga. */
const one = (id: string, nationalDex: number, total: number, extra: Partial<Record<keyof Species, unknown>> = {}): [string, Species] =>
  [id, { id, nationalDex, baseStats: { hp: total, attack: 0 }, ...extra } as unknown as Species];
const ALL = new Map([
  one('abra', 63, 310, { regionalDex: 39 }), one('mewtwo', 150, 680, { restrictedLegendary: true }), one('mew', 151, 600, { mythical: true }), one('articuno', 144, 580, { subLegendary: true }),
  one('nihilego', 793, 570, { ultraBeast: true }), one('iron_hands', 992, 570, { paradox: true }),
  one('mewtwo_mega', 150, 780, { baseSpecies: 'mewtwo', neverRandom: true }),
  one('rotom', 479, 440, { forms: ['rotom_heat'], formChanges: [{ method: 'item_use', into: 'rotom_heat' }] }), one('rotom_heat', 479, 520, { baseSpecies: 'rotom' }),
  one('castform', 351, 420, { forms: ['castform_sunny'], formChanges: [{ method: 'battle_weather', into: 'castform_sunny' }] }), one('castform_sunny', 351, 420, { baseSpecies: 'castform' }),
  one('darmanitan', 555, 480, { forms: ['darmanitan_zen', 'darmanitan_galar'] }), one('darmanitan_zen', 555, 540, { baseSpecies: 'darmanitan' }), one('darmanitan_galar', 555, 480, { baseSpecies: 'darmanitan' }),
  one('kyurem', 646, 660, { forms: ['kyurem_white'] }), one('kyurem_white', 646, 700, { baseSpecies: 'kyurem' }),
]);
/** Todo lo que puede salir con esas reglas: se prueba con muchos azares distintos. */
const seen = (option: RandomSpeciesOption, extra: Parameters<typeof randomSpecies>[3] = {}): string[] => {
  const out = new Set<string>();
  for (let first = 0; first < 20; first++) for (let next = 0; next < 4; next++) {
    let n = 0;
    out.add(String(randomSpecies(ALL, option, (max) => (n++ === 0 ? first : next) % max, extra)?.id ?? 'ninguna'));
  }
  return [...out].sort();
};

describe('especies al azar', () => {
  it('sin reglas, cualquiera de la Pokédex y nunca otra forma', () => {
    expect(seen({})).toEqual(['abra', 'articuno', 'castform', 'darmanitan', 'iron_hands', 'kyurem', 'mew', 'mewtwo', 'nihilego', 'rotom']);
    expect(seen({ regional: true })).toEqual(['abra']);
  });

  it('se puede vetar cada clase, una a una o por su nombre (y con ella, sus formas)', () => {
    expect(seen({ noLegendary: true, noMythical: true, noSubLegendary: true, noUltraBeast: true, noParadox: true, banned: ['castform', 'kyurem_white'] })).toEqual(['abra', 'darmanitan', 'rotom']);
    expect(seen({ pool: ['mew', 'no_existe'] })).toEqual(['mew']);
    expect(seen({ pool: ['mew'], noMythical: true })).toEqual(['ninguna']);
  });

  it('por lo que suman sus características, contando siempre las de su especie base', () => {
    expect(seen({ byStats: true }, { around: { total: 450, margin: 30 } })).toEqual(['castform', 'darmanitan', 'rotom']);
    // Sin decir cuánto, ninguna.
    expect(seen({ byStats: true })).toEqual(['ninguna']);
    expect(seen({ byStats: true, forms: true, pool: ['rotom'] }, { around: { total: 440, margin: 0 } })).toEqual(['rotom', 'rotom_heat']);
  });

  it('con formas, salen las que no son de un cambio, una fusión ni un combate', () => {
    expect(seen({ forms: true, pool: ['rotom', 'castform', 'darmanitan', 'kyurem'] }, { fused: new Set(['kyurem', 'kyurem_white']) }))
      .toEqual(['castform', 'darmanitan', 'darmanitan_galar', 'kyurem', 'rotom', 'rotom_heat']);
    // Si ninguna de sus formas vale, se mira otra especie.
    expect(seen({ forms: true, pool: ['castform'], banned: ['castform'] })).toEqual(['ninguna']);
  });
});

describe('objetos al azar', () => {
  const items = new Map(([
    ['potion', { pocket: 'items', price: 200 }], ['leftovers', { pocket: 'items', price: 1, holdEffect: 'leftovers' }], ['choice_band', { pocket: 'items', price: 1, holdEffect: 'choice_band' }],
    ['bike', { pocket: 'key_items', price: 0 }], ['hm01', { pocket: 'tm_hm', price: 0 }], ['tm01', { pocket: 'tm_hm', price: 10 }],
  ] as const).map(([id, rest]) => [id as string, { id, ...rest } as unknown as Item]));
  const all = (option: Parameters<typeof randomItem>[1]): string[] => [...new Set(Array.from({ length: 12 }, (_, i) => String(randomItem(items, option, (max) => i % max)?.id ?? 'ninguno')))].sort();

  it('ni objetos clave ni máquinas sin precio; se pueden vetar efectos o pedir solo los que se llevan', () => {
    expect(all({})).toEqual(['choice_band', 'leftovers', 'potion', 'tm01']);
    expect(all({ heldOnly: true, bannedEffects: ['choice_band'] })).toEqual(['leftovers']);
    expect(all({ pool: ['potion', 'nada'] })).toEqual(['potion']);
    expect(all({ pool: ['bike'] })).toEqual(['ninguno']);
  });
});

describe('los argumentos de una macro', () => {
  it('por su sitio o por su nombre; los que sobran no cuentan', () => {
    expect(macroArgs(['SPECIES_ABRA', 5, 'map = MAP_X', 'otro = 3'], ['species', 'level', 'map', 'days'])).toEqual({ species: 'SPECIES_ABRA', level: 5, map: 'MAP_X', days: 3 });
    expect(macroArgs([1, 2], ['a'])).toEqual({ a: 1 });
  });
});
