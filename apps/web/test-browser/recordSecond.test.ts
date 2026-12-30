import { describe, expect, it } from 'vitest';
import { decodeVoice, encodeVoice, VOICE } from '@pokejs/core';
import { lowerRate, recordSecond } from '../../../packages/pokeengine/src/audio/recordSecond';

// Sin partida: con ella, las pruebas callan el sonido de verdad.
describe('grabar un segundo', () => {
  it('se queda con pocas muestras: la media de cada trozo, y silencio al acabarse', () => {
    const low = lowerRate(Float32Array.from([1, 0, 0.5, 0.5]), VOICE.rate * 2);
    expect([low.length, ...low.slice(0, 3)]).toEqual([VOICE.samples, 0.5, 0.5, 0]);
  });

  it('de un pitido grave salen muestras que suben y bajan', async () => {
    const context = new AudioContext();
    const [tone, out] = [context.createOscillator(), context.createMediaStreamDestination()];
    tone.frequency.value = 200;
    tone.connect(out);
    tone.start();
    await context.resume();
    const samples = await recordSecond(out.stream, context);
    expect(samples).toHaveLength(VOICE.samples);
    expect([Math.max(...samples) > 0.5, Math.min(...samples) < -0.5]).toEqual([true, true]);
    await context.close();
  });

  it('del micrófono del navegador, con su permiso, sale una voz que se guarda y se vuelve a oír', async () => {
    const context = new AudioContext();
    await context.resume();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    try {
      const data = encodeVoice(await recordSecond(stream, context));
      expect(data).toMatch(/^[0-9a-f]{2000}$/);
      // No es silencio: el pitido llega a lo más alto y a lo más bajo.
      const heard = decodeVoice(data!);
      expect([Math.max(...heard) > 0.4, Math.min(...heard) < -0.4]).toEqual([true, true]);
    } finally {
      for (const track of stream.getTracks()) track.stop();
      await context.close();
    }
  });

  it('si el micrófono falla a medias, se dice', async () => {
    const context = new AudioContext();
    const { stream } = context.createMediaStreamDestination();
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function fail(this: MediaRecorder) { setTimeout(() => this.onerror?.(new Event('error') as never)); };
    try {
      await expect(recordSecond(stream, context)).rejects.toThrow('grabar');
    } finally {
      MediaRecorder.prototype.start = start;
      await context.close();
    }
  });
});
