import { describe, expect, it } from 'vitest';
import { SpinTracker, type Direction } from '../src';

const CW: readonly Direction[] = ['up', 'right', 'down', 'left'];
/** Gira `turns` veces, una cada `every` ms, y devuelve lo que sale un segundo después. */
const spin = (order: readonly Direction[], turns: number, every: number) => {
  const tracker = new SpinTracker();
  let now = 0;
  for (let i = 0; i < turns; i++) tracker.turn(order[i % order.length]!, (now = i * every));
  expect(tracker.finish(now + 500)).toBeNull();
  return tracker.finish(now + 1000);
};

describe('girar sobre uno mismo', () => {
  it('hacia un lado o hacia el otro, y poco, mucho o muchísimo rato', () => {
    expect(spin(CW, 4, 200)).toBe('cw_short');
    expect(spin([...CW].reverse(), 6, 200)).toBe('ccw_short');
    expect(spin(CW, 26, 200)).toBe('cw_long');
    expect(spin([...CW].reverse(), 26, 200)).toBe('ccw_long');
    expect(spin(CW, 50, 200)).toBe('either');
  });

  it('sin dar una vuelta entera, o cambiando de lado al final, nada', () => {
    expect(spin(CW, 3, 200)).toBeNull();
    expect(spin(['up', 'right', 'up', 'left'], 8, 200)).toBeNull();
  });

  it('andar lo borra', () => {
    const tracker = new SpinTracker();
    CW.forEach((d, i) => tracker.turn(d, i * 200));
    tracker.reset();
    expect(tracker.finish(5000)).toBeNull();
  });
});
