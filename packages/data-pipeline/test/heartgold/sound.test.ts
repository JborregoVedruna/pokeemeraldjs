import { SONG_EVENT } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { SoundArchive, envelopeOf, extractSoundtrack, linear, noiseWave, pulseWave, readSequence, readWave, wavOf } from '../../src/heartgold/sound';
import { u16 } from './nitro';
import { archiveOf, bankOf, sequenceOf, voiceOf, waveOf, wavesOf } from './soundKit';

const { note, volume, pan, program, bend, bendRange, mod, lfoSpeed } = SONG_EVENT;
/** Lo que toca la primera pista. */
const played = (...bytes: number[]) => readSequence(sequenceOf(...bytes)).tracks[0];

describe('las canciones de DS', () => {
  it('las notas esperan a acabar, salvo que se diga que no', () => {
    expect(played(60, 127, 24, 62, 127, 12, 0xff)).toEqual([[1, note, 60, 127, 24], [25, note, 62, 127, 12]]);
    expect(played(0xc7, 0, 60, 127, 24, 0x80, 0x81, 0x00, 62, 127, 12, 0xff)).toEqual([[1, note, 60, 127, 24], [129, note, 62, 127, 12]]);
    expect(played(60, 127, 0, 0xff)).toEqual([]);
  });

  it('los cambios de instrumento, volumen, lado, tono y vibrato', () => {
    expect(played(0x81, 3, 0xc0, 10, 0xc1, 127, 0xd5, 64, 0xc2, 1, 0xc3, 0xfe, 60, 127, 1, 0xc4, 0xff, 0xc5, 12, 0xcd, 2, 0xca, 50, 0xcb, 10, 0xe0, 0, 0, 0xe3, 0, 0, 0xff)).toEqual([
      [0, program, 3], [0, pan, 10], [0, volume, 127], [0, volume, 32], [1, note, 58, 127, 1], [1, bend, -64], [1, bendRange, 12], [1, mod, 26], [1, lfoSpeed, 16],
    ]);
  });

  it('varias pistas, su velocidad y las llamadas a otro trozo', () => {
    // 0: abre la pista 1 en 20; tempo 120; llama a 16 y acaba.
    const song = readSequence(sequenceOf(0xfe, 3, 0, 0x93, 1, 21, 0, 0, 0xe1, 120, 0, 0x95, 17, 0, 0, 0xff, 0, 60, 127, 5, 0xfd, 0x81, 1, 70, 127, 9, 0xff));
    expect(song.tempos).toEqual([[0, 500_000]]);
    expect(song.tracks).toEqual([[[1, note, 60, 127, 5]], [[0, program, 1], [1, note, 70, 127, 9]]]);
    expect([...song.programs].map(([p, keys]) => [p, [...keys]])).toEqual([[0, [60]], [1, [70]]]);
    expect([song.loopStart, song.endTick]).toEqual([null, 9]);
  });

  it('el salto atrás es el bucle, y la pista de bucle más corto se repite hasta llenarlo', () => {
    const song = readSequence(sequenceOf(0x93, 1, 13, 0, 0, 60, 127, 24, 0x94, 5, 0, 0, 0xff, 61, 127, 12, 0x94, 13, 0, 0, 0xff));
    expect([song.loopStart, song.loopEnd, song.endTick]).toEqual([0, 24, 24]);
    expect(song.tracks[1]).toEqual([[1, note, 61, 127, 12], [13, note, 61, 127, 12]]);
    // Un salto que no avanza no se sigue; uno hacia delante, sí.
    expect(played(0x94, 0, 0, 0)).toEqual([]);
    expect(played(0x94, 5, 0, 0, 0xff, 60, 127, 1, 0xff)).toHaveLength(1);
  });

  it('las repeticiones contadas y las que no acaban', () => {
    expect(played(0xd4, 2, 60, 127, 6, 0xfc, 0xff)).toHaveLength(2);
    const forever = readSequence(sequenceOf(0x80, 6, 0xd4, 0, 60, 127, 6, 0xfc, 0xff));
    expect([forever.loopStart, forever.loopEnd]).toEqual([6, 12]);
    expect(played(0xd4, 0, 0xfc, 0xff)).toEqual([]);
    expect(played(0xfc, 60, 127, 6, 0xff)).toHaveLength(1);
    // Al repetirse para llenar el bucle de otra, vuelve a su principio.
    const both = readSequence(sequenceOf(0x93, 1, 13, 0, 0, 60, 127, 24, 0x94, 5, 0, 0, 0xff, 0xe1, 90, 0, 0xd4, 0, 61, 127, 12, 0xfc, 0xff));
    expect(both.tracks[1]).toEqual([[1, note, 61, 127, 12], [13, note, 61, 127, 12]]);
    expect(both.tempos).toHaveLength(1);
  });

  it('los valores al azar cogen el del medio; los de variable, 0; y lo que no se usa se salta', () => {
    expect(played(0xa0, 0xc0, 10, 0, 20, 0, 0xa1, 0xc0, 3, 0xa2, 0xc0, 7, 0xff)).toEqual([[0, pan, 15], [0, pan, 0], [0, pan, 7]]);
    expect(played(0xa0, 60, 127, 4, 0, 8, 0, 0xff)).toEqual([[1, note, 60, 127, 6]]);
    expect(played(0xa0, 0x80, 4, 0, 8, 0, 0xa0, 0x81, 2, 0, 2, 0, 0xff)).toEqual([[6, program, 2]]);
    expect(played(0xb0, 1, 2, 0, 0xc6, 1, 60, 127, 1, 0xff)).toHaveLength(1);
    expect(readSequence(sequenceOf(0xa0, 0xe1, 60, 0, 60, 0, 0xa0, 0xe3, 1, 0, 1, 0, 0xa1, 0xb0, 1, 2, 0xff)).tempos).toEqual([[0, 1_000_000]]);
  });
});

