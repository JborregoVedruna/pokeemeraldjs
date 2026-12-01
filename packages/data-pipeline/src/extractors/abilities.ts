import { join } from 'node:path';
import type { Ability } from '@pokejs/core';
import { designatedEntries, parseFields, stringLiterals } from '../lib/c/structs';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { constToId } from '../lib/names';

/** gAbilitiesInfo (src/data/abilities.h) -> abilities.json (solo las usadas). */
export const abilitiesExtractor: Extractor = {
  name: 'abilities',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source, state } = ctx;
    const text = source.readPreprocessed('src/data/abilities.h');
    const abilities: Ability[] = [];
    for (const { key, body } of designatedEntries(text, 'ABILITY_[A-Z0-9_]+')) {
      if (!state.requiredAbilities.has(key)) continue;
      const f = parseFields(body);
      abilities.push({
        id: constToId(key, 'ABILITY_') as Ability['id'],
        name: stringLiterals(f.get('name') ?? '""'),
        description: stringLiterals(f.get('description') ?? '""').replace(/\n/g, ' '),
      });
    }
    const warnings = [...state.requiredAbilities]
      .filter((a) => !abilities.some((x) => x.id === constToId(a, 'ABILITY_')))
      .map((a) => `Habilidad no encontrada: ${a}`);
    abilities.sort((a, b) => a.id.localeCompare(b.id));
    const out = join(ctx.dataDir, 'abilities.json');
    writeJson(out, abilities);
    return { name: 'abilities', outputs: [out], count: abilities.length, warnings };
  },
};
