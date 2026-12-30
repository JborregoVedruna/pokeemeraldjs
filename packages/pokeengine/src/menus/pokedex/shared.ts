import type Phaser from 'phaser';
import { hasText, text as tr, type GameConfig, type PlayerStateData, type PokedexEntry, type PokedexListing, type PokedexMode, type PokedexOrder, type PokedexOrderTables, type PokedexSummary, type Species, type TimeOfDay, feature } from '@pokejs/core';
import { TEXT_COLORS, type TextColors } from '../../gba/GbaText';
import { everyFrame } from '../screenFx';
import { dexSkin, pic, type DexSkin } from './dexLogic';
import { MENU_DEPTH, textureKey, type MenuContext } from '../ui';

/** Lo que exporta el pipeline (pokedex_screen.json). */
export interface DexData {
  readonly listText: TextColors;
  readonly searchText: TextColors;
  readonly footprint: number;
  /** Los ocho colores de la onda del grito, del centro (8) a los picos (15). */
  readonly waves: readonly number[];
  readonly orders: PokedexOrderTables;
  readonly colors: readonly string[];
  readonly species: Readonly<Record<string, { readonly color: string; readonly scale: number; readonly y: number; readonly trainerScale: number; readonly trainerY: number }>>;
  /** Lo que sale en cada mapa: `time`, su hora, o 'always' los que salen siempre; sin ella, la tabla de siempre. */
  readonly wild: readonly WildArea[];
  readonly landmarks: Readonly<Record<string, string>>;
  readonly layout: readonly (readonly string[])[];
  /** El ÁREA enseña los mapas de la región del juego, uno por parte, y no `area_map`. */
  readonly regionMaps?: boolean;
  readonly glow: Readonly<Record<string, number>>;
  /** Los colores de los textos al estilo HGSS, por tema y aspecto. */
  readonly hgss?: Readonly<Record<string, Readonly<Record<string, { readonly text: TextColors; readonly white: TextColors; readonly label: AreaLabel }>>>>;
  /** Los rótulos del ÁREA con el estilo de siempre. */
  readonly areaLabels: Readonly<Record<string, AreaLabel>>;
}

export interface AreaLabel {
  readonly fill: number;
  readonly shadow: number;
}

export interface WildArea {
  readonly map: string;
  readonly section: string;
  readonly kind: 'routes' | 'spots';
  readonly time?: string;
  /** Solo con ese valor en la variable (y entonces en vez de la de siempre): la Cueva Cambiante. */
  readonly set?: { readonly variable: string; readonly value: number };
  readonly species: readonly string[];
}

export type DexScreen = 'area' | 'cry' | 'size' | 'cancel';

export { dexSkin, pic, type DexSkin };

/** La Pokédex abierta (struct PokedexView). */
export interface DexView {
  readonly ctx: MenuContext;
  readonly data: DexData;
  readonly player: PlayerStateData;
  readonly seen: ReadonlySet<string>;
  readonly caught: ReadonlySet<string>;
  readonly summary: PokedexSummary;
  readonly config: GameConfig;
  readonly skin: DexSkin | null;
  /** Con la nacional activada cambian los fondos, las cuentas y la búsqueda. */
  readonly national: boolean;
  mode: PokedexMode;
  order: PokedexOrder;
  selected: number;
  /** Giro de las Poké Balls (de 0 a 255 una vuelta). */
  rotation: number;
  screen: DexScreen;
  /** La hora de la que se ven las zonas (gAreaTimeOfDay), si los encuentros cambian con ella. */
  areaTime: TimeOfDay;
  /** Qué mapa de la región se está viendo en el ÁREA, si hay varios; sin elegir, donde salga. */
  areaMap?: number;
  /** Se están viendo los resultados de una búsqueda. */
  results: boolean;
}

export const ROTATION_TOP = 64;
export const ROTATION_BOTTOM = ROTATION_TOP - 16;

