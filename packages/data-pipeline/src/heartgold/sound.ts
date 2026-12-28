/** El archivo de sonido de HeartGold (SDAT): sus canciones, sus instrumentos y sus muestras, pasados al formato del motor. */
import { SONG_EVENT, type EnvelopeData, type SampleData, type SongData, type SongEvent, type VoiceData, type VoicegroupData } from '@pokejs/core';

/** Los tipos de cosas de un SDAT, por su orden en las tablas. */
const KIND = { sequence: 0, bank: 2, waves: 3 } as const;

/** Un SDAT abierto: los nombres de sus canciones y sus ficheros. */
export class SoundArchive {
  private readonly symbols: number;
  private readonly info: number;
  private readonly files: number;

  constructor(private readonly data: Buffer) {
    if (data.toString('latin1', 0, 4) !== 'SDAT') throw new Error('no es un SDAT');
    [this.symbols, this.info, this.files] = [data.readUInt32LE(0x10), data.readUInt32LE(0x18), data.readUInt32LE(0x20)];
  }

  /** El número de cada canción, por su nombre (`SEQ_GS_T_WAKABA`). */
  songs(): ReadonlyMap<string, number> {
    const { data, symbols } = this;
    const table = symbols + data.readUInt32LE(symbols + 8);
    const out = new Map<string, number>();
    for (let i = 0; i < data.readUInt32LE(table); i++) {
      const at = data.readUInt32LE(table + 4 + 4 * i);
      if (at) out.set(data.toString('latin1', symbols + at, data.indexOf(0, symbols + at)), i);
    }
    return out;
  }

  /** Los datos de una ficha de la tabla de ese tipo; `null` si está vacía. */
  record(kind: keyof typeof KIND, index: number): Buffer | null {
    const { data, info } = this;
    const table = info + data.readUInt32LE(info + 8 + 4 * KIND[kind]);
    const at = index < data.readUInt32LE(table) ? data.readUInt32LE(table + 4 + 4 * index) : 0;
    return at ? data.subarray(info + at, info + at + 12) : null;
  }

  /** Un fichero, por su número. */
  file(id: number): Buffer {
    const at = this.files + 12 + 16 * id;
    const start = this.data.readUInt32LE(at);
    return this.data.subarray(start, start + this.data.readUInt32LE(at + 4));
  }
}

/** Los volúmenes de DS suben en decibelios al cuadrado (0-127); los de GBA, en línea recta. */
export const linear = (value: number): number => Math.round(((value / 127) ** 2) * 127);

/** El volumen de una canción entera. DS las mezcla más bajas: se suben para que suenen como las de los demás juegos. */
const loudnessOf = (value: number): number => Math.min(127, Math.round(linear(value) * 1.8));

/** Veces por segundo que DS mueve las envolventes, y las que lo hace GBA. */
const DS_RATE = 192;
const GBA_RATE = 60;
/** Lo que tarda en subir cada valor de ataque de DS (SNDi_…AttackTable, los más rápidos). */
const FAST_ATTACK = [0, 1, 5, 14, 26, 38, 51, 63, 73, 84, 92, 100, 109, 116, 123, 127, 132, 137, 143];

/** La envolvente de DS en la del m4a de GBA (subida por fotograma, y lo que queda en cada uno). */
export const envelopeOf = (attack: number, decay: number, sustain: number, release: number): EnvelopeData => {
  const factor = (attack >= 0x6d ? (FAST_ATTACK[0x7f - attack] ?? 255) : 255 - attack) / 256;
  // Lo que tarda en llegar a media altura desde el silencio (-72,3 dB), y el doble hasta arriba.
  const half = factor <= 0 ? 0 : Math.log(60 / 723) / Math.log(factor) / DS_RATE;
  const fall = (value: number): number => {
    const units = value === 127 ? 0xffff : value === 126 ? 0x3c00 : value < 50 ? value * 2 + 1 : Math.floor(0x1e00 / (126 - value));
    const perFrame = ((units / 128) * 0.1 * DS_RATE) / GBA_RATE;
    return Math.max(0, Math.min(255, Math.round(256 * 10 ** (-perFrame / 20))));
  };
  return {
    attack: Math.max(1, Math.min(255, Math.round(half <= 0 ? 255 : 255 / (half * 2 * GBA_RATE)))),
    decay: fall(decay), sustain: Math.round(255 * (sustain / 127) ** 2), release: fall(release),
  };
};

