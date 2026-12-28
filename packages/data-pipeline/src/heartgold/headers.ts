import type { HeartGoldSource } from './source';

/** La cabecera de un mapa (`map_headers.h`): cada campo, tal como está escrito. */
export interface MapHeader {
  /** `MAP_NEW_BARK`. */
  readonly constant: string;
  readonly number: number;
  /** El nombre interno del cartucho (`T20`), con el que se llaman sus ficheros. */
  readonly code: string;
  readonly fields: Readonly<Record<string, string>>;
}

/** Las cabeceras de todos los mapas, por orden. */
export const readHeaders = (source: HeartGoldSource): MapHeader[] => {
  const lines = source.text('include/constants/maps.h').matchAll(/^#define (MAP_\w+)\s+(\d+)\s*\/\/ MAP_(\w+)/gm);
  const known = new Map([...lines].map((m) => [m[1] ?? '', { number: Number(m[2]), code: m[3] ?? '' }]));
  const out: MapHeader[] = [];
  for (const m of source.text('src/data/map_headers.h').matchAll(/\[(MAP_\w+)\] = \{([^}]*)\}/g)) {
    const entry = known.get(m[1] ?? '');
    if (!entry) continue;
    out.push({ constant: m[1] ?? '', ...entry, fields: Object.fromEntries([...(m[2] ?? '').matchAll(/\.(\w+)\s*=\s*([^,\n]+)/g)].map((f) => [f[1] ?? '', (f[2] ?? '').trim()])) });
  }
  return out;
};
