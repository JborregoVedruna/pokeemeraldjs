import type Phaser from 'phaser';
import type { Direction } from '@pokejs/core';

/**
 * Sprites de personaje originales generados por código (sin assets externos).
 * Hoja de 3 frames x 4 direcciones; cada frame mide 16x20.
 *   frame = fila(dirección) * 3 + columna(0 = quieto, 1 = pie izq., 2 = pie der.)
 */
export const CHARACTER_FRAME = { width: 16, height: 20 } as const;
const DIRECTION_ROW: Readonly<Record<Direction, number>> = { down: 0, up: 1, left: 2, right: 3 };

/** El fotograma de un personaje que mira hacia allí: quieto (0) o en uno de sus dos pasos. */
export const characterFrame = (direction: Direction, step: 0 | 1 | 2 = 0): number => DIRECTION_ROW[direction] * 3 + step;

export interface CharacterPalette {
  readonly hat: string;
  readonly hatBand: string;
  readonly skin: string;
  readonly hair: string;
  readonly jacket: string;
  readonly jacketShade: string;
  readonly trousers: string;
  readonly shoes: string;
  readonly outline: string;
}

export const PLAYER_PALETTE: CharacterPalette = {
  hat: '#2a9d8f', hatBand: '#f4d35e', skin: '#f2c9a0', hair: '#4a2f27',
  jacket: '#e76f51', jacketShade: '#b5523b', trousers: '#264653', shoes: '#1b1b1b', outline: '#1d1d2b',
};

export const NPC_PALETTES: readonly CharacterPalette[] = [
  { hat: '#6c757d', hatBand: '#adb5bd', skin: '#e9c4a0', hair: '#2b2b2b', jacket: '#4361ee', jacketShade: '#2f47b0', trousers: '#3a3a3a', shoes: '#111', outline: '#1d1d2b' },
  { hat: '#9d4edd', hatBand: '#e0aaff', skin: '#d9a57c', hair: '#7a4b2a', jacket: '#80b918', jacketShade: '#5a8411', trousers: '#5c4033', shoes: '#111', outline: '#1d1d2b' },
  { hat: '#e85d04', hatBand: '#ffba08', skin: '#f6d1b0', hair: '#c9a227', jacket: '#00a6a6', jacketShade: '#007a7a', trousers: '#33415c', shoes: '#111', outline: '#1d1d2b' },
];

/** Dibuja un frame en el contexto 2D (origen arriba a la izquierda del frame). */
const drawFrame = (ctx: CanvasRenderingContext2D, ox: number, oy: number, dir: Direction, step: 0 | 1 | 2, p: CharacterPalette): void => {
  const px = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(ox + x, oy + y, w, h);
  };
  // Sombra
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(ox + 3, oy + 18, 10, 2);

  // Piernas (alternan al andar)
  const liftL = step === 1 ? 1 : 0;
  const liftR = step === 2 ? 1 : 0;
  if (dir === 'left' || dir === 'right') {
    px(5, 14 - liftL, 3, 4, p.trousers);
    px(8, 14 - liftR, 3, 4, p.trousers);
    px(dir === 'left' ? 4 : 6, 17 - liftL, 4, 1, p.shoes);
    px(dir === 'left' ? 7 : 9, 17 - liftR, 4, 1, p.shoes);
  } else {
    px(4, 14 - liftL, 3, 4, p.trousers);
    px(9, 14 - liftR, 3, 4, p.trousers);
    px(4, 17 - liftL, 3, 1, p.shoes);
    px(9, 17 - liftR, 3, 1, p.shoes);
  }

  // Cuerpo (chaqueta) y brazos
  px(3, 9, 10, 6, p.outline);
  px(4, 9, 8, 5, p.jacket);
  px(4, 13, 8, 1, p.jacketShade);
  const swing = step === 0 ? 0 : step === 1 ? 1 : -1;
  if (dir === 'down' || dir === 'up') {
    px(2, 10 + Math.max(0, swing), 2, 4, p.jacketShade);
    px(12, 10 + Math.max(0, -swing), 2, 4, p.jacketShade);
  } else {
    px(dir === 'left' ? 7 + swing : 7 - swing, 10, 3, 4, p.jacketShade);
  }

  // Cabeza
  px(3, 2, 10, 8, p.outline);
  px(4, 3, 8, 6, p.skin);
  // Gorro con visera según dirección
  px(3, 1, 10, 3, p.hat);
  px(3, 3, 10, 1, p.hatBand);
  if (dir === 'down') px(4, 4, 8, 1, p.hat);
  if (dir === 'left') px(1, 3, 4, 1, p.hat);
  if (dir === 'right') px(11, 3, 4, 1, p.hat);

  switch (dir) {
    case 'down':
      px(5, 6, 1, 2, p.outline);
      px(10, 6, 1, 2, p.outline);
      break;
    case 'up':
      px(4, 4, 8, 5, p.hair);
      break;
    case 'left':
      px(5, 6, 1, 2, p.outline);
      px(9, 4, 3, 5, p.hair);
      break;
    case 'right':
      px(10, 6, 1, 2, p.outline);
      px(4, 4, 3, 5, p.hair);
      break;
  }
};

