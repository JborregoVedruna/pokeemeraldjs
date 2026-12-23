import type Phaser from 'phaser';
import { hasText, text as tr, type PlayerStateData, type PokedexEntry, type PokedexListing, type PokedexMode, type PokedexOrder, type PokedexOrderTables, type PokedexSummary, type Species } from '@pokejs/core';
import type { TextColors } from '../../gba/GbaText';
import { everyFrame } from '../screenFx';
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
  readonly areas: Readonly<Record<string, { readonly routes: readonly string[]; readonly spots: readonly string[] }>>;
  readonly landmarks: Readonly<Record<string, string>>;
  readonly layout: readonly (readonly string[])[];
  readonly glow: Readonly<Record<string, number>>;
}

export type DexScreen = 'area' | 'cry' | 'size' | 'cancel';

/** La Pokédex abierta (struct PokedexView). */
export interface DexView {
  readonly ctx: MenuContext;
  readonly data: DexData;
  readonly player: PlayerStateData;
  readonly seen: ReadonlySet<string>;
  readonly caught: ReadonlySet<string>;
  readonly summary: PokedexSummary;
  /** Con la nacional activada cambian los fondos, las cuentas y la búsqueda. */
  readonly national: boolean;
  mode: PokedexMode;
  order: PokedexOrder;
  selected: number;
  /** Giro de las Poké Balls (de 0 a 255 una vuelta). */
  rotation: number;
  screen: DexScreen;
  /** Se están viendo los resultados de una búsqueda. */
  results: boolean;
}

export const ROTATION_TOP = 64;
export const ROTATION_BOTTOM = ROTATION_TOP - 16;

/** Capas: por encima del fundido (FADE) queda lo que el original no apaga (el sprite elegido y la barra de pestañas). */
export const DEPTH = { back: MENU_DEPTH, mons: MENU_DEPTH + 1, text: MENU_DEPTH + 2, front: MENU_DEPTH + 3, over: MENU_DEPTH + 4, menu: MENU_DEPTH + 5, icons: MENU_DEPTH + 6, fade: MENU_DEPTH + 100, kept: MENU_DEPTH + 101 } as const;

export const look = (dex: Pick<DexView, 'results' | 'national'>): string => (dex.results ? 'results' : dex.national ? 'national' : 'hoenn');

/** Texto del juego que puede estar vacío en el original. */
export const optional = (key: string): string => (hasText(key) ? tr(key) : '');

const DATA_KEY = 'pokedex:data';

/** Imágenes de la Pokédex ya cargadas, sus datos y las huellas. */
export const loadDex = async (ctx: MenuContext, images: readonly string[]): Promise<DexData> => {
  const { scene } = ctx;
  await ctx.load(() => {
    if (!scene.cache.json.exists(DATA_KEY)) scene.load.json(DATA_KEY, ctx.asset('../data/pokedex_screen.json'));
    for (const n of images) if (!scene.textures.exists(`pokedex:${n}`)) scene.load.image(`pokedex:${n}`, ctx.asset(`pokedex/${n}.png`));
    if (!scene.textures.exists('pokedex:footprints')) scene.load.spritesheet('pokedex:footprints', ctx.asset('pokedex/footprints.png'), { frameWidth: 16, frameHeight: 16 });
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

export const frontPath = (s: Species, shiny = false): string => (shiny && s.sprites.frontShiny) || s.sprites.front;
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
  out(): Promise<void> {
    return this.run(1);
  }
  in(): Promise<void> {
    return this.run(0);
  }
  destroy(): void {
    this.rect.destroy();
  }
}

export const entryAt = (listing: PokedexListing, index: number): PokedexEntry | undefined => listing.entries[index];
