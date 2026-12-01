/**
 * Fuente de aleatoriedad inyectable. El dominio nunca llama a Math.random:
 * así los tests pueden reproducir combates exactos con semillas fijas.
 */
export interface RandomSource {
  /** Entero en [0, maxExclusive). */
  nextInt(maxExclusive: number): number;
  /** Entero en [min, max] ambos incluidos. */
  range(min: number, max: number): number;
  /** true con probabilidad percent/100. */
  chance(percent: number): boolean;
  /** Entero sin signo de 32 bits (personality, OT id...). */
  nextUint32(): number;
}
