import type { PadButton } from './VirtualPad';

const DIRECTIONS = ['up', 'down', 'left', 'right'] as const;
/** gKeyRepeatStartDelay y gKeyRepeatContinueDelay (main.c): cuánto hay que mantenerla para que repita y cada cuánto lo hace, en fotogramas. */
const DELAY = 40;
const EVERY = 5;

/** Una dirección que se mantiene pulsada se repite sola (JOY_REPEAT): así corren las listas y las cantidades. */
export class HeldRepeat {
  private readonly frames = new Map<PadButton, number>();
  /**
   * @param isDown ¿Está pulsada?
   * @param repeat Se vuelve a dar.
   */
  constructor(private readonly isDown: (button: PadButton) => boolean, private readonly repeat: (button: PadButton) => void) {}

  /** Un fotograma, de los 60 de cada segundo. */
  tick(): void {
    for (const button of DIRECTIONS) {
      const n = this.isDown(button) ? (this.frames.get(button) ?? 0) + 1 : 0;
      this.frames.set(button, n);
      if (n > DELAY && (n - DELAY - 1) % EVERY === 0) this.repeat(button);
    }
  }
}
