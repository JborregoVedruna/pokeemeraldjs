import type { Direction } from './Direction';

/** Cómo ha girado el jugador (SPIN_*): hacia dónde y si ha sido poco o mucho rato; `either`, tanto que da igual el lado. */
export type SpinKind = 'cw_short' | 'cw_long' | 'ccw_short' | 'ccw_long' | 'either';

const CLOCKWISE: readonly Direction[] = ['up', 'right', 'down', 'left'];
/** Tiempo sin girar tras el que se da por terminado. */
const TIMEOUT_MS = 1000;
const LONG_MS = 5000;
const EITHER_MS = 10_000;

/**
 * Girar sobre uno mismo (gPlayerSpinData de field_player_avatar.c): cuatro giros seguidos hacia el mismo lado cuentan
 * como una vuelta; al parar un segundo, sale cuánto y hacia dónde se ha girado. Andar lo borra.
 */
export class SpinTracker {
  private history: Direction[] = [];
  private spentMs = 0;
  private last: number | null = null;

  /** El jugador se gira en el sitio. */
  turn(direction: Direction, now: number): void {
    if (this.last !== null) this.spentMs += Math.min(TIMEOUT_MS, now - this.last);
    this.last = now;
    this.history = [...this.history, direction].slice(-CLOCKWISE.length);
  }

  /** Olvida los giros dados. */
  reset(): void {
    this.history = [];
    this.spentMs = 0;
    this.last = null;
  }

  /** El sentido de los últimos giros, si dan una vuelta entera. */
  private side(): 'cw' | 'ccw' | null {
    if (this.history.length < CLOCKWISE.length) return null;
    const steps = this.history.slice(1).map((d, i) => (CLOCKWISE.indexOf(d) - CLOCKWISE.indexOf(this.history[i]!) + CLOCKWISE.length) % CLOCKWISE.length);
    return steps.every((s) => s === 1) ? 'cw' : steps.every((s) => s === CLOCKWISE.length - 1) ? 'ccw' : null;
  }

  /** Cómo se ha girado, si ya se ha parado (CanTriggerSpinEvolution); null si no, o si no llega a una vuelta. */
  finish(now: number): SpinKind | null {
    if (this.last === null || now - this.last < TIMEOUT_MS) return null;
    this.spentMs += TIMEOUT_MS;
    this.last = null;
    const side = this.side();
    if (!side) return null;
    const spent = this.spentMs;
    this.reset();
    return spent >= EITHER_MS ? 'either' : `${side}_${spent >= LONG_MS ? 'long' : 'short'}`;
  }
}
