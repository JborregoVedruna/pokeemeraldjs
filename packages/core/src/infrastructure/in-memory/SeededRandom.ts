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

  nextUint32(): number {
    this.state = (Math.imul(this.state, 1103515245) + 24691) >>> 0;
    return this.state;
  }

  /** Equivalente a Random(): los 16 bits altos. */
  next16(): number {
    return this.nextUint32() >>> 16;
  }

  nextInt(maxExclusive: number): number {
    if (maxExclusive <= 0) throw new RangeError('maxExclusive debe ser > 0');
    return this.next16() % maxExclusive;
  }

  range(min: number, max: number): number {
    return min + this.nextInt(max - min + 1);
  }

  chance(percent: number): boolean {
    return this.nextInt(100) < percent;
  }
}
