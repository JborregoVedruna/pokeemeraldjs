import { describe, expect, it } from 'vitest';
import { IMAGE_EFFECT, applyImageEffect, paintPicture, quantizeImage, rgb555ToRgb, rgbToRgb555 } from '../src';

/** Los filtros de los cuadros de los concursos (image_processing_effects.c), uno a uno. */
const ALPHA = 1 << 15;
const rgb = (r: number, g: number, b: number): number => (b << 10) | (g << 5) | r;
const at = (x: number, y: number): number => y * 64 + x;
/** Un cuadrado de 20×20 en el centro de un lienzo transparente. */
const square = (color: number): Uint16Array => {
  const px = new Uint16Array(64 * 64).fill(ALPHA);
  for (let y = 22; y < 42; y++) for (let x = 22; x < 42; x++) px[at(x, y)] = color;
  return px;
};
const apply = (px: Uint16Array, effect: number, personality = 0, points: [number, number, number][] = []): Uint16Array => (applyImageEffect(px, effect, personality, points), px);

describe('los filtros', () => {
  it('ninguno pinta en lo transparente (salvo el brillo, que borra los bordes)', () => {
    for (const effect of Object.values(IMAGE_EFFECT)) {
      const px = apply(square(rgb(20, 10, 5)), effect);
      expect([effect, px[at(0, 0)], px[at(30, 10)]]).toEqual([effect, ALPHA, ALPHA]);
      expect(px[at(32, 32)]! & ALPHA).toBe(0);
    }
    expect(apply(square(5), 99)).toEqual(square(5));
  });

  it('el contorno es negro y lo de dentro no cambia', () => {
    const px = apply(square(rgb(20, 10, 5)), IMAGE_EFFECT.OUTLINE);
    expect([px[at(22, 30)], px[at(41, 30)], px[at(30, 22)], px[at(30, 41)], px[at(30, 30)]]).toEqual([0, 0, 0, 0, rgb(20, 10, 5)]);
  });

  it.each([[0, rgb(0, 21, 21)], [1, rgb(21, 21, 0)], [2, rgb(21, 0, 21)], [3, rgb(23, 0, 0)], [4, rgb(0, 0, 23)], [5, rgb(0, 23, 0)], [11, rgb(0, 22, 0)]])('la personalidad %i colorea lo oscuro', (personality, color) => {
    expect(apply(square(rgb(3, 3, 3)), IMAGE_EFFECT.OUTLINE_COLORED, personality)[at(30, 30)]).toBe(color);
  });

  it('en blanco y negro: lo claro y lo oscuro se separan', () => {
    for (const effect of [IMAGE_EFFECT.INVERT_BLACK_WHITE, IMAGE_EFFECT.THICK_BLACK_WHITE]) {
      expect(apply(square(rgb(28, 28, 28)), effect)[at(32, 32)]).toBe(0x7fff);
      expect(apply(square(rgb(3, 3, 3)), effect)[at(32, 32)]).toBe(0);
    }
  });

  it('los grises tienen los tres colores iguales y el gris claro aclara', () => {
    const light = apply(square(rgb(20, 10, 5)), IMAGE_EFFECT.GRAYSCALE_LIGHT)[at(32, 32)]!;
    const gray = (20 * 76 + 10 * 151 + 5 * 29) >> 8;
    expect(light).toBe(rgb(gray + 3, gray + 3, gray + 3));
    const [r, g, b] = rgb555ToRgb(apply(square(rgb(28, 28, 28)), IMAGE_EFFECT.CHARCOAL)[at(32, 32)]!);
    expect([g, b]).toEqual([r, r]);
  });

  it('los desenfoques oscurecen solo donde cambia el color', () => {
    const half = (across: boolean): Uint16Array => {
      const px = square(rgb(10, 10, 10));
      for (let y = 22; y < 42; y++) for (let x = 22; x < 42; x++) if ((across ? x : y) >= 32) px[at(x, y)] = rgb(20, 4, 2);
      return px;
    };
    const right = apply(half(true), IMAGE_EFFECT.BLUR_RIGHT);
    expect(right[at(33, 30)]).not.toBe(rgb(10, 10, 10));
    // La diferencia mayor es 10: cada canal × 26/31.
    expect(right[at(32, 30)]).toBe(rgb(16, 3, 1));
    expect(right[at(30, 30)]).toBe(rgb(10, 10, 10));
    const down = apply(half(false), IMAGE_EFFECT.BLUR_DOWN);
    expect([down[at(30, 32)], down[at(30, 30)]]).toEqual([rgb(16, 3, 1), rgb(10, 10, 10)]);
    // Lo casi blanco no se toca.
    const white = half(true);
    for (let y = 22; y < 42; y++) white[at(32, y)] = rgb(30, 30, 30);
    expect(apply(white, IMAGE_EFFECT.BLUR_RIGHT)[at(32, 30)]).toBe(rgb(30, 30, 30));
    const soft = apply(half(false), IMAGE_EFFECT.BLUR);
    expect([soft[at(30, 26)], soft[at(30, 32)] === rgb(20, 4, 2)]).toEqual([rgb(10, 10, 10), true]);
    // El color que más cambia puede ser cualquiera de los tres.
    for (const [a, b] of [[rgb(5, 20, 5), rgb(5, 5, 5)], [rgb(5, 5, 20), rgb(5, 5, 5)], [rgb(5, 20, 12), rgb(5, 5, 5)], [rgb(12, 5, 20), rgb(5, 5, 5)]] as const) {
      const px = square(a);
      for (let y = 22; y < 42; y++) for (let x = 32; x < 42; x++) px[at(x, y)] = b;
      expect(apply(px, IMAGE_EFFECT.BLUR_RIGHT)[at(32, 30)]).toBe(rgb(3, 3, 3) + 0 * a);
    }
  });

  it('el puntillismo sube o baja un color en diagonal, sin salirse', () => {
    const base = rgb(15, 15, 15);
    // delta << 3 | tipo << 1 | abajo-izquierda.
    const dark = (delta: number): Uint16Array => apply(square(base), IMAGE_EFFECT.POINTILLISM, 0, [[30, 30, delta << 3]]);
    expect(dark(3)[at(30, 30)]).toBe(rgb(12, 15, 15));
    expect(dark(4)[at(30, 30)]).toBe(rgb(15, 11, 15));
    expect(dark(5)[at(30, 30)]).toBe(rgb(15, 15, 10));
    expect(dark(3)[at(29, 31)]).toBe(rgb(13, 15, 15));
    const light = apply(square(base), IMAGE_EFFECT.POINTILLISM, 0, [[30, 30, (3 << 3) | (2 << 1) | 1]]);
    // "Abajo a la izquierda" usa siempre la misma casilla de al lado.
    expect([light[at(30, 30)], light[at(31, 29)]]).toEqual([rgb(18, 18, 18), rgb(18, 18, 18)]);
    const full = new Uint16Array(64 * 64).fill(rgb(1, 1, 1));
    expect(apply(full, IMAGE_EFFECT.POINTILLISM, 0, [[0, 0, 6 << 3], [0, 63, 3 << 3]])[at(0, 0)]).toBe(rgb(1, 1, 1));
  });
});

