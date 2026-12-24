/**
 * Filtros de imagen de los cuadros (image_processing_effects.c): trabajan sobre un lienzo de 64×64 colores RGB555
 * con el bit 15 como transparencia (RGB_ALPHA) y después lo cuantizan a una paleta. Se reproducen tal cual, con sus
 * rarezas (el remolino de Brillo pasa dos veces por la misma columna, el puntillismo "abajo-izquierda" usa siempre
 * columna+1/fila-1, el caso INVERT_BLACK_WHITE sigue en INVERT…).
 */

export const IMAGE_EFFECT = {
  POINTILLISM: 2,
  GRAYSCALE_LIGHT: 6,
  BLUR: 8,
  OUTLINE_COLORED: 9,
  INVERT_BLACK_WHITE: 10,
  THICK_BLACK_WHITE: 11,
  SHIMMER: 13,
  OUTLINE: 30,
  INVERT: 31,
  BLUR_RIGHT: 32,
  BLUR_DOWN: 33,
  CHARCOAL: 36,
} as const;

export type QuantizeEffect = 'standard' | 'standard_limited' | 'primary_colors' | 'grayscale' | 'grayscale_small' | 'black_white';

const SIZE = 64;
const ALPHA = 1 << 15;
const BLACK = 0;
const WHITE = 0x7fff;
/** El rojo de un color de 15 bits. */
const R = (c: number): number => c & 0x1f;
/** El verde de un color de 15 bits. */
const G = (c: number): number => (c >> 5) & 0x1f;
/** El azul de un color de 15 bits. */
const B = (c: number): number => (c >> 10) & 0x1f;
/** Junta un color de 15 bits con sus tres partes de 5. */
const RGB = (r: number, g: number, b: number): number => (b << 10) | (g << 5) | r;
/** ¿Es un píxel transparente? */
const isAlpha = (c: number): boolean => (c & ALPHA) !== 0;
/** Se queda con los 8 bits de abajo, como un `u8` de C. */
const u8 = (n: number): number => n & 0xff;

/** Un punto del puntillismo (pointillism_points.h): columna, fila y los bits (delta << 3 | tipo << 1 | abajo-izq.). */
export type PointillismPoint = readonly [number, number, number];

/** El color en gris, por su luminosidad (ConvertColorToGrayscale). */
const grayscale = (c: number): number => {
  const gray = (R(c) * 76 + G(c) * 151 + B(c) * 29) >> 8; // Q_8_8(0.3), Q_8_8(0.59), Q_8_8(0.1133)
  return RGB(gray, gray, gray);
};

/** El color de fondo que sale de la personalidad del Pokémon (GetColorFromPersonality). */
const personalityColor = (personality: number): number => {
  const strength = Math.trunc(personality / 6) % 3;
  switch (personality % 6) {
    case 0: return RGB(0, 21 - strength, 21 - strength); // verde azulado
    case 1: return RGB(21 - strength, 21 - strength, 0); // amarillo
    case 2: return RGB(21 - strength, 0, 21 - strength); // morado
    case 3: return RGB(23 - strength, 0, 0); // rojo
    case 4: return RGB(0, 0, 23 - strength); // azul
    default: return RGB(0, 23 - strength, 0); // verde
  }
};

/** Negro si es muy oscuro y, si no, blanco (QuantizePixel_BlackAndWhite). */
const blackAndWhite = (c: number): number => (R(c) < 17 && G(c) < 17 && B(c) < 17 ? BLACK : WHITE);
/** Contorno negro donde lo pintado linda con lo transparente (QuantizePixel_BlackOutline). */
const blackOutline = (a: number, b: number): number => {
  if (a !== BLACK) {
    if (isAlpha(a)) return ALPHA;
    if (isAlpha(b)) return BLACK;
    return a;
  }
  return BLACK;
};
/** El color en negativo (QuantizePixel_Invert). */
const invert = (c: number): number => RGB(31 - R(c), 31 - G(c), 31 - B(c));

