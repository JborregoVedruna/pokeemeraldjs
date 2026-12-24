import type { FeatureId } from '@pokejs/core';
import { designatedEntries, parseFields, stringLiterals } from './c/structs';
import type { ExtractContext } from './Extractor';

/** Las funciones que cambian descripciones y el valor de su `#define` al encenderlas. */
const DESCRIBING: readonly (readonly [FeatureId, string, string])[] = [
  ['battle.frostbite', 'B_USE_FROSTBITE', 'TRUE'],
];

/** La descripción de cada entrada de un fichero (movimientos, habilidades, objetos) con cada función encendida, si cambia. */
export const changedDescriptions = (source: ExtractContext['source'], file: string, keys: string): ReadonlyMap<string, { readonly feature: FeatureId; readonly description: string }[]> => {
  const read = (extra: Record<string, string> = {}): Map<string, string> =>
    new Map(designatedEntries(source.readPreprocessed(file, extra), keys).map((e) => [e.key, stringLiterals(parseFields(e.body).get('description') ?? '""').replace(/\n/g, ' ')]));
  const base = read();
  const out = new Map<string, { readonly feature: FeatureId; readonly description: string }[]>();
  for (const [feature, define, value] of DESCRIBING) {
    for (const [key, description] of read({ [define]: value })) {
      if (description && description !== base.get(key)) out.set(key, [...(out.get(key) ?? []), { feature, description }]);
    }
  }
  return out;
};
