/** Lo que la Pokédex sabe de cada zona de HeartGold: qué Pokémon salen en ella. */
import type { WorldMapData } from '@pokejs/core';

/** Una zona con sus Pokémon, como en `pokedex_screen.json`. */
export interface DexArea {
  readonly map: string;
  readonly section: string;
  /** Lo de fuera brilla en el mapa; lo de dentro se marca con un círculo. */
  readonly kind: 'routes' | 'spots';
  /** La hora a la que salen, o `always` si es a todas y en ese mapa hay otros que no. */
  readonly time?: string;
  readonly species: readonly string[];
}

const OUTSIDE = new Set(['town', 'city', 'route', 'ocean_route']);

/** Las especies de unas tablas, sin repetir. */
const speciesOf = (tables: WorldMapData['encounters']): string[] => [...new Set(tables.flatMap((t) => t.slots.map((s) => String(s.speciesId))))];

/** Qué Pokémon salvajes salen en cada mapa: si alguna tabla es de una hora, una zona por hora y otra con lo que sale siempre. */
export const dexAreas = (maps: readonly WorldMapData[]): DexArea[] => maps.flatMap((map) => {
  const section = map.regionMapSection;
  if (!section) return [];
  const times = [...new Set(map.encounters.flatMap((t) => (t.time ? [t.time] : [])))];
  const area = (tables: WorldMapData['encounters'], time?: string): DexArea[] => {
    const species = speciesOf(tables);
    return species.length > 0 ? [{ map: `MAP_${map.id}`, section, kind: OUTSIDE.has(map.mapType ?? '') ? 'routes' : 'spots', ...(time ? { time } : {}), species }] : [];
  };
  if (times.length === 0) return area(map.encounters);
  return [...times.flatMap((time) => area(map.encounters.filter((t) => t.time === time), time)), ...area(map.encounters.filter((t) => !t.time), 'always')];
});
