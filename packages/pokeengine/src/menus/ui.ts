import type { PadButton } from '../input/VirtualPad';
import Phaser from 'phaser';
import { appearanceSpeciesId, monSprites, hasText, registerTexts, text as tr, type BattleCatalog, type DemoScript, type GameApplication, type IAudioPort, type PokemonData, type Species } from '@pokejs/core';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import { GbaText, TEXT_COLORS, type GbaTextStyle } from '../gba/GbaText';
import { getFrameType } from '../gba/GbaWindow';
import type { DialogBox } from '../overworld/DialogBox';
import type { HelpButton, HelpSpot } from '../help/HelpDesk';
import type { ButtonQueue } from './ButtonQueue';

export { SCREEN_HEIGHT, SCREEN_WIDTH };

/** Capas de las pantallas de menú (por debajo del cuadro de diálogo). */
export const MENU_DEPTH = DEPTH.ui - 500;

/** Colores de las ventanas (marco tipo 1 del original). */
export const COLORS = {
  window: 0xf8f8f8,
  border: 0x4a5a8a,
  borderLight: 0x9ab0d8,
  text: '#383838',
  textShadow: '#d0d0c8',
  white: '#f8f8f8',
  dim: '#a0a0a0',
  cursor: '#383838',
  highlight: 0xf8b048,
} as const;

export const FONT = { fontFamily: 'monospace', fontSize: '10px', color: COLORS.text } as const;
export const SMALL = { fontFamily: 'monospace', fontSize: '8px', color: COLORS.text } as const;

/** Todo lo que necesita una pantalla de menú. */
export interface MenuContext {
  readonly scene: Phaser.Scene;
  readonly app: GameApplication;
  readonly catalog: BattleCatalog;
  readonly dialog: DialogBox;
  readonly input: ButtonQueue;
  /** Si el botón se mantiene pulsado (JOY_HELD), teclado o mando. */
  readonly held?: (button: PadButton) => boolean;
  readonly audio: IAudioPort | null;
  /** Ruta de un recurso dentro de assets/ (la escena ya tiene la URL base). */
  readonly asset: (path: string) => string;
  /** Carga lo que falte (imágenes, hojas) antes de dibujar. */
  load(enqueue: () => void): Promise<void>;
  /**
   * Deja que el mundo (scripts, evoluciones, movimientos de campo) se vea y reciba los
   * botones mientras corre `fn`; el menú se oculta y vuelve al terminar.
   * @param covered Con él, la pantalla se sigue viendo hasta que la tapa el combate que lanza `fn`, cuya transición sale sobre ella; entonces
   * se le llama, y al acabar el combate la pantalla vuelve a salir como esté.
   */
  inWorld<T>(fn: () => Promise<T>, covered?: () => void): Promise<T>;
  /** Enseña una pantalla que maneja otro, con su guion; quien mira la puede dejar con B. Devuelve si se ha visto entera. */
  demo(script: DemoScript, show: (ctx: MenuContext) => Promise<unknown>): Promise<boolean>;
  /** Mensaje en el cuadro del menú (espera A); con yesno devuelve la respuesta. */
  say(text: string, yesno?: boolean): Promise<boolean>;
  sound(id: 'select' | 'cancel' | 'open' | 'error' | 'save'): void;
  /**
   * Dice de qué sitio es la ayuda de L y R mientras dura la pantalla. Devuelve cómo quitarlo (al cerrarse el menú se quita solo).
   * @param place `null`, no se puede abrir; `undefined`, la de lo que haya debajo; una función, si va cambiando.
   * @param owns Los botones que usa la propia pantalla, que no la abren.
   */
  help(place: HelpSpot | (() => HelpSpot), owns?: (button: HelpButton) => boolean): () => void;
}

/**
 * Ventana con el marco del original (el tipo elegido en OPCIONES) en coordenadas de píxel: (x, y, w, h) es la caja
 * exterior, con el marco de 8 px dentro. Las pantallas nuevas usan GbaWindow en casillas, como el original.
 */