describe('las muestras', () => {
  it('de 8 bits, de 16 y comprimidas, con su bucle', () => {
    const file = wavesOf(waveOf(0, Buffer.from([0, 1, 0xff, 0x80]), 0), waveOf(1, u16(5, -5)), waveOf(2, Buffer.concat([u16(100, 0), Buffer.from([0x77, 0x08, 0, 0])]), 1));
    expect(readWave(file, 0)).toEqual({ rate: 8000, loopStart: 0, pcm: Int16Array.from([0, 256, -256, -32768]) });
    expect(readWave(file, 1)).toEqual({ rate: 8000, loopStart: null, pcm: Int16Array.from([5, -5]) });
    const packed = readWave(file, 2)!;
    expect([packed.loopStart, packed.pcm.length, ...packed.pcm.slice(0, 3)]).toEqual([0, 8, 111, 141, 137]);
    expect(readWave(file, 9)).toBeNull();
  });

  it('un WAV de 8 bits', () => {
    const wav = wavOf({ rate: 8000, loopStart: null, pcm: Int16Array.from([0, 32767, -32768]) });
    expect([wav.toString('latin1', 0, 4), wav.readUInt32LE(24), [...wav.subarray(44)]]).toEqual(['RIFF', 8000, [128, 255, 0]]);
  });

  it('la onda cuadrada y el ruido', () => {
    const { pcm } = pulseWave(1);
    expect([pcm[0], pcm[15], pcm[16], pcm[64]]).toEqual([8000, 8000, -8000, 8000]);
    const noise = noiseWave().pcm;
    expect(new Set(noise)).toEqual(new Set([8000, -8000]));
    expect(Math.abs(noise.reduce((a, b) => a + b, 0) / noise.length)).toBeLessThan(400);
  });

  it('volúmenes y envolventes', () => {
    expect([linear(127), linear(64), linear(0)]).toEqual([127, 32, 0]);
    expect(envelopeOf(127, 127, 127, 127)).toEqual({ attack: 255, decay: 0, sustain: 255, release: 0 });
    const slow = envelopeOf(10, 40, 64, 126);
    expect(slow.attack).toBeLessThan(10);
    expect([slow.decay, slow.sustain]).toEqual([250, 65]);
    expect(envelopeOf(127, 100, 0, 0).decay).toBeLessThan(slow.decay);
  });
});

