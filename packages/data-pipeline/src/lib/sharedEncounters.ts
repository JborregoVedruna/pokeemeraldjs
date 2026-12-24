/** Un hueco de wild_encounters.json. */
export interface RawSlot {
  readonly min_level: number;
  readonly max_level: number;
  readonly species: string;
}
/** Una zona de wild_encounters.json: su mapa, su nombre y, por cada clase de encuentro, sus huecos. */
export type RawZone = { readonly map?: string } & Readonly<Record<string, { readonly encounter_rate: number; readonly mons: readonly RawSlot[] } | string | undefined>>;

/** ¿Es la zona de esa versión? (`sRoute1_FireRed`). */
export const isOfVersion = (zone: RawZone, version: string): boolean => String(zone['base_label'] ?? '').endsWith(`_${version}`);

/** Las especies que salen en alguna zona. */
const speciesOf = (zones: readonly RawZone[]): Set<string> => new Set(zones.flatMap((zone) => Object.values(zone).flatMap((v) => (v && typeof v === 'object' ? v.mons.map((m) => m.species) : []))));

/** Las especies salvajes que solo salen en `other`, y no en ninguna zona de `own`. */
export const exclusiveSpecies = (zones: readonly RawZone[], own: string, other: string): ReadonlySet<string> => {
  const mine = speciesOf(zones.filter((z) => isOfVersion(z, own)));
  return new Set([...speciesOf(zones.filter((z) => isOfVersion(z, other)))].filter((s) => !mine.has(s)));
};

/** Un hueco con su peso en el sorteo. */
export interface WeightedSlot extends RawSlot {
  readonly weight: number;
}

/**
 * Los huecos de una zona, con los exclusivos de la otra versión metidos en su sitio: donde allí sale uno que aquí no sale nunca, se
 * reparten el hueco al 50 %. Lo demás no cambia de probabilidad.
 * @param indices Los huecos que se miran (los de una caña, o todos).
 * @param weights El peso de cada hueco del original.
 */
export const shareSlots = (own: readonly RawSlot[], other: readonly RawSlot[], exclusive: ReadonlySet<string>, indices: readonly number[], weights: readonly number[]): WeightedSlot[] => {
  const guest = (i: number): RawSlot | undefined => (other[i] && exclusive.has(other[i].species) ? other[i] : undefined);
  // Con algún hueco repartido, todos los pesos van al doble: así las mitades siguen siendo enteras.
  const scale = indices.some((i) => guest(i)) ? 2 : 1;
  return indices.flatMap((i): WeightedSlot[] => {
    const slot = own[i];
    if (!slot) return [];
    const weight = weights[i] ?? 0;
    const shared = guest(i);
    return shared ? [{ ...slot, weight }, { ...shared, weight }] : [{ ...slot, weight: weight * scale }];
  });
};