/** Crea (una vez) la hoja de sprites de un personaje y registra sus frames. */
export const ensureCharacterTexture = (scene: Phaser.Scene, key: string, palette: CharacterPalette): void => {
  if (scene.textures.exists(key)) return;
  const { width, height } = CHARACTER_FRAME;
  const canvas = scene.textures.createCanvas(key, width * 3, height * 4);
  if (!canvas) return;
  const ctx = canvas.getContext();
  const dirs: Direction[] = ['down', 'up', 'left', 'right'];
  dirs.forEach((dir, row) => {
    ([0, 1, 2] as const).forEach((step) => drawFrame(ctx, step * width, row * height, dir, step, palette));
  });
  canvas.refresh();
  dirs.forEach((dir) => {
    ([0, 1, 2] as const).forEach((step) => {
      canvas.add(characterFrame(dir, step), 0, step * width, DIRECTION_ROW[dir] * height, width, height);
    });
  });
};

/** Objeto del suelo: un orbe dorado genérico. */
/** Tabla de Surf: óvalo azul bajo los pies del jugador. */
export const ensureSurfBlobTexture = (scene: Phaser.Scene, key: string): void => {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0x1d1d2b, 1).fillEllipse(11, 6, 22, 11);
  g.fillStyle(0x5aa9e6, 1).fillEllipse(11, 6, 20, 9);
  g.fillStyle(0xbde0fe, 1).fillEllipse(8, 4, 8, 3);
  g.generateTexture(key, 22, 12);
  g.destroy();
};

/** Dibuja una bola de objeto por si el juego no trae la suya. */
export const ensureItemTexture = (scene: Phaser.Scene, key: string): void => {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0x000000, 0.25).fillEllipse(8, 14, 10, 3);
  g.fillStyle(0x1d1d2b, 1).fillCircle(8, 8, 5);
  g.fillStyle(0xf4d35e, 1).fillCircle(8, 8, 4);
  g.fillStyle(0xfff3b0, 1).fillCircle(6, 6, 1.5);
  g.generateTexture(key, 16, 16);
  g.destroy();
};

/** Bici (dibujo propio): dos ruedas y el cuadro; tono según la bici (Carrera roja, Acrobática verde). */
export const ensureBikeTexture = (scene: Phaser.Scene, key: string, color: number): void => {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.lineStyle(2, 0x1d1d2b, 1).strokeCircle(4, 6, 3).strokeCircle(14, 6, 3);
  g.lineStyle(2, color, 1).lineBetween(4, 6, 9, 2).lineBetween(9, 2, 14, 6).lineBetween(4, 6, 14, 6);
  g.generateTexture(key, 18, 10);
  g.destroy();
};
