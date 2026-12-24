import { changedDescriptions } from '../lib/descriptions';
import { join } from 'node:path';
import type { Ability, AbilityFlag } from '@pokejs/core';
import { designatedEntries, parseFields, stringLiterals } from '../lib/c/structs';
import type { Extractor, ExtractContext, ExtractReport } from '../lib/Extractor';
import { writeJson } from '../lib/io';
import { constToId } from '../lib/names';

const FLAGS: readonly AbilityFlag[] = ['cantBeCopied', 'cantBeSwapped', 'cantBeTraced', 'cantBeSuppressed', 'cantBeOverwritten', 'breakable', 'failsOnImposter'];
/** Las propiedades que tiene puestas una habilidad. */
const flagsOf = (f: Map<string, string>): AbilityFlag[] => FLAGS.filter((x) => /^(TRUE|1)$/.test((f.get(x) ?? '').trim()));

/** Las habilidades usadas (`required`, ABILITY_*) tal como quedan con la configuración de `source`. */
export const readAbilities = (source: ExtractContext['source'], required: ReadonlySet<string>): Ability[] => {
    const text = source.readPreprocessed('src/data/abilities.h');
    const changed = changedDescriptions(source, 'src/data/abilities.h', 'ABILITY_[A-Z0-9_]+');
    const abilities: Ability[] = [];
    for (const { key, body } of designatedEntries(text, 'ABILITY_[A-Z0-9_]+')) {
      if (!required.has(key)) continue;
      const f = parseFields(body);
      abilities.push({
        id: constToId(key, 'ABILITY_') as Ability['id'],
        name: stringLiterals(f.get('name') ?? '""'),
        description: stringLiterals(f.get('description') ?? '""').replace(/\n/g, ' '),
        ...(changed.has(key) ? { descriptionWith: changed.get(key)! } : {}),
        ...(flagsOf(f).length > 0 ? { flags: flagsOf(f) } : {}),
        ...(Number(f.get('aiRating') ?? 0) !== 0 ? { aiRating: Number(f.get('aiRating')) } : {}),
      });
    }
    return abilities.sort((a, b) => a.id.localeCompare(b.id));
};

/** gAbilitiesInfo (src/data/abilities.h) -> abilities.json (solo las usadas). */
export const abilitiesExtractor: Extractor = {
  name: 'abilities',
  async run(ctx: ExtractContext): Promise<ExtractReport> {
    const { source, state } = ctx;
    const abilities = readAbilities(source, state.requiredAbilities);
    const warnings = [...state.requiredAbilities]
      .filter((a) => !abilities.some((x) => x.id === constToId(a, 'ABILITY_')))
      .map((a) => `Habilidad no encontrada: ${a}`);
    const out = join(ctx.dataDir, 'abilities.json');
    writeJson(out, abilities);
    return { name: 'abilities', outputs: [out], count: abilities.length, warnings };
  },
};
