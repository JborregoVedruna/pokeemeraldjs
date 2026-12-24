import type { IClockPort } from '../../application/ports/driven/IClockPort';

/** El reloj del dispositivo. */
export class SystemClock implements IClockPort {
  /** La hora en milisegundos. */
  now(): number {
    return Date.now();
  }
  /** La hora como texto ISO. */
  isoNow(): string {
    return new Date().toISOString();
  }
}