/** Una muestra ya sacada: sus puntos de 16 bits y su bucle. */
export interface Wave {
  readonly rate: number;
  readonly loopStart: number | null;
  readonly pcm: Int16Array;
}

const STEP_INDEX = [-1, -1, -1, -1, 2, 4, 6, 8];
/** Los pasos del ADPCM de IMA: cada uno, un 10 % más que el anterior. */
const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];

/** Una muestra de un SWAR (PCM de 8 o 16 bits, o ADPCM). */
export const readWave = (archive: Buffer, index: number): Wave | null => {
  if (index >= archive.readUInt32LE(0x38)) return null;
  const at = archive.readUInt32LE(0x3c + 4 * index);
  const [type, loops, rate] = [archive[at] ?? 0, archive[at + 1] ?? 0, archive.readUInt16LE(at + 2)];
  const [start, length] = [archive.readUInt16LE(at + 6) * 4, archive.readUInt32LE(at + 8) * 4];
  const data = archive.subarray(at + 12, at + 12 + start + length);
  if (type === 0) return { rate, loopStart: loops ? start : null, pcm: Int16Array.from(data, (v) => (v << 24) >> 16) };
  if (type === 1) return { rate, loopStart: loops ? start / 2 : null, pcm: Int16Array.from({ length: data.length >> 1 }, (_, i) => data.readInt16LE(i * 2)) };
  let value = data.readInt16LE(0);
  let step = Math.min(88, data[2] ?? 0);
  const pcm = new Int16Array((data.length - 4) * 2);
  for (let i = 0; i < pcm.length; i++) {
    const nibble = ((data[4 + (i >> 1)] ?? 0) >> ((i & 1) * 4)) & 15;
    const size = STEPS[step] ?? 7;
    const diff = (size >> 3) + (nibble & 1 ? size >> 2 : 0) + (nibble & 2 ? size >> 1 : 0) + (nibble & 4 ? size : 0);
    value = Math.max(-32767, Math.min(32767, nibble & 8 ? value - diff : value + diff));
    step = Math.max(0, Math.min(88, step + (STEP_INDEX[nibble & 7] ?? 0)));
    pcm[i] = value;
  }
  return { rate, loopStart: loops ? Math.max(0, start - 4) * 2 : null, pcm };
};

/** Un WAV de 8 bits, como los del motor. */
export const wavOf = ({ rate, pcm }: Wave): Buffer => {
  const out = Buffer.alloc(44 + pcm.length);
  out.write('RIFF', 0, 'latin1');
  out.writeUInt32LE(36 + pcm.length, 4);
  out.write('WAVEfmt ', 8, 'latin1');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate, 28);
  out.writeUInt16LE(1, 32);
  out.writeUInt16LE(8, 34);
  out.write('data', 36, 'latin1');
  out.writeUInt32LE(pcm.length, 40);
  pcm.forEach((v, i) => out.writeUInt8(Math.max(0, Math.min(255, Math.round(v / 256) + 128)), 44 + i));
  return out;
};

/** La nota (do central) a la que se dibujan los canales de pulso y de ruido. */
const MIDDLE = 60;
const MIDDLE_HZ = 261.63;
/** Un ciclo de la onda cuadrada de DS (de 12,5 % a 87,5 %), repetido para que el bucle no chasque. */
export const pulseWave = (duty: number): Wave => ({
  rate: Math.round(MIDDLE_HZ * 64), loopStart: 0, pcm: Int16Array.from({ length: 64 * 32 }, (_, i) => (i % 64 < (duty + 1) * 8 ? 8000 : -8000)),
});
/** El ruido de DS: el mismo registro de 15 bits que el de la consola. */
export const noiseWave = (): Wave => {
  let bits = 0x7fff;
  let level = 8000;
  return {
    rate: Math.round(MIDDLE_HZ * 32), loopStart: 0,
    pcm: Int16Array.from({ length: 32768 }, (_, i) => {
      if (i % 4 === 0) {
        const low = bits & 1;
        bits >>= 1;
        if (low) bits ^= 0x6000;
        level = low ? -8000 : 8000;
      }
      return level;
    }),
  };
};

