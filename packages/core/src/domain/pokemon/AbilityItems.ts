import type { Species } from './Species';

/**
 * La habilidad que deja la Cápsula Habilidad (la otra de las dos normales; nada si solo tiene una o si lleva la oculta) o
 * el Parche Habilidad (la oculta, y de la oculta a la primera). Null si no haría nada (Task_AbilityCapsule, _AbilityPatch).
 */
export const otherAbility = (species: Pick<Species, 'abilities' | 'hiddenAbility'>, current: string, item: 'capsule' | 'patch'): string | null => {
  const [first, second] = species.abilities.map(String);
  const hidden = species.hiddenAbility ? String(species.hiddenAbility) : null;
  if (item === 'patch') {
    if (!hidden) return null;
    return current === hidden && current !== first && current !== second ? first ?? null : hidden === current ? null : hidden;
  }
  if (!first || !second || first === second) return null;
  if (current === first) return second;
  return current === second ? first : null;
};
