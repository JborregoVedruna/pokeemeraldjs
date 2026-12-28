/** Botones de la consola. */
export const PAD_BUTTONS = ['up', 'down', 'left', 'right', 'a', 'b', 'l', 'r', 'start', 'select'] as const;
export type PadButton = (typeof PAD_BUTTONS)[number];

type Listener = (button: PadButton) => void;

/**
 * Mando virtual compartido: los controles táctiles de la web lo pulsan y las
 * escenas de Phaser lo leen junto al teclado. No depende del DOM ni de Phaser.
 */
export class VirtualPad {
  private readonly held = new Set<PadButton>();
  private readonly listeners = new Set<Listener>();
  /** Mira cada pulsación antes que nadie; si devuelve `true`, se la queda. */
  guard: ((button: PadButton) => boolean) | null = null;

  /** Pulsa un botón y avisa, si no lo estaba ya. */
  press(button: PadButton): void {
    if (this.held.has(button)) return;
    this.held.add(button);
    if (this.guard?.(button)) return;
    for (const l of this.listeners) l(button);
  }

  /** Suelta un botón. */
  release(button: PadButton): void {
    this.held.delete(button);
  }

  /** Los suelta todos. */
  releaseAll(): void {
    this.held.clear();
  }

  /** ¿Está pulsado ese botón? */
  isDown(button: PadButton): boolean {
    return this.held.has(button);
  }

  /** Avisa de cada pulsación nueva. Devuelve la función para dejar de escuchar. */
  onPress(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
