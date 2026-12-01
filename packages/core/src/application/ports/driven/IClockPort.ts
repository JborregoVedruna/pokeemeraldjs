/** Driven port de tiempo: inyectable para el tiempo de juego, día/noche y tests. */
export interface IClockPort {
  /** Milisegundos monotónicos. */
  now(): number;
  /** Fecha ISO-8601 actual. */
  isoNow(): string;
}