/** Desenfoque de movimiento con el píxel anterior (QuantizePixel_MotionBlur). */
const motionBlur = (prev: number, cur: number): number => {
  if (prev === cur) return cur;
  const p = [R(prev), G(prev), B(prev)];
  const c = [R(cur), G(cur), B(cur)];
  if (p[0]! > 25 && p[1]! > 25 && p[2]! > 25) return cur;
  if (c[0]! > 25 && c[1]! > 25 && c[2]! > 25) return cur;
  const d = [0, 1, 2].map((i) => Math.abs(p[i]! - c[i]!));
  let largest: number;
  if (d[0]! >= d[1]!) largest = d[0]! >= d[2]! ? d[0]! : d[1]! >= d[2]! ? d[1]! : d[2]!;
  else largest = d[1]! >= d[2]! ? d[1]! : d[2]! >= d[0]! ? d[2]! : d[0]!;
  const f = 31 - Math.trunc(largest / 2);
  return RGB(Math.trunc((c[0]! * f) / 31), Math.trunc((c[1]! * f) / 31), Math.trunc((c[2]! * f) / 31));
};

/** Desenfoque con los píxeles de los dos lados (QuantizePixel_Blur y QuantizePixel_BlurHard). */
const blur = (prev: number, cur: number, next: number, hard: boolean): number => {
  if (prev === cur && next === cur) return cur;
  const avg = (x: number): number => Math.trunc((R(x) + G(x) + B(x)) / 3);
  const pa = avg(prev);
  const ca = avg(cur);
  const na = avg(next);
  if (pa === ca && na === ca) return cur;
  const diff = Math.max(Math.abs(pa - ca), Math.abs(na - ca));
  const f = 31 - (hard ? diff : Math.trunc(diff / 2));
  return RGB(Math.trunc((R(cur) * f) / 31), Math.trunc((G(cur) * f) / 31), Math.trunc((B(cur) * f) / 31));
};

