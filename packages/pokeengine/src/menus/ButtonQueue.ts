import type { PadButton } from '../input/VirtualPad';

/**
 * Cola de botones para las pantallas de menú: cada pantalla espera con `next()` la
 * siguiente pulsación (las que llegan sin nadie esperando se descartan, como en el
 * original: no se acumulan pulsaciones viejas).
 */
export class ButtonQueue {
  private pending: { readonly resolve: (button: PadButton) => void; readonly reject: (error: Error) => void } | null = null;
  private repeats = false;
  private failure: Error | null = null;

  /** ¿Hay alguien esperando un botón? */
  get waiting(): boolean {
    return this.pending !== null;
  }

  /** Da un botón a quien lo espera; si nadie espera, se pierde. */
  push(button: PadButton): void {
    const { pending } = this;
    this.pending = null;
    pending?.resolve(button);
  }

  /** Una dirección que se mantiene pulsada: solo para quien espera también repeticiones. */
  repeat(button: PadButton): void {
    if (this.repeats) this.push(button);
  }

  /** Siguiente pulsación (de entre `accept` si se indica): JOY_NEW. */
  next(accept?: readonly PadButton[]): Promise<PadButton> {
    return this.wait(false, accept);
  }

  /** Como `next`, pero una dirección mantenida cuenta otra vez cada poco: JOY_REPEAT, el de las listas. */
  nextRepeating(accept?: readonly PadButton[]): Promise<PadButton> {
    return this.wait(true, accept);
  }

  /** Espera el siguiente botón que valga. */
  private async wait(repeats: boolean, accept?: readonly PadButton[]): Promise<PadButton> {
    for (;;) {
      if (this.failure) throw this.failure;
      const button = await new Promise<PadButton>((resolve, reject) => {
        this.repeats = repeats;
        this.pending = { resolve, reject };
      });
      if (!accept || accept.includes(button)) return button;
    }
  }

  /** Quien espera un botón recibe ese error, y también quien lo pida después: así se cierra una pantalla desde fuera. */
  fail(error: Error): void {
    this.failure = error;
    const { pending } = this;
    this.pending = null;
    pending?.reject(error);
  }

  /** Cancela la espera actual (al cerrar el menú). */
  cancel(): void {
    this.pending = null;
  }
}
