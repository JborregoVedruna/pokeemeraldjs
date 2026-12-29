import { describe, expect, it } from 'vitest';
import { fadeFrames } from '../src/extractors/kanto';

describe('los fundidos de las vistas previas', () => {
  it.each([[-2, 8], [-1, 12], [0, 16], [1, 32]])('con delay %i duran %i fotogramas', (delay, frames) => {
    expect(fadeFrames(delay)).toBe(frames);
  });
});