/** ApplyImageProcessingEffects: aplica el efecto sobre el lienzo (64×64) en su sitio. */
export const applyImageEffect = (px: Uint16Array, effect: number, personality: number, points: readonly PointillismPoint[]): void => {
  const each = (fn: (c: number) => number): void => {
    for (let i = 0; i < SIZE * SIZE; i++) if (!isAlpha(px[i]!)) px[i] = fn(px[i]!);
  };
  const redGray = (delta: number): void => each((c) => {
    const g = Math.min(31, u8(R(c) + delta));
    return RGB(g, g, g);
  });
  const redGrayHighlight = (h: number): void => each((c) => {
    let g = R(c);
    if (g > 31 - h) g = 31 - (h >> 1);
    return RGB(g, g, g);
  });
  const blurV = (): void => {
    for (let x = 0; x < SIZE; x++) {
      let prev = px[x]!;
      for (let y = 1; y < SIZE - 1; y++) {
        const i = y * SIZE + x;
        if (!isAlpha(px[i]!)) {
          px[i] = blur(prev, px[i]!, px[i + SIZE]!, false);
          prev = px[i]!;
        }
      }
    }
  };
  const outline = (): void => {
    for (let y = 0; y < SIZE; y++) {
      const row = y * SIZE;
      px[row] = blackOutline(px[row]!, px[row + 1]!);
      let x = 1;
      for (; x < SIZE - 1; x++) {
        px[row + x] = blackOutline(px[row + x]!, px[row + x + 1]!);
        px[row + x] = blackOutline(px[row + x]!, px[row + x - 1]!);
      }
      px[row + x] = blackOutline(px[row + x]!, px[row + x - 1]!);
    }
    for (let x = 0; x < SIZE; x++) {
      px[x] = blackOutline(px[x]!, px[x + SIZE]!);
      let y = 1;
      for (; y < SIZE - 1; y++) {
        const i = y * SIZE + x;
        px[i] = blackOutline(px[i]!, px[i + SIZE]!);
        px[i] = blackOutline(px[i]!, px[i - SIZE]!);
      }
      const i = y * SIZE + x;
      px[i] = blackOutline(px[i]!, px[i - SIZE]!);
    }
  };
  const blurRight = (): void => {
    for (let y = 0; y < SIZE; y++) {
      let prev = px[y * SIZE]!;
      for (let x = 1; x < SIZE - 1; x++) {
        const i = y * SIZE + x;
        if (!isAlpha(px[i]!)) {
          px[i] = motionBlur(prev, px[i]!);
          prev = px[i]!;
        }
      }
    }
  };
  const blurDown = (): void => {
    for (let x = 0; x < SIZE; x++) {
      let prev = px[x]!;
      for (let y = 1; y < SIZE - 1; y++) {
        const i = y * SIZE + x;
        if (!isAlpha(px[i]!)) {
          px[i] = motionBlur(prev, px[i]!);
          prev = px[i]!;
        }
      }
    }
  };
  const shimmer = (): void => {
    each(invert);
    for (let x = 0; x < SIZE; x++) {
      for (let pass = 0; pass < 2; pass++) {
        let prev = px[x]!;
        px[x] = ALPHA;
        let y = 1;
        for (; y < SIZE - 1; y++) {
          const i = y * SIZE + x;
          if (!isAlpha(px[i]!)) {
            px[i] = blur(prev, px[i]!, px[i + SIZE]!, true);
            prev = px[i]!;
          }
        }
        px[y * SIZE + x] = ALPHA;
      }
    }
    each(invert);
  };
  const pointillism = (): void => {
    points.forEach(([column, row, bits]) => {
      const delta0 = (bits >> 3) & 7;
      const colorType = (bits >> 1) & 3;
      const offsetDownLeft = (bits & 1) !== 0;
      const pts: { column: number; row: number; delta: number }[] = [{ column, row, delta: delta0 }];
      for (let i = 1; i < pts[0]!.delta; i++) {
        const c = u8(offsetDownLeft ? pts[0]!.column + 1 : pts[0]!.column - i);
        const r = u8(offsetDownLeft ? pts[0]!.row - 1 : pts[0]!.row + i);
        if (c >= SIZE || r >= SIZE) {
          pts[0]!.delta = i - 1;
          break;
        }
        pts[i] = { column: c, row: r, delta: pts[0]!.delta - i };
      }
      for (let i = 0; i < pts[0]!.delta; i++) {
        const p = pts[i];
        if (!p) continue;
        const idx = p.row * SIZE + p.column;
        const c = px[idx]!;
        if (isAlpha(c)) continue;
        let r = R(c);
        let g = G(c);
        let b = B(c);
        if (colorType < 2) {
          switch (delta0 % 3) {
            case 0: r = r >= p.delta ? r - p.delta : 0; break;
            case 1: g = g >= p.delta ? g - p.delta : 0; break;
            default: b = b >= p.delta ? b - p.delta : 0; break;
          }
        } else {
          r = Math.min(31, r + p.delta);
          g = Math.min(31, g + p.delta);
          b = Math.min(31, b + p.delta);
        }
        px[idx] = RGB(r, g, b);
      }
    });
  };
  switch (effect) {
    case IMAGE_EFFECT.POINTILLISM: pointillism(); break;
    case IMAGE_EFFECT.BLUR: blurV(); break;
    case IMAGE_EFFECT.OUTLINE_COLORED:
      outline();
      each((c) => (R(c) < 17 && G(c) < 17 && B(c) < 17 ? personalityColor(personality & 0xff) : WHITE));
      break;
    case IMAGE_EFFECT.INVERT_BLACK_WHITE:
      outline();
      each(invert);
      each(blackAndWhite);
      each(invert); // sigue en IMAGE_EFFECT_INVERT (no hay break en el original)
      break;
    case IMAGE_EFFECT.INVERT: each(invert); break;
    case IMAGE_EFFECT.THICK_BLACK_WHITE:
      outline();
      blurRight();
      blurRight();
      blurDown();
      each(blackAndWhite);
      break;
    case IMAGE_EFFECT.SHIMMER: shimmer(); break;
    case IMAGE_EFFECT.OUTLINE: outline(); break;
    case IMAGE_EFFECT.BLUR_RIGHT: blurRight(); break;
    case IMAGE_EFFECT.BLUR_DOWN: blurDown(); break;
    case IMAGE_EFFECT.GRAYSCALE_LIGHT:
      each(grayscale);
      redGray(3);
      break;
    case IMAGE_EFFECT.CHARCOAL:
      outline();
      blurRight();
      blurDown();
      each(blackAndWhite);
      blurV();
      blurV();
      redGray(2);
      redGrayHighlight(4);
      break;
    default:
      break;
  }
};

/** Redondea cada parte del color a múltiplos de 4 para que quepa en la paleta (QuantizePixel_Standard). */
const standardColor = (c: number): number => {
  let r = R(c);
  let g = G(c);
  let b = B(c);
  if (r & 3) r = (r & 0x1c) + 4;
  if (g & 3) g = (g & 0x1c) + 4;
  if (b & 3) b = (b & 0x1c) + 4;
  const clamp = (v: number): number => Math.max(6, Math.min(30, v));
  return RGB(clamp(r), clamp(g), clamp(b));
};

