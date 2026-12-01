import type { IClockPort } from '../../application/ports/driven/IClockPort';

export class SystemClock implements IClockPort {
  now(): number {
    return Date.now();
  }
  isoNow(): string {
    return new Date().toISOString();
  }
}
