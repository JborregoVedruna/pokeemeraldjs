import type { RockSmashConfig } from '@pokejs/core';
import type { ExtractContext } from '../../lib/Extractor';

/** Los objetos de las rocas (rock_smash_items.h y GetRockSmashRandomItem de fldeff_rocksmash.c). */
export const rockSmashConfig = (source: ExtractContext['source']): RockSmashConfig => {
  const text = source.read('src/data/rock_smash_items.h').replace(/\/\/[^\n]*/g, '');
  const list = (name: string): string[] => [...(new RegExp(`${name}\\[\\]\\s*=\\s*\\{([^}]*)\\}`).exec(text)?.[1] ?? '').matchAll(/ITEM_(\w+)/g)].map((m) => (m[1] ?? '').toLowerCase());
  const tables = (block: string): RockSmashConfig['gen4'] => {
    const of = (id: string): string[] => list(new RegExp(`ROCK_SMASH_ITEM_TABLE_${id}\\]\\s*=\\s*ROCK_SMASH_TABLE_STRUCT\\((\\w+)\\)`).exec(block)?.[1] ?? '');
    return { default: of('DEFAULT'), cliff: of('CLIFF'), ruins: of('RUINS'), fossil: of('FOSSIL') };
  };
  const [gen6 = '', gen4 = ''] = text.split(/#elif OW_ROCK_SMASH_ITEMS >= GEN_4/);
  const config = {
    gen4: tables(gen4), gen6: tables(gen6),
    weights: [...(/sGen4ItemTableWeights\[\]\s*=\s*\{([^}]*)\}/.exec(text)?.[1] ?? '').matchAll(/\d+/g)].map((m) => Number(m[0])),
    cliffMaps: ['SeafloorCavern_Room1', 'SeafloorCavern_Room2', 'SeafloorCavern_Room5'],
  };
  if (config.gen4.default.length !== config.weights.length || config.gen6.default.length === 0) throw new Error('rock_smash_items.h: no se han podido leer los objetos de las rocas');
  return config;
};
