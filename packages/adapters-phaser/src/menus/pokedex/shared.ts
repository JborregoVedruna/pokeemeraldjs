import type Phaser from 'phaser';
import { hasText, text as tr, type PlayerStateData, type PokedexEntry, type PokedexListing, type PokedexMode, type PokedexOrder, type PokedexOrderTables, type PokedexSummary, type Species } from '@pokejs/core';
import type { PadButton } from '../../input/VirtualPad';
import { GbaText, type GbaTextStyle, type TextColors } from '../../gba/GbaText';
import { everyFrame } from '../screenFx';
import { MENU_DEPTH, destroyAll, textureKey, type MenuContext } from '../ui';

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

/** gSineTable: seno de 256 pasos por vuelta, de -256 a 256. */
export const sine = (angle: number): number => Math.round(Math.sin((angle * Math.PI) / 128) * 256);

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

/** Los objetos de una pantalla de la Pokédex, que se destruyen juntos. */
export class Layer {
  private readonly objects: { destroy(): void }[] = [];
  constructor(readonly scene: Phaser.Scene) {}

  keep<T extends { destroy(): void }>(o: T): T {
    this.objects.push(o);
    return o;
  }
  /** Una imagen de la Pokédex, por su centro (los sprites) o por su esquina (los fondos: `origin` 0). */
  image(name: string, x: number, y: number, depth: number, origin = 0.5): Phaser.GameObjects.Image {
    return this.keep(this.scene.add.image(x, y, `pokedex:${name}`).setOrigin(origin).setDepth(depth).setScrollFactor(0));
  }
  text(value: string, x: number, y: number, style: GbaTextStyle, depth: number = DEPTH.text): GbaText {
    return this.keep(new GbaText(this.scene, x, y, value, style).setDepth(depth).setScrollFactor(0));
  }
  destroy(): void {
    destroyAll(this.objects);
    this.objects.length = 0;
  }
}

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

/** Los botones de una pantalla que se dibuja fotograma a fotograma: hay que llamar a `tick` en cada uno. */
export class Buttons {
  private readonly queued: PadButton[] = [];
  private pressed: PadButton | null = null;
  private readonly heldFor = new Map<PadButton, number>();
  private stopped = false;

  constructor(private readonly ctx: MenuContext) {
    void this.listen();
  }
  private async listen(): Promise<void> {
    while (!this.stopped) this.queued.push(await this.ctx.input.next());
  }
  tick(): void {
    this.pressed = this.queued.shift() ?? null;
    for (const b of ['up', 'down'] as const) this.heldFor.set(b, this.held(b) ? (this.heldFor.get(b) ?? 0) + 1 : 0);
  }
  /** JOY_NEW */
  new(...buttons: PadButton[]): boolean {
    return this.pressed !== null && buttons.includes(this.pressed);
  }
  /** JOY_HELD */
  held(button: PadButton): boolean {
    return this.pressed === button || (this.ctx.held?.(button) ?? false);
  }
  /** JOY_REPEAT: al pulsar y, tras 40 fotogramas, cada 5. */
  repeat(button: 'up' | 'down'): boolean {
    const n = this.heldFor.get(button) ?? 0;
    return this.new(button) || (n > 40 && (n - 41) % 5 === 0);
  }
  /** Olvida lo pulsado mientras no se atendía. */
  flush(): void {
    this.queued.length = 0;
    this.pressed = null;
  }
  stop(): void {
    this.stopped = true;
    this.ctx.input.cancel();
  }
}

/** Una pantalla fotograma a fotograma hasta que `step` devuelva algo. */
export const runFrames = async <T>(ctx: MenuContext, step: (buttons: Buttons, frame: number) => T | undefined): Promise<T> => {
  const buttons = new Buttons(ctx);
  let result: T | undefined;
  await everyFrame(ctx.scene, (f) => {
    buttons.tick();
    result = step(buttons, f);
    return result !== undefined;
  }).done;
  buttons.stop();
  return result as T;
};

export const entryAt = (listing: PokedexListing, index: number): PokedexEntry | undefined => listing.entries[index];
