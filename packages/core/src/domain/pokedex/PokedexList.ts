import type { Species } from '../pokemon/Species';

/** Qué Pokédex se ve: la de la región o la nacional (dexMode). */
export type PokedexMode = 'regional' | 'national';
/** Órdenes de la lista (dexOrder), en el orden de sus opciones. */
export const POKEDEX_ORDERS = ['numerical', 'alphabetical', 'heaviest', 'lightest', 'tallest', 'smallest'] as const;
export type PokedexOrder = (typeof POKEDEX_ORDERS)[number];

/** Cómo se dejó la Pokédex (se guarda con la partida). */
export interface PokedexView {
  readonly mode: PokedexMode;
  readonly order: PokedexOrder;
}

/** Números nacionales por orden alfabético, y de menos a más peso y altura (los da el juego). */
export interface PokedexOrderTables {
  readonly alphabetical: readonly number[];
  readonly weight: readonly number[];
  readonly height: readonly number[];
}

/** Una línea de la lista: `species` es null si no hay ninguna con ese número. */
export interface PokedexEntry {
  readonly nationalDex: number;
  /** El número que se escribe (el de la región o el nacional). */
  readonly number: number;
  readonly species: Species | null;
  readonly seen: boolean;
  readonly owned: boolean;
}

export interface PokedexListing {
  readonly entries: readonly PokedexEntry[];
  /** Hasta dónde se puede bajar: en orden numérico, hasta el último visto (los siguientes salen sin nombre). */
  readonly count: number;
}

export interface PokedexListInput {
  readonly species: Iterable<Species>;
  readonly seen: ReadonlySet<string>;
  readonly caught: ReadonlySet<string>;
  readonly mode: PokedexMode;
  readonly order: PokedexOrder;
  readonly tables: PokedexOrderTables;
  /** P_SKIP_POKEDEX_GAPS (`pokedex.gaps`): qué huecos sin ver se enseñan. */
  readonly gaps?: 'all' | 'one' | 'around' | 'none';
}

/** ShouldSkipPokedexListEntry: ¿se salta ese hueco? */
const skipsGap = (all: readonly PokedexEntry[], i: number, gaps: NonNullable<PokedexListInput['gaps']>): boolean => {
  if (gaps === 'all' || all[i]?.seen) return false;
  const before = !!all[Math.max(0, i - 1)]?.seen;
  const after = !!all[Math.min(all.length - 1, i + 1)]?.seen;
  // Uno por grupo (el de detrás de uno visto), los de los dos lados o ninguno.
  return gaps === 'none' || (gaps === 'one' ? !before : !before && !after);
};

/**
 * CreatePokedexList (pokedex.c). Por número, la regional desde el primero y la nacional desde el primero visto; de la A a la
 * Z, solo los vistos; por peso o altura, solo los capturados.
 */
export const pokedexListing = ({ species, seen, caught, mode, order, tables, gaps = 'all' }: PokedexListInput): PokedexListing => {
  const base = [...species].filter((s) => !s.baseSpecies && s.nationalDex > 0);
  const byNational = new Map(base.map((s) => [s.nationalDex, s]));
  const numberOf = (s: Species): number => (mode === 'regional' ? s.regionalDex ?? 0 : s.nationalDex);
  const entry = (s: Species): PokedexEntry => ({ nationalDex: s.nationalDex, number: numberOf(s), species: s, seen: seen.has(s.id), owned: caught.has(s.id) });
  if (order === 'numerical') {
    const byNumber = new Map(base.filter((s) => numberOf(s) > 0).map((s) => [numberOf(s), s]));
    const last = Math.max(0, ...byNumber.keys());
    const all = Array.from({ length: last }, (_, i): PokedexEntry => {
      const s = byNumber.get(i + 1);
      return s ? entry(s) : { nationalDex: 0, number: i + 1, species: null, seen: false, owned: false };
    });
    const first = mode === 'regional' ? 0 : all.findIndex((e) => e.seen);
    const entries = first < 0 ? [] : all.filter((_, i) => i >= first && !skipsGap(all, i, gaps));
    return { entries, count: entries.reduce((n, e, i) => (e.seen ? i + 1 : n), 0) };
  }
  const [table, known, descending] = ({
    alphabetical: [tables.alphabetical, seen, false],
    heaviest: [tables.weight, caught, true],
    lightest: [tables.weight, caught, false],
    tallest: [tables.height, caught, true],
    smallest: [tables.height, caught, false],
  } as const)[order];
  const entries = (descending ? [...table].reverse() : table).flatMap((n) => {
    const s = byNational.get(n);
    return s && numberOf(s) > 0 && known.has(s.id) ? [entry(s)] : [];
  });
  return { entries, count: entries.length };
};

/** Lo elegido en la búsqueda (null: sin especificar). */
export interface PokedexQuery {
  /** Letras por las que puede empezar el nombre ("ABC"). */
  readonly letters: string | null;
  readonly color: string | null;
  /** Uno o dos tipos (null: ninguno). */
  readonly types: readonly [string | null, string | null];
}

/** DoPokedexSearch: de las vistas de la lista, las que cumplen todo; por tipo, solo las capturadas. */
export const searchPokedex = (listing: PokedexListing, query: PokedexQuery, colorOf: (nationalDex: number) => string | undefined): PokedexListing => {
  const types = [...new Set(query.types.filter((t): t is string => t !== null))];
  const pair = query.types[0] !== null && query.types[1] !== null;
  const entries = listing.entries.filter((e) => {
    const s = e.species;
    if (!s || !e.seen) return false;
    if (query.letters && !query.letters.toUpperCase().includes((s.name[0] ?? '').toUpperCase())) return false;
    if (query.color && colorOf(e.nationalDex) !== query.color) return false;
    if (types.length === 0) return true;
    if (!e.owned) return false;
    // Con dos tipos, los dos justos: el mismo dos veces es uno de un solo tipo (gSpeciesInfo lo guarda repetido).
    const own = s.types as readonly string[];
    return pair ? own.length === types.length && types.every((t) => own.includes(t)) : own.includes(types[0] ?? '');
  });
  return { entries, count: entries.length };
};
