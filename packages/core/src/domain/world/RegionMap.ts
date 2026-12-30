/** Zona del mapa de la región (src/data/region_map/region_map_sections.json). */
export interface RegionMapSection {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Datos del mapa de la región que exporta el pipeline (data/region_map.json). */
export interface RegionMapData {
  /** Clave de texto del nombre de la región (título del mapa de pared; en Esmeralda, gText_Hoenn). */
  readonly title?: string;
  /** Imagen de fondo (240×160) y rejilla: la casilla (0,0) empieza en `origin` (en casillas de 8 px). */
  readonly image: string;
  readonly origin: { readonly x: number; readonly y: number };
  readonly cellSize: number;
  readonly sections: Readonly<Record<string, RegionMapSection>>;
  /** Zonas fuera de la rejilla que se muestran en otra (Bosque Petalia -> Ruta 104…). */
  readonly aliases: Readonly<Record<string, string>>;
  /**
   * Zonas con forma irregular: `xBreaks` = columna según la x del jugador en su
   * mapa (cuántos umbrales supera); `xZeroBelowFirstRow` = fuera de la primera fila, columna 0.
   */
  readonly irregular?: Readonly<Record<string, { readonly xBreaks?: readonly number[]; readonly xZeroBelowFirstRow?: boolean }>>;
  /** Los mapas de cada parte de la región que no salen en el principal (las Islas Sete): sus zonas y su imagen. */
  readonly areas?: readonly { readonly image: string; readonly title: string; readonly sections: readonly string[] }[];
  /** Icono del jugador según el género. */
  readonly playerIcons: { readonly male: string; readonly female: string };
}

/** Dónde está el jugador en el mapa de la región: zona y casilla de la rejilla. */
export interface RegionMapPosition {
  readonly section: RegionMapSection;
  readonly cellX: number;
  readonly cellY: number;
}

/** Último punto conocido al aire libre (los interiores se muestran donde está su entrada). */
export interface OutdoorLocation {
  readonly regionMapSection: string;
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly x: number;
  readonly y: number;
}

/**
 * Casilla del jugador en el mapa de la región (InitMapBasedOnPlayerLocation de
 * region_map.c): la posición dentro del mapa se escala al tamaño de la zona.
 */
export const regionMapPosition = (data: RegionMapData, where: OutdoorLocation): RegionMapPosition | null => {
  const id = data.aliases[where.regionMapSection] ?? where.regionMapSection;
  const section = data.sections[id];
  if (!section) return null;
  const scaleX = Math.max(1, Math.floor(where.mapWidth / section.width));
  const scaleY = Math.max(1, Math.floor(where.mapHeight / section.height));
  let x = Math.min(section.width - 1, Math.floor(where.x / scaleX));
  const y = Math.min(section.height - 1, Math.floor(where.y / scaleY));
  // Zonas con forma irregular (los datos dicen cuáles y cómo).
  const irregular = data.irregular?.[id];
  if (irregular?.xZeroBelowFirstRow && y !== 0) x = 0;
  if (irregular?.xBreaks) x = irregular.xBreaks.filter((limit) => where.x > limit).length;
  return { section, cellX: section.x + x, cellY: section.y + y };
};

/** GetRegionMapType: el mapa en el que sale esa zona, con solo sus zonas. */
export const regionMapFor = (data: RegionMapData, section: string | null): RegionMapData => {
  if (!data.areas) return data;
  const area = section === null ? undefined : data.areas.find((a) => a.sections.includes(data.aliases[section] ?? section));
  const elsewhere = new Set(data.areas.flatMap((a) => a.sections));
  const mine = (id: string): boolean => (area ? area.sections.includes(id) : !elsewhere.has(id));
  return { ...data, ...(area ? { image: area.image, title: area.title } : {}), sections: Object.fromEntries(Object.entries(data.sections).filter(([id]) => mine(id))) };
};

/** Todos los mapas de la región, cada uno con solo sus zonas: el principal y los de `areas`. */
export const regionMaps = (data: RegionMapData): RegionMapData[] => [
  regionMapFor(data, null), ...(data.areas ?? []).map((area) => regionMapFor(data, area.sections[0] ?? null)),
];

/**
 * Qué zona hay en cada casilla de la pantalla de un mapa (`columns`×`rows`, contando desde la casilla `from`); vacío donde no hay ninguna.
 * Si dos se pisan, manda la más pequeña.
 */
export const regionMapGrid = (data: RegionMapData, from: { readonly x: number; readonly y: number }, columns: number, rows: number): string[][] => {
  const zones = Object.values(data.sections).sort((a, b) => a.width * a.height - b.width * b.height);
  return Array.from({ length: rows }, (_, row) => Array.from({ length: columns }, (_u, column) => {
    // De la casilla de la pantalla a la de la rejilla del mapa.
    const [x, y] = [from.x + column - data.origin.x, from.y + row - data.origin.y];
    return zones.find((s) => x >= s.x && x < s.x + s.width && y >= s.y && y < s.y + s.height)?.id ?? '';
  }));
};

/** Tipos de mapa "al aire libre" (los demás se sitúan por su entrada). */
export const isOutdoorMapType = (mapType: string | undefined): boolean =>
  mapType === undefined || ['town', 'city', 'route', 'ocean_route', 'underwater'].includes(mapType);
