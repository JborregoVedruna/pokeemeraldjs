import { afterEach, describe, expect, it, vi } from 'vitest';
import { VOICE, type IAudioPort, type PokemonData } from '@pokejs/core';
import { M4aSynth } from '../../../packages/pokeengine/src/audio/M4aSynth';
import { go, openMenu, pick, sees } from './kanto';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => { vi.restoreAllMocks(); (s as Stage | undefined)?.destroy(); });

/** Un micrófono sin nadie que hable. */
const microphone = (): MediaStream => new AudioContext().createMediaStreamDestination().stream;
const audio = (): IAudioPort => s.phaser.registry.get('pokejs.audio') as IAudioPort;
/** Una partida con un Chatot el primero. */
const withChatot = (more: object = {}): Promise<Stage> => at('johto/29-red', { heartgold: true, at: ['NewBark', 20, 20, 'right'], player: (p) => ({ ...p, ...more, party: (p['party'] as PokemonData[]).map((mon, i) => (i === 0 ? { ...mon, speciesId: 'chatot' as never, nickname: null, moves: [{ moveId: 'chatter' as never, pp: 20, ppUps: 0 }] } : mon)) }) });

describe('la voz de Chatot', () => {
  it('graba un segundo del micrófono y lo suelta; sin permiso, nada', async () => {
    s = await withChatot();
    const stream = microphone();
    const ask = vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockResolvedValueOnce(stream);
    // Con partida no suena nada de verdad: lo que se descifra se pone a mano.
    const sound = new AudioBuffer({ length: 48_000, sampleRate: 48_000 });
    sound.getChannelData(0).fill(0.5);
    vi.spyOn(BaseAudioContext.prototype, 'decodeAudioData').mockResolvedValueOnce(sound);
    expect(await audio().openMicrophone!()).toBe(true);
    const samples = (await audio().recordVoice!())!;
    expect([samples.length, samples[0], samples.at(-1)]).toEqual([VOICE.samples, 0.5, 0.5]);
    expect(stream.getTracks().every((track) => track.readyState === 'ended')).toBe(true);
    ask.mockRejectedValue(new Error('no'));
    expect([await audio().openMicrophone!(), await audio().recordVoice!()]).toEqual([false, null]);
  });

  it('si no se puede grabar, no se queda con el micrófono', async () => {
    s = await withChatot();
    const stream = microphone();
    vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockResolvedValue(stream);
    vi.spyOn(MediaRecorder.prototype, 'start').mockImplementation(() => { throw new Error('no'); });
    expect(await audio().recordVoice!()).toBeNull();
    expect(stream.getTracks().every((track) => track.readyState === 'ended')).toBe(true);
  });

  it('grita con la voz solo él, y no en la Pokédex ni con el grito cambiado', async () => {
    s = await withChatot({ voiceCry: { species: 'chatot', data: '0f'.repeat(1000) } });
    const voice = vi.spyOn(M4aSynth.prototype, 'playVoice');
    const usual = vi.spyOn(M4aSynth.prototype, 'playCry').mockResolvedValue();
    await audio().playCry('chatot', { pan: -20, volume: 60 });
    expect([voice.mock.calls.length, usual.mock.calls.length]).toEqual([1, 0]);
    await audio().playCry('chatot', { original: true });
    await audio().playCry('chatot', { mode: 'growl_1' });
    await audio().playCry('pidgey');
    expect([voice.mock.calls.length, usual.mock.calls.length]).toEqual([1, 3]);
  });

  it('se enseña desde el menú del equipo', async () => {
    s = await withChatot();
    vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockRejectedValue(new Error('no'));
    await openMenu(s, 'POKéMON');
    await go(s, ['a']);
    await sees(s, 'Chatter');
    await pick(s, 'Chatter');
    // Sin micrófono, no aprende nada: se dice y se pregunta si se prueba otra vez.
    const read = new Set<string>();
    for (let i = 0; i < 90 && ![...read].some((t) => t.includes('try again')); i++) {
      await go(s, ['a']);
      // La música se apaga con el tiempo de verdad, no con los fotogramas.
      await new Promise((ok) => setTimeout(ok, 60));
      for (const t of s.texts()) read.add(t);
    }
    expect([...read].join(' ')).toContain('Press the A Button');
    // Que no.
    await go(s, ['b']);
    await s.until('se puede andar', () => !(s.app.commands as { busy?: boolean }).busy, 900);
    expect(s.app.session.requirePlayer().data.voiceCry).toBeUndefined();
    expect(s.errors).toEqual([]);
  });
});
