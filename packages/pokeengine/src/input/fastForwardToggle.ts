/** Velocidades de avance rápido que se pueden elegir en OPCIONES (x1 = sin avance; por defecto x20). */
export const FAST_FORWARD_SPEEDS = [1, 2, 4, 10, 20] as const;

/**
 * Avance rápido activado/desactivado sin mantener tecla (extra propio de pokejs): Bloq Mayús o el botón
 * FF del mando táctil. Puro (sin DOM ni Phaser); `KeyMap` le pasa los eventos de teclado.
 *
 * Bloq Mayús no da los mismos eventos en todos los sistemas: en Windows y Linux cada pulsación da
 * keydown + keyup, pero en macOS llega solo keydown al activarlo y solo keyup al desactivarlo. Por eso
 * keydown alterna siempre y, solo en macOS, keyup también.
 */
export class FastForwardToggle {
  private on = false;
  private readonly listeners = new Set<(active: boolean) => void>();

  /** `capsUpToggles`: true en macOS (ver arriba). */
  constructor(private readonly capsUpToggles: boolean) {}

  /** ¿Está puesto el avance rápido? */
  get active(): boolean {
    return this.on;
  }

  /** Lo pone o lo quita. Devuelve cómo queda. */
  toggle(): boolean {
    this.on = !this.on;
    for (const l of this.listeners) l(this.on);
    return this.on;
  }

  /** keydown o keyup de la tecla Bloq Mayús. */
  capsLock(type: 'down' | 'up'): void {
    if (type === 'down' || this.capsUpToggles) this.toggle();
  }

  /** Avisa cuando cambie. Devuelve cómo dejar de escuchar. */
  onChange(fn: (active: boolean) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}
