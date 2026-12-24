import type { IRandomPort } from '../../application/ports/driven/IRandomPort';

/**
 * PRNG lineal congruente con las mismas constantes que el motor GBA
 * (gRngValue = 1103515245 * gRngValue + 24691). Determinista: ideal para tests.
 */
export class SeededRandom implements IRandomPort {
  private state: number;

  constructor(seed = 0) {
    this.state = seed >>> 0;
  }

  /** El siguiente número de 32 bits, con la fórmula del original (ISO_RANDOMIZE1). */
  nextUint32(): number {
    this.state = (Math.imul(this.state, 1103515245) + 24691) >>> 0;
    return this.state;
  }

  /** Equivalente a Random(): los 16 bits altos. */
  next16(): number {
    return this.nextUint32() >>> 16;
  }

  /** Un entero de 0 al máximo, sin llegar a él. */
  nextInt(maxExclusive: number): number {
    if (maxExclusive <= 0) throw new RangeError('maxExclusive debe ser > 0');
    return this.next16() % maxExclusive;
  }

  /** Un entero entre los dos, ambos incluidos. */
  range(min: number, max: number): number {
    return min + this.nextInt(max - min + 1);
  }

  /** Sí, con esa probabilidad en tanto por ciento. */
  chance(percent: number): boolean {
    return this.nextInt(100) < percent;
  }
}
