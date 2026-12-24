import type { SourceContext } from './SourceContext';

/** Las especies de FOREACH_SPECIES_IN_<región>_DEX_ORDER (pokedex.h), con las opcionales (<región>_DEX_IF(config, F(X))) según la configuración. */
const dexOrder = (source: SourceContext, region: 'HOENN' | 'KANTO'): string[] => {
  const { text, defines } = source.readWithDefines('include/constants/pokedex.h');
  const macro = `#define FOREACH_SPECIES_IN_${region}_DEX_ORDER(F)`;
  const start = text.indexOf(macro);
  if (start < 0) throw new Error(`No se encontró FOREACH_SPECIES_IN_${region}_DEX_ORDER`);
  // Las continuaciones de línea ya vienen unidas: toda la macro está en una sola línea.
  const body = text.slice(start + macro.length).split('\n')[0] ?? '';
  const newEvos = source.number(defines.get('P_NEW_EVOS_IN_REGIONAL_DEX') ?? '0', defines) !== 0;
  const order: string[] = [];
  for (const m of body.matchAll(/(?:HOENN|KANTO)_DEX_IF\(\s*(\w+)\s*,\s*F\((\w+)\)\s*\)|F\((\w+)\)/g)) {
    if (m[3]) order.push(m[3]);
    else if (newEvos && source.number(m[1] ?? '0', defines) !== 0) order.push(m[2] ?? '');
  }
  return order;
};

/** El orden de la Pokédex regional de este juego (nombres de especie sin SPECIES_): la de Kanto en Rojo Fuego y la de Hoenn en Esmeralda. */
export const regionalDexOrder = (source: SourceContext): string[] => dexOrder(source, source.version === 'firered' ? 'KANTO' : 'HOENN');

/** NATIONAL_DEX_COUNT según la configuración (la última especie de la Pokédex nacional). */
export const nationalDexCount = (source: SourceContext, nationalDex: ReadonlyMap<string, number>): number => {
  const { defines } = source.readWithDefines('include/constants/pokedex.h');
  const last = defines.get('NATIONAL_DEX_COUNT') ?? '';
  return nationalDex.get(last.trim()) ?? Math.max(...nationalDex.values());
};