/** Capas: por encima del fundido (FADE) queda lo que el original no apaga (el sprite elegido y la barra de pestañas). */
export const DEPTH = { back: MENU_DEPTH, mons: MENU_DEPTH + 1, text: MENU_DEPTH + 2, front: MENU_DEPTH + 3, over: MENU_DEPTH + 4, menu: MENU_DEPTH + 5, icons: MENU_DEPTH + 6, fade: MENU_DEPTH + 100, kept: MENU_DEPTH + 101 } as const;

/** Qué aspecto toca: resultados de la búsqueda, nacional o regional. */
export const look = (dex: Pick<DexView, 'results' | 'national'>): string => (dex.results ? 'results' : dex.national ? 'national' : 'regional');

/** Los colores de los textos: `text`, los normales; `white`, los de los títulos del estilo HGSS. */
export const dexColors = (dex: Pick<DexView, 'data' | 'skin' | 'results' | 'national'>, page: 'pages' | 'search' = 'pages'): { readonly text: TextColors; readonly white: TextColors } =>
  (dex.skin && dex.data.hgss?.[dex.skin.theme]?.[page === 'search' ? 'search' : look(dex)]) || { text: page === 'search' ? dex.data.searchText : dex.data.listText, white: TEXT_COLORS.white };

/** Texto del juego que puede estar vacío en el original. */
export const optional = (key: string): string => (hasText(key) ? tr(key) : '');

const DATA_KEY = 'pokedex:data';

/** Imágenes de la Pokédex ya cargadas, sus datos y las huellas. */
export const loadDex = async (ctx: MenuContext, images: readonly string[]): Promise<DexData> => {
  const { scene } = ctx;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/pokedex_screen.json'));
    for (const n of images) if (!scene.textures.exists(`pokedex:${n}`)) scene.load.image(`pokedex:${n}`, ctx.asset(`pokedex/${n}.png`));
    if (!scene.textures.exists('pokedex:footprints')) scene.load.spritesheet('pokedex:footprints', ctx.asset(feature(ctx.catalog, 'graphics.gbaFootprints') ? 'pokedex/footprints_gba.png' : 'pokedex/footprints.png'), { frameWidth: 16, frameHeight: 16 });
  });
  return scene.cache.json.get(DATA_KEY) as DexData;
};

/** El sprite de frente de cada especie (textura con su nombre): espera a que estén. */
export const loadFronts = (ctx: MenuContext, species: readonly Species[], shiny = false): Promise<void> =>
  ctx.load(() => {
    for (const s of species) {
      const path = frontPath(s, shiny);
      if (!ctx.scene.textures.exists(textureKey(path))) ctx.scene.load.spritesheet(textureKey(path), ctx.asset(path), { frameWidth: 64, frameHeight: 64 });
    }
  });

/** El fichero de su dibujo de frente, variocolor si se pide y lo hay. */
export const frontPath = (s: Species, shiny = false): string => (shiny && s.sprites.frontShiny) || s.sprites.front;
/** La clave de su dibujo de frente. */
export const frontKey = (s: Species, shiny = false): string => textureKey(frontPath(s, shiny));

/** Fundido a negro de una pantalla de la Pokédex: lo que esté en `DEPTH.kept` no se apaga. */
export class DexFade {
  private readonly rect: Phaser.GameObjects.Rectangle;
  constructor(private readonly scene: Phaser.Scene) {
    this.rect = scene.add.rectangle(0, 0, 240, 160, 0).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.fade).setAlpha(1);
  }
  /** BeginNormalPaletteFade sin retardo: 16 fotogramas. */
  private run(to: number): Promise<void> {
    const from = this.rect.alpha;
    return everyFrame(this.scene, (f) => {
      this.rect.setAlpha(from + ((to - from) * Math.min(16, f + 1)) / 16);
      return f >= 15;
    }).done;
  }
  /** Funde a negro. */
  out(): Promise<void> {
    return this.run(1);
  }
  /** Vuelve desde negro. */
  in(): Promise<void> {
    return this.run(0);
  }
  /** Quita el fundido. */
  destroy(): void {
    this.rect.destroy();
  }
}

/** La entrada de esa línea de la lista. */
export const entryAt = (listing: PokedexListing, index: number): PokedexEntry | undefined => listing.entries[index];
