/** Alto de la pantalla y cuánto se cierra la ficha al darle la vuelta (CARD_FLIP_Y). */
const HEIGHT = 160;
const FLIP_Y = HEIGHT / 2 - 3;

export interface FlipFrame {
  /** Desde dónde se ve la ficha (y hasta HEIGHT - top). */
  readonly top: number;
  /** De qué línea de la ficha sale cada una de las que se ven. */
  readonly lines: readonly number[];
  /** Lo que se oscurece, de 0 a 1 (BLDY). */
  readonly dark: number;
}

/** Task_AnimateCardFlipDown y …Up: la ficha se aplasta línea a línea, con algo de perspectiva. */
const frame = (top: number, direction: 'down' | 'up'): FlipFrame => {
  const height = HEIGHT - 2 * top;
  let offset = -top * 0x10000;
  let step = Math.floor((HEIGHT * 0x10000) / height) - 0x10000;
  const change = Math.floor(step / height);
  step = direction === 'down' ? step * 2 : Math.floor(step / 2);
  const lines = Array.from({ length: height }, (_, i) => {
    const line = top + i + (offset >> 16);
    offset += step;
    step += direction === 'down' ? -change : change;
    return Math.max(0, Math.min(HEIGHT - 1, line));
  });
  const dark = Math.floor((top + 40) / 10);
  return { top, lines, dark: dark <= 4 ? 0 : dark / 16 };
};

/** Los fotogramas de media vuelta: 7 píxeles por fotograma al cerrarse y 5 al abrirse. */
export const flipFrames = (direction: 'down' | 'up'): FlipFrame[] => {
  const tops: number[] = [];
  if (direction === 'down') for (let top = 7; tops[tops.length - 1] !== FLIP_Y; top += 7) tops.push(Math.min(FLIP_Y, top));
  else for (let top = FLIP_Y - 5; tops[tops.length - 1] !== 0; top -= 5) tops.push(Math.max(0, top));
  return tops.map((top) => frame(top, direction));
};