/** Lo que toca una pista al recorrerla. */
interface TrackRun {
  readonly events: SongEvent[];
  readonly loop: { readonly start: number; readonly end: number } | null;
  readonly end: number;
}

/** Una canción de DS leída (SSEQ), con sus pistas ya desenrolladas. */
export interface Sequence {
  readonly tempos: readonly (readonly [number, number])[];
  readonly tracks: readonly (readonly SongEvent[])[];
  readonly loopStart: number | null;
  readonly loopEnd: number | null;
  readonly endTick: number;
  /** Los instrumentos que usa, y con qué notas. */
  readonly programs: ReadonlyMap<number, ReadonlySet<number>>;
}

/** Más de esto no lo toca ninguna: corta las que no acaban nunca. */
const MAX_EVENTS = 60_000;

/** Lee una canción. */
export const readSequence = (file: Buffer): Sequence => {
  const base = file.readUInt32LE(0x18);
  const tempos: [number, number][] = [];
  const programs = new Map<number, Set<number>>();
  const starts: { at: number; tick: number }[] = [{ at: base, tick: 0 }];

  /** Recorre una pista. Con `until`, repite su bucle hasta ese momento. */
  const run = (start: { at: number; tick: number }, until: number | null): TrackRun => {
    const events: SongEvent[] = [];
    const seen = new Map<number, number>();
    const calls: number[] = [];
    const loops: { at: number; left: number }[] = [];
    let [at, tick] = [start.at, start.tick];
    let [transpose, wait, program, volume, expression, depth, range] = [0, true, 0, 127, 127, 0, 1];
    let last = tick;
    const put = (kind: Exclude<SongEvent[1], typeof SONG_EVENT.note>, value: number): void => void events.push([tick, kind, value]);
    const byte = (): number => file[at++] ?? 0xff;
    const short = (): number => { at += 2; return file.readInt16LE(at - 2); };
    const three = (): number => { at += 3; return base + file.readUIntLE(at - 3, 3); };
    const long = (): number => {
      let v = 0;
      for (let b = 0x80; b & 0x80;) { b = byte(); v = (v << 7) | (b & 0x7f); }
      return v;
    };
    const loudness = (): void => put(SONG_EVENT.volume, Math.round(((volume / 127) * (expression / 127)) ** 2 * 127));
    const done = (loop: TrackRun['loop']): TrackRun => ({ events, loop, end: Math.max(tick, last) });
    while (events.length < MAX_EVENTS && at < file.length) {
      if (until !== null && tick >= until) return done(null);
      if (!seen.has(at)) seen.set(at, tick);
      let op = byte();
      // Un valor al azar (se coge el del medio) o de una variable: cambia el último dato de la orden que lleva dentro.
      let given: number | null = null;
      let struck: number | null = null;
      if (op === 0xa2) op = byte();
      if (op === 0xa0 || op === 0xa1) {
        const inner = byte();
        if (inner < 0x80) struck = byte();
        given = op === 0xa0 ? Math.round((short() + short()) / 2) : (byte(), 0);
        op = inner;
      }
      const u8 = (): number => (given === null ? byte() : given & 0xff);
      const s8 = (): number => (given === null ? (byte() << 24) >> 24 : given);
      if (op < 0x80) {
        const velocity = struck ?? byte();
        const length = given ?? long();
        const key = Math.max(0, Math.min(127, op + transpose));
        // Un tic después que los cambios de ese mismo momento: el motor toca las notas antes que los cambios que van a la vez.
        if (length > 0) events.push([tick + 1, SONG_EVENT.note, key, Math.max(1, linear(velocity)), length]);
        if (!programs.has(program)) programs.set(program, new Set());
        programs.get(program)?.add(key);
        last = Math.max(last, tick + length);
        if (wait) tick += length;
        continue;
      }
      switch (op) {
        case 0x80: tick += given ?? long(); break;
        case 0x81: program = given ?? long(); put(SONG_EVENT.program, program); break;
        case 0x93: { byte(); const to = three(); if (until === null) starts.push({ at: to, tick }); break; }
        case 0x94: {
          const to = three();
          const from = seen.get(to);
          if (from !== undefined && to < at) {
            if (tick <= from) return done(null);
            if (until === null) return done({ start: from, end: tick });
          }
          at = to;
          break;
        }
        case 0x95: { const to = three(); calls.push(at); at = to; break; }
        case 0xc0: put(SONG_EVENT.pan, u8()); break;
        case 0xc1: volume = u8(); loudness(); break;
        case 0xc2: u8(); break;
        case 0xc3: transpose = s8(); break;
        case 0xc4: put(SONG_EVENT.bend, s8() * 64); break;
        case 0xc5: put(SONG_EVENT.bendRange, u8()); break;
        case 0xc7: wait = u8() !== 0; break;
        // El vibrato: su fuerza (por su alcance) en centésimas y su velocidad, en las unidades del m4a.
        case 0xca: depth = u8(); put(SONG_EVENT.mod, Math.round(depth * range * 0.26)); break;
        case 0xcb: put(SONG_EVENT.lfoSpeed, Math.round(u8() * 1.6)); break;
        case 0xcd: range = u8(); break;
        case 0xd4: loops.push({ at: at + 1, left: u8() }); break;
        case 0xd5: expression = u8(); loudness(); break;
        case 0xe1: if (until === null) tempos.push([tick, Math.round(60_000_000 / Math.max(1, given ?? short()))]); else short(); break;
        case 0xe0: case 0xe3: if (given === null) short(); break;
        case 0xfe: short(); break;
        case 0xfc: {
          const loop = loops.at(-1);
          if (!loop) break;
          // Las repeticiones sin fin (0) son el bucle de la canción.
          if (loop.left === 0) {
            const from = seen.get(loop.at) ?? 0;
            if (until === null) return done(tick > from ? { start: from, end: tick } : null);
            at = loop.at;
          } else if (--loop.left > 0) at = loop.at;
          else loops.pop();
          break;
        }
        case 0xfd: at = calls.pop() ?? file.length; break;
        case 0xff: return done(null);
        default:
          if (op >= 0xb0 && op <= 0xbd) { byte(); if (given === null) short(); } else u8();
      }
    }
    return done(null);
  };

  const runs: TrackRun[] = [];
  for (let i = 0; i < starts.length && i < 16; i++) runs.push(run(starts[i] ?? { at: base, tick: 0 }, null));
  const loops = runs.flatMap((r) => (r.loop ? [r.loop] : []));
  if (loops.length === 0) {
    return { tempos, tracks: runs.map((r) => r.events), loopStart: null, loopEnd: null, endTick: Math.max(...runs.map((r) => r.end)), programs };
  }
  // El bucle más largo manda; las pistas con otro más corto se repiten hasta llenarlo.
  const longest = loops.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
  const loopEnd = Math.max(...loops.map((l) => l.end));
  const tracks = runs.map((r, i) => (r.loop && r.loop.end < loopEnd ? run(starts[i] ?? { at: base, tick: 0 }, loopEnd).events : r.events));
  return { tempos, tracks, loopStart: loopEnd - (longest.end - longest.start), loopEnd, endTick: loopEnd, programs };
};