describe('el archivo de sonido', () => {
  const song = (p: number, ...keys: number[]) => sequenceOf(0x81, p, ...keys.flatMap((k) => [k, 127, 4]), 0xff);
  const drum = (from: number, ...voices: Buffer[]) => Buffer.concat([Buffer.from([from, from + voices.length - 1]), ...voices.flatMap((v) => [u16(1), v])]);
  const split = Buffer.concat([Buffer.from([59, 127, 0, 0, 0, 0, 0, 0]), u16(1), voiceOf(0), u16(2), voiceOf(3)]);
  const bank = bankOf([1, voiceOf(0, 0, 69, [127, 127, 127, 127], 20)], [2, voiceOf(2)], [3, voiceOf(0)], [16, drum(35, voiceOf(0), voiceOf(1), voiceOf(0))], [17, split], [0, Buffer.alloc(0)], [1, voiceOf(0, 1)], [1, voiceOf(9)]);
  const waves = wavesOf(waveOf(0, Buffer.from([1, 2, 3, 4])), waveOf(0, Buffer.from([5, 6, 7, 8])));
  const names = ['SEQ_A', 'SEQ_PULSE', 'SEQ_NOISE', 'SEQ_DRUM', 'SEQ_SPLIT', 'SEQ_EMPTY', 'SEQ_SE_X', 'SEQ_FAR'];
  const songs = [...names.map((name, i) => [name, song(i, ...(i === 3 ? [35, 36, 37, 90] : [50, 70]))] as const), ['', song(0)] as const, ['SEQ_LOST', song(0, 1), 7] as const];
  const archive = new SoundArchive(archiveOf(songs, bank, waves));

  it('no abre otra cosa', () => {
    expect(() => new SoundArchive(Buffer.alloc(64))).toThrow('no es un SDAT');
    expect(archive.songs().get('SEQ_PULSE')).toBe(1);
    expect(archive.record('sequence', 99)).toBeNull();
  });

  it('cada canción lleva solo los instrumentos que usa', () => {
    const missing: string[] = [];
    const track = extractSoundtrack(archive, [...names, 'SEQ_NADA', 'SEQ_LOST'], (n) => missing.push(n));
    expect(missing).toEqual(['SEQ_LOST', 'SEQ_NADA']);
    expect(track.songs.find((s) => s.id === 'seq_a')).toMatchObject({ voicegroup: 'hg_seq_a', volume: 127, priority: 5, ppq: 48, tempos: [[0, 500_000]], endTick: 8 });
    expect(track.songs.find((s) => s.id === 'seq_se_x')).toMatchObject({ player: 1 });
    const voices = (id: string) => track.voicegroups[id]!.voices;
    expect(voices('hg_seq_a')[0]).toMatchObject({ type: 'sample', key: 69, pan: 20, sample: 'hg_0_0_69' });
    expect(voices('hg_seq_pulse')[1]).toMatchObject({ sample: 'hg_pulse2_60', pan: 0 });
    expect(voices('hg_seq_noise')[2]).toMatchObject({ sample: 'hg_noise_60' });
    expect(voices('hg_seq_drum_3')).toHaveLength(2);
    expect((voices('hg_seq_drum')[3] as unknown as { table: number[] }).table.slice(35, 38)).toEqual([0, 1, 0]);
    expect(voices('hg_seq_split_4')).toMatchObject([{ sample: 'hg_0_0_60' }, { sample: 'hg_pulse3_60' }]);
    expect((voices('hg_seq_split')[4] as unknown as { table: number[] }).table[70]).toBe(1);
    // Sin instrumento, con las muestras en un archivo que no hay o fuera de él, no suena nada.
    expect([voices('hg_seq_empty')[5], voices('hg_seq_se_x')[6], voices('hg_seq_far')[7]]).toEqual([{ type: 'none' }, { type: 'none' }, { type: 'none' }]);
    expect(track.samples['hg_0_0_69']).toEqual({ rate: 8000, baseKey: 69, loopStart: null, loopEnd: 4 });
    expect(track.waves.map((w) => w.name).sort()).toEqual(Object.keys(track.samples).sort());
  });

  it('un instrumento que el banco no tiene no suena', () => {
    const small = new SoundArchive(archiveOf([['SEQ_A', song(3, 60)]], bankOf([1, voiceOf(0)]), waves));
    expect(extractSoundtrack(small, ['SEQ_A'], () => undefined).voicegroups['hg_seq_a']!.voices).toHaveLength(4);
  });
});
