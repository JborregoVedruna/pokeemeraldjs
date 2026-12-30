import type { GameConfig, RandomItemOption, RandomSpeciesOption } from '@pokejs/core';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { SourceContext } from './SourceContext';

/** Las reglas de cada juego para sacar especies y objetos al azar. */
const FILE = 'src/data/random_mon_generator.h';
/** Los interruptores de sRandomSpeciesGeneratorOptions y cómo se llaman en el motor. */
const SWITCHES = {
  banLegendary: 'noLegendary', banMythical: 'noMythical', banSubLegendary: 'noSubLegendary', banUltraBeast: 'noUltraBeast', banParadox: 'noParadox', randomizeForms: 'forms',
} as const;

/** `random_mon_generator.h`: qué puede salir con getrandomspecies y getrandomitem. En expansion las tablas vienen vacías, listas para rellenar. */
export const randomPools = (source: Pick<SourceContext, 'read' | 'root' | 'enumValues'>): Pick<GameConfig, 'randomSpecies' | 'randomItems'> => {
  if (!existsSync(join(source.root, FILE))) return {};
  const text = source.read(FILE).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const names = source.read('include/constants/random_mon_generation.h');
  /** Los de una lista suelta (`static const enum Species sPool[] = { … }`), sin su prefijo. */
  const list = (name: string | undefined, prefix: string): readonly string[] | undefined => {
    const body = name && new RegExp(`\\b${name}\\s*\\[[^\\]]*\\]\\s*=\\s*\\{([^}]*)\\}`).exec(text)?.[1];
    return body ? [...body.matchAll(new RegExp(`${prefix}(\\w+)`, 'g'))].map((m) => (m[1] ?? '').toLowerCase()) : undefined;
  };
  /** Las reglas de una tabla, por su número; la que no está escrita, sin ninguna. */
  const rows = <T>(table: string, first: string, count: string, read: (field: (name: string) => string | undefined) => T): T[] => {
    const numbers = source.enumValues(names, first);
    const body = new RegExp(`${table}\\[[^\\]]*\\]\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(text)?.[1] ?? '';
    return [...numbers].filter(([, i]) => i < (numbers.get(count) ?? 0)).map(([name]) => {
      const own = new RegExp(`\\[${name}\\]\\s*=\\s*\\{([\\s\\S]*?)\\n\\s*\\}`).exec(body)?.[1] ?? '';
      return read((field) => new RegExp(`\\.${field}\\s*=\\s*&?(\\w+)`).exec(own)?.[1]);
    });
  };
  const randomSpecies = rows<RandomSpeciesOption>('sRandomSpeciesGeneratorOptions', 'SPECIES_GENERATOR_NO_SUPERMONS', 'RANDOM_SPECIES_OPTIONS_COUNT', (field) => {
    const [pool, banned] = [list(field('speciesPool'), 'SPECIES_'), list(field('bannedSpecies'), 'SPECIES_')];
    const on = Object.entries(SWITCHES).filter(([name]) => /^(TRUE|1)$/.test(field(name) ?? '')).map(([, ours]) => [ours, true]);
    return {
      ...(pool ? { pool } : {}), ...(banned ? { banned } : {}), ...Object.fromEntries(on) as object,
      ...(field('filterFunc') === 'IsInBstRangeFilterFunc' ? { byStats: true as const } : {}), ...(field('dexMode') === 'RANDOM_MON_DEX_HOENN' ? { regional: true as const } : {}),
    };
  });
  const randomItems = rows<RandomItemOption>('sRandomItemGeneratorOptions', 'ITEM_GENERATOR_STANDARD', 'RANDOM_ITEM_OPTIONS_COUNT', (field) => {
    const [pool, bannedEffects] = [list(field('heldItemPool'), 'ITEM_'), list(field('bannedHoldEffects'), 'HOLD_EFFECT_')];
    return { ...(pool ? { pool } : {}), ...(bannedEffects ? { bannedEffects } : {}), ...(field('filterFunc') === 'IsHeldItemFilterFunc' ? { heldOnly: true as const } : {}) };
  });
  return { randomSpecies, randomItems };
};
