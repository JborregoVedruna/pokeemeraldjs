/** Lo que la Pokédex sabe de cada zona de HeartGold: qué Pokémon salen en ella y qué casillas del mapa ocupa. */
import type { RegionMapData, WorldMapData } from '@pokejs/core';

/** Una zona con sus Pokémon, como en `pokedex_screen.json`. */
export interface DexArea {
  readonly map: string;
  readonly section: string;
  /** Lo de fuera brilla en el mapa; lo de dentro se marca con un círculo. */
  readonly kind: 'routes' | 'spots';
  readonly species: readonly string[];
}

const OUTSIDE = new Set(['town', 'city', 'route', 'ocean_route']);

/** Qué Pokémon salvajes salen en cada mapa. */
export const dexAreas = (maps: readonly WorldMapData[]): DexArea[] => maps.flatMap((map) => {
  const species = [...new Set(map.encounters.flatMap((t) => t.slots.map((s) => String(s.speciesId))))];
  return species.length > 0 && map.regionMapSection ? [{ map: `MAP_${map.id}`, section: map.regionMapSection, kind: OUTSIDE.has(map.mapType ?? '') ? 'routes' as const : 'spots' as const, species }] : [];
});

const [COLUMNS, ROWS] = [28, 17];

/** Qué zona hay en cada casilla del mapa principal, desde la segunda columna, que es donde empieza la rejilla de la Pokédex. */
export const dexLayout = (region: RegionMapData): string[][] => {
  const elsewhere = new Set((region.areas ?? []).flatMap((a) => a.sections));
  const shown = Object.values(region.sections).filter((s) => !elsewhere.has(s.id)).sort((a, b) => a.width * a.height - b.width * b.height);
  return Array.from({ length: ROWS }, (_, y) => Array.from({ length: COLUMNS }, (_u, x) =>
    shown.find((s) => x + 1 >= s.x && x + 1 < s.x + s.width && y >= s.y && y < s.y + s.height)?.id ?? 'MAPSEC_NONE'));
};
