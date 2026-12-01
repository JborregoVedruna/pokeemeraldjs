import type { SourceContext } from './SourceContext';

/**
 * Orden de la Pokédex regional (FOREACH_SPECIES_IN_HOENN_DEX_ORDER de pokedex.h):
 * nombres de especie (sin SPECIES_) en orden, con las entradas opcionales
 * (HOENN_DEX_IF(config, F(X))) según la configuración.
 */
export const hoennDexOrder = (source: SourceContext): string[] => {
  const { text, defines } = source.readWithDefines('include/constants/pokedex.h');
  const start = text.indexOf('#define FOREACH_SPECIES_IN_HOENN_DEX_ORDER(F)');
  if (start < 0) throw new Error('No se encontró FOREACH_SPECIES_IN_HOENN_DEX_ORDER');
  // Las continuaciones de línea ya vienen unidas: toda la macro está en una sola línea.
  const body = text.slice(start + '#define FOREACH_SPECIES_IN_HOENN_DEX_ORDER(F)'.length).split('\n')[0] ?? '';
  const newEvos = source.number(defines.get('P_NEW_EVOS_IN_REGIONAL_DEX') ?? '0', defines) !== 0;
  const order: string[] = [];
  for (const m of body.matchAll(/HOENN_DEX_IF\(\s*(\w+)\s*,\s*F\((\w+)\)\s*\)|F\((\w+)\)/g)) {
    if (m[3]) order.push(m[3]);
    else if (newEvos && source.number(m[1] ?? '0', defines) !== 0) order.push(m[2] ?? '');
  }
  return order;
};

/** NATIONAL_DEX_COUNT según la configuración (la última especie de la Pokédex nacional). */
export const nationalDexCount = (source: SourceContext, nationalDex: ReadonlyMap<string, number>): number => {
  const { defines } = source.readWithDefines('include/constants/pokedex.h');
  const last = defines.get('NATIONAL_DEX_COUNT') ?? '';
  return nationalDex.get(last.trim()) ?? Math.max(...nationalDex.values());
};