export const frame = (scene: Phaser.Scene, x: number, y: number, w: number, h: number, depth = MENU_DEPTH, fill: number = COLORS.window): Phaser.GameObjects.Container => {
  const c = scene.add.container(0, 0).setDepth(depth).setScrollFactor(0);
  c.add(scene.add.rectangle(x + 4, y + 4, w - 8, h - 8, fill).setOrigin(0));
  const key = `gba:frame:${getFrameType()}`;
  if (!scene.textures.exists(key)) return c;
  const texture = scene.textures.get(key);
  const part = (n: number): string => {
    if (!texture.has(`t${n}`)) texture.add(`t${n}`, 0, (n % 3) * 8, Math.floor(n / 3) * 8, 8, 8);
    return `t${n}`;
  };
  const piece = (n: number, px: number, py: number, pw: number, ph: number): void => {
    c.add(pw === 8 && ph === 8 ? scene.add.image(px, py, key, part(n)).setOrigin(0) : scene.add.tileSprite(px, py, pw, ph, key, part(n)).setOrigin(0));
  };
  const iw = Math.max(0, w - 16);
  const ih = Math.max(0, h - 16);
  piece(0, x, y, 8, 8);
  piece(1, x + 8, y, iw, 8);
  piece(2, x + w - 8, y, 8, 8);
  piece(3, x, y + 8, 8, ih);
  piece(5, x + w - 8, y + 8, 8, ih);
  piece(6, x, y + h - 8, 8, 8);
  piece(7, x + 8, y + h - 8, iw, 8);
  piece(8, x + w - 8, y + h - 8, 8, 8);
  return c;
};

/** Estilo de texto: el del original (fuente y colores) o uno de Phaser de antes (se traduce). */
export type UiTextStyle = GbaTextStyle | (Phaser.Types.GameObjects.Text.TextStyle & { readonly gba?: undefined });

/** Un color `#rrggbb` como número, o `null` si no lo es. */
const colorNumber = (c: unknown): number | null => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? Number.parseInt(c.slice(1), 16) : null);

/** Traduce un estilo de Phaser (fontSize, color) a la fuente y los colores del original. */
const toGbaStyle = (style: UiTextStyle): GbaTextStyle => {
  if ('font' in style && typeof style.font === 'string' && !('fontFamily' in style)) return style as GbaTextStyle;
  if ('colors' in style) return style as GbaTextStyle;
  const legacy = style as Phaser.Types.GameObjects.Text.TextStyle;
  const size = Number.parseInt(String(legacy.fontSize ?? '10'), 10);
  const fg = colorNumber(legacy.color);
  const light = fg !== null && ((fg >> 16) & 0xff) + ((fg >> 8) & 0xff) + (fg & 0xff) > 600;
  const colors = fg === null ? TEXT_COLORS.dark : light ? { fg, shadow: TEXT_COLORS.white.shadow } : fg === 0x383838 || fg === 0x1d1d2b ? TEXT_COLORS.dark : { fg, shadow: TEXT_COLORS.dark.shadow };
  const align = legacy.align === 'center' || legacy.align === 'right' ? legacy.align : 'left';
  return {
    font: size <= 8 ? 'small' : 'normal',
    colors,
    lineSpacing: Math.max(0, (legacy.lineSpacing ?? 0) - 3),
    wrapWidth: legacy.wordWrap?.width ?? 0,
    align,
  };
};

/** Texto con la fuente del original. */
export const text = (scene: Phaser.Scene, x: number, y: number, value: string, style: UiTextStyle = FONT, depth = MENU_DEPTH + 1): GbaText =>
  new GbaText(scene, x, y, value, toGbaStyle(style)).setDepth(depth).setScrollFactor(0);

/** Texto blanco con sombra (cabeceras sobre fondos de color). */
export const lightText = (scene: Phaser.Scene, x: number, y: number, value: string, size = 10, depth = MENU_DEPTH + 1): GbaText =>
  new GbaText(scene, x, y, value, { font: size <= 8 ? 'small' : 'normal', colors: TEXT_COLORS.white }).setDepth(depth).setScrollFactor(0);

/** Fondo a pantalla completa con un motivo de rombos (como los fondos de las pantallas del original). */
export const background = (scene: Phaser.Scene, base: number, stripe: number, depth = MENU_DEPTH - 1): Phaser.GameObjects.Graphics => {
  const g = scene.add.graphics().setDepth(depth).setScrollFactor(0);
  g.fillStyle(base).fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  g.fillStyle(stripe, 0.5);
  for (let y = 0; y < SCREEN_HEIGHT; y += 16) for (let x = (y / 16) % 2 === 0 ? 0 : 8; x < SCREEN_WIDTH; x += 16) g.fillRect(x, y, 8, 8);
  return g;
};