describe('la paleta', () => {
  const quantize = (color: number, effect: Parameters<typeof quantizeImage>[1]): number => {
    const { indices, palette } = quantizeImage(square(color), effect);
    expect(indices[0]).toBe(0);
    return palette[indices[at(30, 30)]!]!;
  };

  it('cada color va al primario que más se le parece', () => {
    const near: [number, number][] = [
      [rgb(5, 5, 5), rgb(6, 6, 6)], [rgb(25, 25, 25), rgb(29, 29, 29)], [rgb(15, 15, 15), rgb(11, 11, 11)],
      [rgb(25, 25, 16), rgb(29, 29, 29)], [rgb(25, 25, 5), rgb(29, 29, 6)], [rgb(25, 16, 25), rgb(29, 29, 29)], [rgb(25, 5, 25), rgb(29, 6, 29)],
      [rgb(16, 25, 25), rgb(29, 29, 29)], [rgb(5, 25, 25), rgb(6, 29, 29)],
      [rgb(25, 13, 15), rgb(29, 6, 29)], [rgb(25, 15, 13), rgb(29, 29, 6)], [rgb(25, 15, 5), rgb(29, 11, 6)], [rgb(25, 5, 15), rgb(29, 6, 11)], [rgb(25, 5, 5), rgb(29, 6, 6)],
      [rgb(13, 25, 15), rgb(6, 29, 29)], [rgb(15, 25, 13), rgb(29, 29, 6)], [rgb(15, 25, 5), rgb(11, 29, 6)], [rgb(5, 25, 15), rgb(6, 29, 11)], [rgb(5, 25, 5), rgb(6, 29, 6)],
      [rgb(13, 15, 25), rgb(6, 29, 29)], [rgb(15, 13, 25), rgb(29, 6, 29)], [rgb(5, 15, 25), rgb(6, 11, 29)], [rgb(5, 5, 25), rgb(11, 6, 29)],
    ];
    expect(near.map(([c]) => quantize(c, 'primary_colors'))).toEqual(near.map(([, p]) => p));
  });

  it('en grises y en blanco y negro', () => {
    expect(quantize(rgb(10, 20, 30), 'grayscale')).toBe(rgb(20, 20, 20));
    expect(quantize(rgb(10, 20, 30), 'grayscale_small')).toBe(rgb(20, 20, 20));
    expect(quantize(rgb(0, 1, 0), 'grayscale_small')).toBe(0);
    expect([quantize(rgb(5, 5, 5), 'black_white'), quantize(rgb(25, 5, 5), 'black_white')]).toEqual([0, 0x7fff]);
  });

  it('si no caben más colores, los que sobran quedan en gris', () => {
    const px = new Uint16Array(64 * 64);
    px.forEach((_, i) => (px[i] = rgb(i & 31, (i >> 2) & 31, (i >> 5) & 31)));
    const limited = quantizeImage(px, 'standard_limited');
    expect(Math.max(...limited.indices)).toBe(0xdf);
    expect(limited.palette[0xdf]).toBe(rgb(15, 15, 15));
    expect(Math.max(...quantizeImage(px, 'standard').indices)).toBe(0xff);
  });

  it('pintar un cuadro: gris para los grises y colores para los demás; y la vuelta al color de pantalla', () => {
    expect(paintPicture(square(rgb(20, 10, 5)), IMAGE_EFFECT.GRAYSCALE_LIGHT, 0, []).palette[32]).toBe(rgb(31, 31, 31));
    expect(paintPicture(square(rgb(20, 10, 5)), IMAGE_EFFECT.SHIMMER, 0, []).palette[0xdf]).toBe(rgb(15, 15, 15));
    expect(rgbToRgb555(...rgb555ToRgb(rgb(20, 10, 5)), 255)).toBe(rgb(20, 10, 5));
    expect(rgbToRgb555(1, 1, 1, 0)).toBe(ALPHA);
  });
});
