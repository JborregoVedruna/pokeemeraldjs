import Phaser from 'phaser';
import type { BattleCatalog, GameApplication, IAudioPort, PokemonData } from '@pokejs/core';
import { DEPTH, SCREEN_HEIGHT, SCREEN_WIDTH } from '../constants';
import type { DialogBox } from '../overworld/DialogBox';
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
  readonly audio: IAudioPort | null;
  /** Ruta de un recurso dentro de assets/ (la escena ya tiene la URL base). */
  readonly asset: (path: string) => string;
  /** Carga lo que falte (imágenes, hojas) antes de dibujar. */
  load(enqueue: () => void): Promise<void>;
  /**
   * Deja que el mundo (scripts, evoluciones, movimientos de campo) se vea y reciba los
   * botones mientras corre `fn`; el menú se oculta y vuelve al terminar.
   */
  inWorld<T>(fn: () => Promise<T>): Promise<T>;
  /** Mensaje en el cuadro del menú (espera A); con yesno devuelve la respuesta. */
  say(text: string, yesno?: boolean): Promise<boolean>;
  sound(id: 'select' | 'cancel' | 'open' | 'error' | 'save'): void;
}

/** Ventana con el marco del juego. */
export const frame = (scene: Phaser.Scene, x: number, y: number, w: number, h: number, depth = MENU_DEPTH, fill: number = COLORS.window): Phaser.GameObjects.Graphics => {
  const g = scene.add.graphics().setDepth(depth).setScrollFactor(0);
  g.fillStyle(COLORS.border).fillRoundedRect(x, y, w, h, 3);
  g.fillStyle(COLORS.borderLight).fillRoundedRect(x + 1, y + 1, w - 2, h - 2, 2);
  g.fillStyle(fill).fillRect(x + 3, y + 3, w - 6, h - 6);
  return g;
};

export const text = (scene: Phaser.Scene, x: number, y: number, value: string, style: Phaser.Types.GameObjects.Text.TextStyle = FONT, depth = MENU_DEPTH + 1): Phaser.GameObjects.Text =>
  scene.add.text(x, y, value, style).setDepth(depth).setScrollFactor(0);

/** Texto blanco con sombra (cabeceras sobre fondos de color). */
export const lightText = (scene: Phaser.Scene, x: number, y: number, value: string, size = 10, depth = MENU_DEPTH + 1): Phaser.GameObjects.Text =>
  text(scene, x, y, value, { fontFamily: 'monospace', fontSize: `${size}px`, color: COLORS.white, shadow: { offsetX: 1, offsetY: 1, color: '#404040', fill: true } }, depth);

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
export const cursor = (scene: Phaser.Scene, depth = MENU_DEPTH + 2): Phaser.GameObjects.Text => text(scene, 0, 0, '▶', { ...FONT, fontSize: '9px' }, depth);

export const monName = (catalog: BattleCatalog, p: PokemonData): string => p.nickname ?? catalog.species.get(p.speciesId)?.name.toUpperCase() ?? String(p.speciesId).toUpperCase();

export const genderMark = (p: PokemonData): string => (p.gender === 'male' ? '♂' : p.gender === 'female' ? '♀' : '');

export const STATUS_LABEL: Readonly<Record<string, string>> = {
  sleep: 'DOR', poison: 'ENV', toxic: 'ENV', burn: 'QUE', freeze: 'CON', frostbite: 'HEL', paralysis: 'PAR',
};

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
