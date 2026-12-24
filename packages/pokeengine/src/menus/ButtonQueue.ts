import type { PadButton } from '../input/VirtualPad';

/**
 * Cola de botones para las pantallas de menú: cada pantalla espera con `next()` la
 * siguiente pulsación (las que llegan sin nadie esperando se descartan, como en el
 * original: no se acumulan pulsaciones viejas).
 */
export class ButtonQueue {
  private waiting: ((button: PadButton) => void) | null = null;

  /** Da un botón a quien lo espera; si nadie espera, se pierde. */
  push(button: PadButton): void {
    const resolve = this.waiting;
    if (!resolve) return;
    this.waiting = null;
    resolve(button);
  }

  /** Siguiente pulsación (de entre `accept` si se indica). */
  async next(accept?: readonly PadButton[]): Promise<PadButton> {
    for (;;) {
      const button = await new Promise<PadButton>((resolve) => {
        this.waiting = resolve;
      });
      if (!accept || accept.includes(button)) return button;
    }
  }

  /** Cancela la espera actual (al cerrar el menú). */
  cancel(): void {
    this.waiting = null;
  }
}