/** Lo que hay que guardar de las canciones pedidas. */
export interface Soundtrack {
  readonly songs: readonly SongData[];
  readonly voicegroups: Readonly<Record<string, VoicegroupData>>;
  readonly samples: Readonly<Record<string, SampleData>>;
  readonly waves: readonly { readonly name: string; readonly wav: Buffer }[];
}

const NONE: VoiceData = { type: 'none' };

/**
 * Las canciones pedidas (`SEQ_*`), con los instrumentos que usa cada una y nada más: el motor carga todas las muestras de un grupo
 * antes de empezar a tocar.
 */
export const extractSoundtrack = (archive: SoundArchive, wanted: Iterable<string>, missing: (name: string) => void): Soundtrack => {
  const numbers = archive.songs();
  const songs: SongData[] = [];
  const voicegroups: Record<string, VoicegroupData> = {};
  const samples: Record<string, SampleData> = {};
  const waves = new Map<string, Buffer>();

  const addSample = (name: string, wave: Wave, key: number): string => {
    const id = `${name}_${key}`;
    if (!samples[id]) {
      samples[id] = { rate: wave.rate, baseKey: key, loopStart: wave.loopStart, loopEnd: wave.pcm.length };
      waves.set(id, wavOf(wave));
    }
    return id;
  };
  /** Un instrumento simple de un SBNK (10 bytes desde `at`). */
  const voiceAt = (bank: Buffer, record: Buffer, kind: number, at: number): VoiceData => {
    const [index, archiveSlot, key] = [bank.readUInt16LE(at), bank.readUInt16LE(at + 2), bank[at + 4] ?? MIDDLE];
    const env = envelopeOf(bank[at + 5] ?? 127, bank[at + 6] ?? 127, bank[at + 7] ?? 127, bank[at + 8] ?? 127);
    const pan = bank[at + 9] ?? 64;
    const voice = (sample: string): VoiceData => ({ type: 'sample', key, pan: pan === 64 ? 0 : pan, sample, fixed: false, reverse: false, env });
    if (kind === 2) return voice(addSample(`hg_pulse${index & 7}`, pulseWave(index & 7), MIDDLE));
    if (kind === 3) return voice(addSample('hg_noise', noiseWave(), MIDDLE));
    const number = record.readUInt16LE(4 + 2 * archiveSlot);
    const waveRecord = number === 0xffff ? null : archive.record('waves', number);
    const wave = waveRecord ? readWave(archive.file(waveRecord.readUInt16LE(0)), index) : null;
    return wave ? voice(addSample(`hg_${number}_${index}`, wave, key)) : NONE;
  };

  for (const name of [...new Set(wanted)].sort()) {
    const number = numbers.get(name);
    const record = number === undefined ? null : archive.record('sequence', number);
    const bankRecord = record ? archive.record('bank', record.readUInt16LE(4)) : null;
    if (!record || !bankRecord) {
      missing(name);
      continue;
    }
    const sequence = readSequence(archive.file(record.readUInt16LE(0)));
    const bank = archive.file(bankRecord.readUInt16LE(0));
    const id = name.toLowerCase();
    const group = `hg_${id}`;
    const voices: VoiceData[] = [];
    for (const [program, keys] of sequence.programs) {
      while (voices.length <= program) voices.push(NONE);
      if (program >= bank.readUInt32LE(0x38)) continue;
      const entry = bank.readUInt32LE(0x3c + 4 * program);
      const [kind, at] = [entry & 0xff, entry >>> 8];
      if (kind === 0) continue;
      if (kind < 16) {
        voices[program] = voiceAt(bank, bankRecord, kind, at);
        continue;
      }
      // Percusión (una voz por nota) o repartido por tramos: los dos son una tabla de notas.
      const inner: VoiceData[] = [];
      const table = Array.from({ length: 128 }, () => 0);
      const [low, high] = [bank[at] ?? 0, bank[at + 1] ?? 0];
      for (const key of [...keys].sort((a, b) => a - b)) {
        const slot = kind === 16 ? (key >= low && key <= high ? key - low : -1) : [0, 1, 2, 3, 4, 5, 6, 7].findIndex((r) => key <= (bank[at + r] ?? 0));
        if (slot < 0) continue;
        const from = at + (kind === 16 ? 2 : 8) + slot * 12;
        const voice = voiceAt(bank, bankRecord, bank[from] ?? 1, from + 2);
        const same = inner.findIndex((v) => JSON.stringify(v) === JSON.stringify(voice));
        table[key] = same < 0 ? inner.push(voice) - 1 : same;
      }
      voicegroups[`${group}_${program}`] = { offset: 0, voices: inner };
      voices[program] = { type: 'split', group: `${group}_${program}`, table };
    }
    voicegroups[group] = { offset: 0, voices };
    const player = name.startsWith('SEQ_SE_') ? 1 : 0;
    songs.push({
      id, voicegroup: group, volume: loudnessOf(record[6] ?? 127), priority: record[8] ?? 0, ...(player ? { player } : {}), ppq: 48, tempos: sequence.tempos.length > 0 ? sequence.tempos : [[0, 500_000]],
      loopStart: sequence.loopStart, loopEnd: sequence.loopEnd, endTick: sequence.endTick, tracks: sequence.tracks,
    });
  }
  return { songs, voicegroups, samples, waves: [...waves].map(([name, wav]) => ({ name, wav })) };
};
