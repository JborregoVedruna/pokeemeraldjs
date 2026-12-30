import { describe, expect, it } from 'vitest';
import { VOICE, decodeVoice, encodeVoice } from '../src';

describe('la voz grabada de un Pokémon', () => {
  it('se guarda en dieciséis niveles, subida hasta el máximo, y lo que falta queda en silencio', () => {
    const data = encodeVoice([0, 0.1, -0.2, 0.2])!;
    expect(data).toHaveLength(VOICE.samples);
    expect(data.slice(0, 6)).toBe('8c1f88');
    expect([...decodeVoice(data).slice(0, 5)]).toEqual([0, 0.5, -0.875, 0.875, 0]);
  });

  it('sin oír a nadie no hay grabación, y lo que pasa del segundo se tira', () => {
    expect([encodeVoice([]), encodeVoice([0.01, -0.01])]).toEqual([null, null]);
    const long = new Float32Array(VOICE.samples + 1);
    // El ruido de después del segundo no cuenta.
    long[VOICE.samples] = 1;
    expect(encodeVoice(long)).toBeNull();
  });
});
