import type { SourceVersion } from '../config';
import type { OriginalSource } from './OriginalSource';
import type { SourceContext } from './SourceContext';

/** Estado compartido entre extractores (qué especies/movimientos hacen falta). */
export interface PipelineState {
  /** Constantes SPECIES_* requeridas además de las del rango de Pokédex (p. ej. encuentros). */
  readonly requiredSpecies: Set<string>;
  readonly requiredMoves: Set<string>;
  readonly requiredAbilities: Set<string>;
  /** Etiquetas de script/texto que otros extractores necesitan en scripts.json (PC, televisión…). */
  readonly requiredLabels: Set<string>;
  /** Ids de especie finalmente exportados. */
  readonly exportedSpecies: Set<string>;
  /** Nombre de cada especie (SPECIES_* de su forma base), para el sistema de frases. */
  readonly speciesNames: Map<string, string>;
  /** Grito de cada especie exportada (id -> nombre del CRY_* en minúsculas): las formas comparten el de su base. */
  readonly speciesCries: Map<string, string>;
  /** Tamaños de la Pokédex (los calcula species, los usa gameConfig). */
  pokedex: { regionalSize: number; nationalSize: number; ratingMax: number } | null;
}

/** Lo que los extractores se van dejando unos a otros, vacío. */
export const createState = (): PipelineState => ({
  requiredSpecies: new Set(),
  requiredMoves: new Set(),
  requiredAbilities: new Set(),
  requiredLabels: new Set(),
  exportedSpecies: new Set(),
  speciesNames: new Map(),
  speciesCries: new Map(),
  pokedex: null,
});

export interface ExtractContext {
  readonly source: SourceContext;
  /** El decompilado del juego original, para lo que expansion no conserva de él (solo en Rojo Fuego). */
  readonly original: OriginalSource | null;
  /** Directorio de JSON de datos (lib/distribute.ts lo reparte luego). */
  readonly dataDir: string;
  /** Directorio de assets (lib/distribute.ts lo reparte luego). */
  readonly assetsDir: string;
  readonly state: PipelineState;
  readonly log: (message: string) => void;
}

export interface ExtractReport {
  readonly name: string;
  readonly outputs: readonly string[];
  readonly count: number;
  readonly warnings: readonly string[];
}

/**
 * Contrato de un extractor. Cada uno lee ficheros C/JSON del juego original
 * y escribe JSON con la forma de los tipos de @pokejs/core (Species, Move, WorldMapData...).
 * Se ejecutan en orden: los mapas declaran especies, las especies declaran movimientos.
 */
export interface Extractor {
  readonly name: string;
  /** Los juegos que lo usan (sin poner, todos). */
  readonly games?: readonly SourceVersion[];
  run(context: ExtractContext): Promise<ExtractReport>;
}