/** Barra de PS: verde, amarilla o roja según lo que queda. */
export const hpBar = (scene: Phaser.Scene, x: number, y: number, w: number, current: number, max: number, depth = MENU_DEPTH + 1): Phaser.GameObjects.Graphics => {
  const g = scene.add.graphics().setDepth(depth).setScrollFactor(0);
  const ratio = max > 0 ? Math.max(0, Math.min(1, current / max)) : 0;
  g.fillStyle(0x404040).fillRect(x, y, w + 2, 5);
  g.fillStyle(0xf8f8f8).fillRect(x + 1, y + 1, w, 3);
  g.fillStyle(ratio > 0.5 ? 0x58d080 : ratio > 0.2 ? 0xf8e038 : 0xf85838).fillRect(x + 1, y + 1, Math.round(w * ratio), 3);
  return g;
};

/** Cursor ▶ del original. */
export const cursor = (scene: Phaser.Scene, depth = MENU_DEPTH + 2): GbaText => text(scene, 0, 0, '▶', { ...FONT, fontSize: '9px' }, depth);

// ---------------------------------------------------------------- textos del original

let gameStringsLoaded = false;

/** Registra una vez los textos del original (strings-en.json) si el arranque no lo hizo ya. */
export const loadGameStrings = async (app: GameApplication): Promise<void> => {
  if (gameStringsLoaded || hasText('gText_Cancel')) return;
  gameStringsLoaded = true;
  registerTexts('en', await app.queries.strings().catch(() => ({})));
};

/** Texto por clave (los del original van por su símbolo, gText_X), con glifos y códigos ya resueltos. */
export const gameText = (key: string, fallback = ''): string => (hasText(key) ? tr(key) : fallback);

/** Nombre que se muestra: el mote, el de la especie, o "EGG" si es un huevo (gText_EggNickname). */
export const monName = (catalog: BattleCatalog, p: PokemonData): string =>
  p.isEgg ? gameText('gText_EggNickname', 'EGG') : p.nickname ?? catalog.species.get(p.speciesId)?.name ?? String(p.speciesId).toUpperCase();

/** El símbolo de su sexo; los huevos no lo enseñan. */
export const genderMark = (p: PokemonData): string => (p.isEgg ? '' : p.gender === 'male' ? '♂' : p.gender === 'female' ? '♀' : '');

export const STATUS_LABEL: Readonly<Record<string, string>> = new Proxy({} as Record<string, string>, {
  get: (_t, kind: string) => (kind === 'none' ? '' : tr(`battle.status_label.${kind}`)),
});

/** El tiempo de juego, en horas y minutos. */
export const formatPlayTime = (ms: number): string => {
  const minutes = Math.floor(ms / 60_000);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
};

/** "LittlerootTown_BrendansHouse_1F" -> "LITTLEROOT TOWN" (la ciudad o ruta, en mayúsculas). */
export const placeName = (mapId: string): string => (mapId.split('_')[0] ?? mapId).replace(/([a-z])([A-Z0-9])/g, '$1 $2').toUpperCase();

/** Destruye una lista de objetos de Phaser. */
export const destroyAll = (objects: readonly { destroy(): void }[]): void => {
  for (const o of objects) o.destroy();
};

/** Clave de textura de un recurso. */
export const textureKey = (path: string): string => `asset:${path}`;

/** Especie con la que se dibuja un Pokémon (Unown según su letra; el resto, la suya). */
export const lookSpecies = (catalog: BattleCatalog, p: PokemonData): Species | undefined => {
  const species = catalog.species.get(appearanceSpeciesId(catalog.species.get(p.speciesId), p.speciesId, p.personality)) ?? catalog.species.get(p.speciesId);
  // Un huevo se dibuja como huevo (graphics/pokemon/egg).
  if (species && !p.isEgg && p.gender === 'female' && species.sprites.female) return { ...species, sprites: monSprites(species, p) };
  if (species && p.isEgg) return { ...species, sprites: { ...species.sprites, front: EGG_SPRITES.front, frontShiny: EGG_SPRITES.front, frontFrames: 1, icon: EGG_SPRITES.icon } };
  return species;
};

/** Gráficos del huevo que exporta el pipeline. */
export const EGG_SPRITES = { front: 'pokemon/egg/front.png', icon: 'pokemon/egg/icon.png', hatch: 'pokemon/egg/hatch.png', shard: 'pokemon/egg/shard.png' } as const;

/** TryItemHoldFormChange: si el objeto le ha cambiado la forma, suena su grito. */
export const cryIfTransformed = (ctx: MenuContext, before: PokemonData | undefined): void => {
  const after = ctx.app.queries.player()?.party.find((p) => p.uid === before?.uid);
  if (before && after && after.speciesId !== before.speciesId) void ctx.audio?.playCry(String(after.speciesId));
};