/** El color de la paleta de primarios que más se le parece (QuantizePixel_PrimaryColors). */
const primaryIndex = (c: number): number => {
  const r = R(c);
  const g = G(c);
  const b = B(c);
  if (r < 12 && g < 11 && b < 11) return 1;
  if (r > 19 && g > 19 && b > 19) return 2;
  if (r > 19) {
    if (g > 19) return b > 14 ? 2 : 7;
    if (b > 19) return g > 14 ? 2 : 8;
  }
  if (g > 19 && b > 19) return r > 14 ? 2 : 9;
  if (r > 19) {
    if (g > 11) return b > 11 ? (g < b ? 8 : 7) : 10;
    return b > 11 ? 13 : 4;
  }
  if (g > 19) {
    if (r > 11) return b > 11 ? (r < b ? 9 : 7) : 11;
    return b > 11 ? 14 : 5;
  }
  if (b > 19) {
    if (r > 11) {
      if (g > 11) return r < g ? 9 : 8;
    } else if (g > 11) return 12;
    return b > 11 ? 15 : 6;
  }
  return 3;
};

/**
 * ApplyImageProcessingQuantization: cada píxel pasa a ser un índice de la paleta (0 = transparente) y devuelve esa
 * paleta (256 colores RGB555, con la parte que no se usa en negro).
 */
export const quantizeImage = (px: Uint16Array, effect: QuantizeEffect): { readonly indices: Uint8Array; readonly palette: Uint16Array } => {
  const palette = new Uint16Array(256);
  const indices = new Uint8Array(SIZE * SIZE);
  const map = (fn: (c: number) => number): void => {
    for (let i = 0; i < SIZE * SIZE; i++) indices[i] = isAlpha(px[i]!) ? 0 : fn(px[i]!);
  };
  switch (effect) {
    case 'standard':
    case 'standard_limited': {
      const max = effect === 'standard_limited' ? 0xdf : 0xff;
      palette[max] = RGB(15, 15, 15);
      map((c) => {
        const q = standardColor(c);
        let idx = 1;
        while (idx < max) {
          if (palette[idx] === BLACK) {
            palette[idx] = q;
            return idx;
          }
          if (palette[idx] === q) return idx;
          idx++;
        }
        // La paleta está llena: el píxel queda gris (el último color).
        return max;
      });
      break;
    }
    case 'primary_colors':
      [BLACK, RGB(6, 6, 6), RGB(29, 29, 29), RGB(11, 11, 11), RGB(29, 6, 6), RGB(6, 29, 6), RGB(6, 6, 29), RGB(29, 29, 6), RGB(29, 6, 29),
        RGB(6, 29, 29), RGB(29, 11, 6), RGB(11, 29, 6), RGB(6, 11, 29), RGB(29, 6, 11), RGB(6, 29, 11), RGB(11, 6, 29)].forEach((c, i) => (palette[i] = c));
      map(primaryIndex);
      break;
    case 'grayscale':
      for (let i = 0; i < 32; i++) palette[i + 1] = RGB(i, i, i);
      map((c) => Math.trunc((R(c) + G(c) + B(c)) / 3) + 1);
      break;
    case 'grayscale_small':
      for (let i = 0; i < 14; i++) palette[i + 2] = RGB(2 * (i + 2), 2 * (i + 2), 2 * (i + 2));
      map((c) => {
        const avg = Math.trunc((R(c) + G(c) + B(c)) / 3) & 0x1e;
        return avg === 0 ? 1 : avg / 2;
      });
      break;
    case 'black_white':
      palette[2] = WHITE;
      map((c) => (blackAndWhite(c) === BLACK ? 1 : 2));
      break;
  }
  return { indices, palette };
};

/** DoContestPaintingImageProcessing: el efecto y su cuantización (gris para carboncillo y gris claro). */
export const paintPicture = (px: Uint16Array, effect: number, personality: number, points: readonly PointillismPoint[]) => {
  applyImageEffect(px, effect, personality, points);
  return quantizeImage(px, effect === IMAGE_EFFECT.CHARCOAL || effect === IMAGE_EFFECT.GRAYSCALE_LIGHT ? 'grayscale' : 'standard_limited');
};

/** RGB555 → RGB888 como lo muestra la consola (cada canal × 8). */
export const rgb555ToRgb = (c: number): readonly [number, number, number] => [R(c) << 3, G(c) << 3, B(c) << 3];
/** RGB888 → RGB555 (transparente → RGB_ALPHA). */
export const rgbToRgb555 = (r: number, g: number, b: number, a: number): number => (a < 128 ? ALPHA : RGB(r >> 3, g >> 3, b >> 3));
