import { SONG_EVENT, type AudioBank, type EnvelopeData, type SongData, type SongEvent, type VoiceData } from '@pokejs/core';

/** El m4a de GBA actualiza envolventes y LFO una vez por fotograma (~60 Hz). */
const FRAME = 1 / 59.7275;
/** Cuánto por delante se programan las notas, y cada cuánto se rellena. */
const LOOKAHEAD = 0.6;
const TICK_MS = 100;
/** Mezcla: los canales del Game Boy suenan más fuerte que las muestras. */
const CGB_GAIN = 0.32;
const SAMPLE_GAIN = 0.9;

export interface AudioAssets {
  bank(): Promise<AudioBank>;
  song(id: string): Promise<SongData>;
  /** Bytes de un WAV: muestras (`samples/<label>.wav`) o gritos (`cries/<especie>.wav`). */
  wav(path: string): Promise<ArrayBuffer>;
}

interface TrackState {
  program: number;
  volume: number;
  pan: number;
  bend: number;
  bendRange: number;
  mod: number;
  lfoSpeed: number;
  lfo: OscillatorNode;
  lfoDepth: GainNode;
  /** Volumen de la pista (CC 7): todas sus notas pasan por aquí. */
  bus: GainNode;
}

interface ActiveNote {
  readonly track: number;
  readonly start: number;
  readonly end: number;
  readonly gain: GainNode;
  readonly detune: AudioParam;
  readonly baseCents: number;
  readonly sources: AudioScheduledSourceNode[];
}

interface FlatEvent {
  readonly time: number;
  readonly tick: number;
  readonly track: number;
  readonly event: SongEvent;
}

/** Una canción sonando (música, fanfarria o efecto). */
export class SongPlayer {
  private readonly output: GainNode;
  private readonly tracks: TrackState[];
  private readonly events: readonly FlatEvent[];
  private readonly loopStartIndex: number;
  private readonly loopSeconds: number;
  private readonly loopEndTime: number;
  private readonly endTime: number;
  private cursor = 0;
  private offset = 0;
  private startAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private active: ActiveNote[] = [];
  private pausedAt: number | null = null;
  private finished = false;
  private readonly endListeners: (() => void)[] = [];

  constructor(
    private readonly synth: M4aSynth,
    readonly song: SongData,
    destination: AudioNode,
    loop: boolean,
  ) {
    const ctx = synth.context;
    this.output = ctx.createGain();
    this.output.gain.value = song.volume / 127;
    this.output.connect(destination);
    const toSeconds = secondsOfTick(song);
    this.events = song.tracks
      .flatMap((events, track) => events.map((event) => ({ time: toSeconds(event[0]), tick: event[0], track, event })))
      .sort((a, b) => a.time - b.time || a.event[1] - b.event[1]);
    const hasLoop = loop && song.loopStart !== null && song.loopEnd !== null && song.loopEnd > song.loopStart;
    this.loopStartIndex = hasLoop ? this.events.findIndex((e) => e.tick >= (song.loopStart ?? 0)) : -1;
    this.loopEndTime = hasLoop ? toSeconds(song.loopEnd ?? 0) : Infinity;
    this.loopSeconds = hasLoop ? this.loopEndTime - toSeconds(song.loopStart ?? 0) : 0;
    this.endTime = toSeconds(song.endTick);
    this.tracks = song.tracks.map(() => {
      const lfo = ctx.createOscillator();
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0;
      lfo.frequency.value = (22 * 60) / 256;
      lfo.connect(lfoDepth);
      lfo.start();
      const bus = ctx.createGain();
      bus.gain.value = 100 / 127;
      bus.connect(this.output);
      return { program: 0, volume: 100, pan: 64, bend: 0, bendRange: 2, mod: 0, lfoSpeed: 22, lfo, lfoDepth, bus };
    });
  }

  get isFinished(): boolean {
    return this.finished;
  }

  /** Duración de una pasada de la canción (hasta su último evento), en segundos. */
  get lengthSeconds(): number {
    return this.events[this.events.length - 1]?.time ?? 0;
  }

  start(): this {
    this.startAt = this.synth.context.currentTime + 0.05;
    this.timer = setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
    return this;
  }

  onEnd(listener: () => void): void {
    if (this.finished) listener();
    else this.endListeners.push(listener);
  }

  /** Para y suelta las notas con su release (fadeMs > 0 = fundido). */
  stop(fadeMs = 0): void {
    if (this.finished) return;
    const now = this.synth.context.currentTime;
    if (fadeMs > 0) {
      this.output.gain.setTargetAtTime(0, now, fadeMs / 4000);
      setTimeout(() => this.halt(), fadeMs + 50);
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      return;
    }
    this.halt();
  }

  /** Pausa (las fanfarrias pausan la música) y la reanuda desde el mismo punto. */
  pause(): void {
    if (this.pausedAt !== null || this.finished) return;
    const now = this.synth.context.currentTime;
    this.pausedAt = now - this.startAt;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    // Se vuelve a programar desde el primer evento que aún no había sonado.
    const songTime = this.pausedAt;
    let rewind = this.cursor;
    while (rewind > 0) {
      const prev = this.events[rewind - 1];
      if (!prev || prev.time + this.offset < songTime) break;
      rewind--;
    }
    this.cursor = rewind;
    for (const note of this.active) this.cut(note, now);
    this.active = [];
  }

  resume(): void {
    if (this.pausedAt === null || this.finished) return;
    this.startAt = this.synth.context.currentTime + 0.05 - this.pausedAt;
    this.pausedAt = null;
    this.timer = setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  private halt(): void {
    if (this.finished) return;
    this.finished = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const now = this.synth.context.currentTime;
    for (const note of this.active) this.cut(note, now);
    this.active = [];
    for (const t of this.tracks) {
      t.lfo.stop();
      t.lfo.disconnect();
      setTimeout(() => t.bus.disconnect(), 500);
    }
    setTimeout(() => this.output.disconnect(), 500);
    for (const l of this.endListeners.splice(0)) l();
  }

  private schedule(): void {
    const ctx = this.synth.context;
    const horizon = ctx.currentTime + LOOKAHEAD - this.startAt;
    this.active = this.active.filter((n) => n.end > ctx.currentTime - 1);
    for (;;) {
      const next = this.events[this.cursor];
      const songTime = next ? next.time + this.offset : Infinity;
      if (this.loopStartIndex >= 0 && (next === undefined || next.time >= this.loopEndTime)) {
        if (this.loopEndTime + this.offset > horizon) return;
        this.cursor = this.loopStartIndex;
        this.offset += this.loopSeconds;
        continue;
      }
      if (!next) {
        if (this.endTime + this.offset <= ctx.currentTime - this.startAt) this.halt();
        return;
      }
      if (songTime > horizon) return;
      this.cursor++;
      this.apply(next, this.startAt + songTime);
    }
  }

  private apply({ track, event }: FlatEvent, at: number): void {
    const state = this.tracks[track];
    if (!state) return;
    const kind = event[1];
    if (kind === SONG_EVENT.note) {
      const [, , key, velocity, duration] = event;
      const seconds = this.durationSeconds(event[0], duration);
      const note = this.synth.playNote(this.song.voicegroup, state, key, velocity, at, seconds, state.bus);
      if (note) this.active.push({ ...note, track });
      return;
    }
    const value = event[2];
    switch (kind) {
      case SONG_EVENT.program:
        state.program = value;
        return;
      case SONG_EVENT.volume:
        state.volume = value;
        state.bus.gain.setValueAtTime(value / 127, at);
        return;
      case SONG_EVENT.pan:
        state.pan = value;
        return;
      case SONG_EVENT.bend:
      case SONG_EVENT.bendRange: {
        if (kind === SONG_EVENT.bend) state.bend = value;
        else state.bendRange = value;
        const cents = (state.bend / 8192) * state.bendRange * 100;
        for (const n of this.activeOn(track, at)) n.detune.setValueAtTime(n.baseCents + cents, at);
        return;
      }
      case SONG_EVENT.mod:
        state.mod = value;
        state.lfoDepth.gain.setValueAtTime(value * 3, at);
        return;
      case SONG_EVENT.lfoSpeed:
        state.lfoSpeed = value;
        state.lfo.frequency.setValueAtTime(Math.max(0.1, (value * 60) / 256), at);
        return;
      default:
        return;
    }
  }

  private activeOn(track: number, at: number): ActiveNote[] {
    return this.active.filter((n) => n.track === track && n.end > at);
  }

  private cut(note: ActiveNote, at: number): void {
    note.gain.gain.cancelScheduledValues(at);
    note.gain.gain.setTargetAtTime(0, at, 0.01);
    for (const s of note.sources) {
      try {
        s.stop(at + 0.05);
      } catch {
        /* ya parada */
      }
    }
  }

  private durationSeconds(tick: number, ticks: number): number {
    const toSeconds = secondsOfTick(this.song);
    return Math.max(0.01, toSeconds(tick + ticks) - toSeconds(tick));
  }
}

/** Convierte ticks a segundos con el mapa de tempos de la canción. */
const secondsOfTick = (song: SongData): ((tick: number) => number) => {
  const tempos = song.tempos.length > 0 ? song.tempos : [[0, 500_000] as const];
  const marks: { tick: number; seconds: number; perTick: number }[] = [];
  let seconds = 0;
  for (let i = 0; i < tempos.length; i++) {
    const [tick, us] = tempos[i] ?? [0, 500_000];
    const prev = marks[marks.length - 1];
    if (prev) seconds += (tick - prev.tick) * prev.perTick;
    marks.push({ tick, seconds, perTick: us / 1e6 / song.ppq });
  }
  return (tick) => {
    let mark = marks[0];
    for (const m of marks) if (m.tick <= tick) mark = m;
    if (!mark) return 0;
    return mark.seconds + (tick - mark.tick) * mark.perTick;
  };
};

/**
 * Sintetizador al estilo del motor m4a de GBA: muestras (direct sound) con su
 * bucle y envolvente, y los canales del Game Boy (pulso, onda programable y
 * ruido). Reproduce las canciones que exporta el data-pipeline.
 */
export class M4aSynth {
  private bank: AudioBank | null = null;
  private bankLoading: Promise<AudioBank> | null = null;
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly waves = new Map<string, AudioBuffer>();
  private readonly pulses = new Map<number, PeriodicWave>();
  private noise: AudioBuffer | null = null;

  constructor(readonly context: AudioContext, private readonly assets: AudioAssets) {}

  async loadBank(): Promise<AudioBank> {
    if (this.bank) return this.bank;
    this.bankLoading ??= this.assets.bank().then((b) => (this.bank = b));
    return this.bankLoading;
  }

  /** Carga la canción y las muestras que necesita su voicegroup. */
  async prepare(id: string): Promise<SongData | null> {
    const bank = await this.loadBank();
    if (!bank.songs.includes(id)) return null;
    const song = await this.assets.song(id);
    const labels = new Set<string>();
    const visit = (group: string, seen: Set<string>) => {
      if (seen.has(group)) return;
      seen.add(group);
      for (const v of bank.voicegroups[group]?.voices ?? []) {
        if (v.type === 'sample') labels.add(v.sample);
        if (v.type === 'split' || v.type === 'drums') visit(v.group, seen);
      }
    };
    visit(song.voicegroup, new Set());
    await Promise.all([...labels].map((l) => this.sample(l)));
    return song;
  }

  play(song: SongData, destination: AudioNode, loop: boolean): SongPlayer {
    return new SongPlayer(this, song, destination, loop).start();
  }

  /** `options`: volumen (0-127) y paneo (-64 izquierda … 63 derecha), como PlayCry_NormalNoDucking. */
  async playCry(species: string, destination: AudioNode, options?: { readonly volume?: number; readonly pan?: number }): Promise<void> {
    const bank = await this.loadBank();
    const cry = bank.cryAliases?.[species] ?? species;
    if (!bank.cries.includes(cry)) return;
    const buffer = await this.decode(`cries/${cry}.wav`);
    if (!buffer) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    if (options?.volume !== undefined || options?.pan !== undefined) {
      const gain = this.context.createGain();
      gain.gain.value = (options.volume ?? 127) / 127;
      const panner = this.context.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, (options.pan ?? 0) / 64));
      source.connect(gain).connect(panner).connect(destination);
    } else source.connect(destination);
    source.start();
    await new Promise<void>((resolve) => {
      source.onended = () => resolve();
    });
  }

  /** Programa una nota; devuelve lo necesario para cambiar volumen/afinación mientras suena. */
  playNote(
    group: string,
    track: { readonly program: number; readonly pan: number; readonly bend: number; readonly bendRange: number; readonly lfoDepth: GainNode },
    key: number,
    velocity: number,
    at: number,
    duration: number,
    destination: AudioNode,
  ): Omit<ActiveNote, 'track'> | null {
    const resolved = this.resolveVoice(group, track.program, key);
    if (!resolved) return null;
    const { voice, playedKey } = resolved;
    if (voice.type === 'none' || voice.type === 'split' || voice.type === 'drums') return null;
    const ctx = this.context;

    const gain = ctx.createGain();
    gain.gain.value = 0;
    const panner = ctx.createStereoPanner();
    const panValue = voice.pan !== 0 ? voice.pan : track.pan;
    panner.pan.value = Math.max(-1, Math.min(1, (panValue - 64) / 64));
    gain.connect(panner).connect(destination);

    const bendCents = (track.bend / 8192) * track.bendRange * 100;
    let source: AudioBufferSourceNode | OscillatorNode;
    let baseCents = 0;
    let typeGain = CGB_GAIN;
    if (voice.type === 'sample') {
      const sample = this.bank?.samples[voice.sample];
      const buffer = this.sampleNow(voice.sample, voice.reverse);
      if (!sample || !buffer) return null;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      if (sample.loopStart !== null && !voice.reverse) {
        src.loop = true;
        src.loopStart = sample.loopStart / sample.rate;
        src.loopEnd = sample.loopEnd / sample.rate;
      }
      baseCents = voice.fixed ? 0 : (playedKey - sample.baseKey) * 100;
      source = src;
      typeGain = SAMPLE_GAIN;
    } else if (voice.type === 'square') {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(this.pulse(voice.duty));
      osc.frequency.value = midiFrequency(playedKey);
      source = osc;
    } else if (voice.type === 'wave') {
      const src = ctx.createBufferSource();
      src.buffer = this.waveBuffer(voice.wave);
      src.loop = true;
      // 32 muestras por ciclo.
      src.playbackRate.value = (midiFrequency(playedKey) * 32) / ctx.sampleRate;
      source = src;
    } else {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer();
      src.loop = true;
      src.playbackRate.value = Math.max(0.05, Math.min(4, 2 ** ((playedKey - 60) / 12)));
      source = src;
    }
    source.detune.value = baseCents + bendCents;
    track.lfoDepth.connect(source.detune);
    source.connect(gain);

    const peak = typeGain * (velocity / 127);
    const end = applyEnvelope(gain.gain, voice.type === 'sample' ? 'sample' : 'cgb', voice.env, peak, at, duration);
    source.start(at);
    source.stop(end + 0.02);
    source.onended = () => {
      track.lfoDepth.disconnect(source.detune);
      gain.disconnect();
      panner.disconnect();
    };
    return { start: at, end, gain, detune: source.detune, baseCents, sources: [source] };
  }

  // ----------------------------------------------------------------- voces

  private resolveVoice(group: string, program: number, key: number): { voice: VoiceData; playedKey: number } | null {
    const bank = this.bank;
    const root = bank?.voicegroups[group];
    if (!bank || !root) return null;
    const voice = root.voices[program - root.offset];
    if (!voice) return null;
    if (voice.type === 'split') {
      const sub = bank.voicegroups[voice.group];
      const index = voice.table[key] ?? 0;
      const inner = sub?.voices[index - (sub?.offset ?? 0)];
      return inner ? { voice: inner, playedKey: key } : null;
    }
    if (voice.type === 'drums') {
      const sub = bank.voicegroups[voice.group];
      const inner = sub?.voices[key - (sub?.offset ?? 0)];
      // En una batería cada nota es un instrumento que suena a su propia nota base.
      return inner && inner.type !== 'split' && inner.type !== 'drums' && inner.type !== 'none'
        ? { voice: inner, playedKey: inner.key }
        : null;
    }
    return { voice, playedKey: key };
  }

  private sample(label: string): Promise<AudioBuffer | null> {
    return this.decode(`samples/${label}.wav`);
  }

  private sampleNow(label: string, reverse: boolean): AudioBuffer | null {
    const cacheKey = reverse ? `rev:${label}` : `samples/${label}.wav`;
    const ready = this.ready.get(cacheKey);
    if (ready || !reverse) return ready ?? null;
    const forward = this.ready.get(`samples/${label}.wav`);
    if (!forward) return null;
    const copy = this.context.createBuffer(1, forward.length, forward.sampleRate);
    const src = forward.getChannelData(0);
    const dst = copy.getChannelData(0);
    for (let i = 0; i < src.length; i++) dst[i] = src[src.length - 1 - i] ?? 0;
    this.ready.set(cacheKey, copy);
    return copy;
  }

  private readonly ready = new Map<string, AudioBuffer>();

  private decode(path: string): Promise<AudioBuffer | null> {
    let pending = this.buffers.get(path);
    if (!pending) {
      pending = this.assets
        .wav(path)
        .then((bytes) => this.context.decodeAudioData(bytes))
        .then((buffer) => {
          this.ready.set(path, buffer);
          return buffer;
        })
        .catch(() => null);
      this.buffers.set(path, pending);
    }
    return pending;
  }

  private pulse(duty: number): PeriodicWave {
    let wave = this.pulses.get(duty);
    if (!wave) {
      // Ciclos de trabajo del Game Boy: 12,5 %, 25 %, 50 %, 75 %.
      const d = [0.125, 0.25, 0.5, 0.75][duty] ?? 0.5;
      const n = 64;
      const real = new Float32Array(n);
      const imag = new Float32Array(n);
      for (let k = 1; k < n; k++) {
        real[k] = (2 / (k * Math.PI)) * Math.sin(2 * Math.PI * k * d);
        imag[k] = (2 / (k * Math.PI)) * (1 - Math.cos(2 * Math.PI * k * d));
      }
      wave = this.context.createPeriodicWave(real, imag);
      this.pulses.set(duty, wave);
    }
    return wave;
  }

  private waveBuffer(samples: readonly number[]): AudioBuffer {
    const key = samples.join(',');
    let buffer = this.waves.get(key);
    if (!buffer) {
      buffer = this.context.createBuffer(1, 32, this.context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < 32; i++) data[i] = ((samples[i] ?? 8) - 7.5) / 7.5;
      this.waves.set(key, buffer);
    }
    return buffer;
  }

  private noiseBuffer(): AudioBuffer {
    if (!this.noise) {
      const length = this.context.sampleRate;
      this.noise = this.context.createBuffer(1, length, this.context.sampleRate);
      const data = this.noise.getChannelData(0);
      // LFSR de 15 bits del Game Boy.
      let lfsr = 0x7fff;
      for (let i = 0; i < length; i++) {
        const bit = (lfsr ^ (lfsr >> 1)) & 1;
        lfsr = (lfsr >> 1) | (bit << 14);
        data[i] = lfsr & 1 ? 0.6 : -0.6;
      }
    }
    return this.noise;
  }
}

const midiFrequency = (key: number): number => 440 * 2 ** ((key - 69) / 12);

/**
 * Envolvente ADSR del m4a. Muestras: ataque suma `attack`/255 por fotograma,
 * decay y release multiplican por x/256 por fotograma. Canales del Game Boy:
 * pasos de 1/15 cada `n` fotogramas (0 = inmediato). Devuelve cuándo acaba.
 */
const applyEnvelope = (param: AudioParam, kind: 'sample' | 'cgb', env: EnvelopeData, peak: number, at: number, duration: number): number => {
  let attackTime: number;
  let sustainLevel: number;
  let decayTau: number;
  let releaseTau: number;
  if (kind === 'sample') {
    attackTime = env.attack >= 255 || env.attack === 0 ? 0 : Math.ceil(255 / env.attack) * FRAME;
    sustainLevel = env.sustain / 255;
    decayTau = env.decay <= 0 ? 0 : env.decay >= 256 ? Infinity : -FRAME / Math.log(env.decay / 256);
    releaseTau = env.release <= 0 ? 0 : env.release >= 256 ? 1 : -FRAME / Math.log(env.release / 256);
  } else {
    attackTime = env.attack * 15 * FRAME;
    sustainLevel = env.sustain / 15;
    decayTau = env.decay === 0 ? 0 : (env.decay * 15 * FRAME) / 3;
    releaseTau = env.release === 0 ? 0 : (env.release * 15 * FRAME) / 3;
  }
  const noteOff = at + duration;
  param.setValueAtTime(0, at);
  if (attackTime > 0) param.linearRampToValueAtTime(peak, Math.min(noteOff, at + attackTime));
  else param.setValueAtTime(peak, at);
  const decayStart = at + attackTime;
  if (decayStart < noteOff && sustainLevel < 1) {
    if (decayTau === 0) param.setValueAtTime(peak * sustainLevel, decayStart);
    else if (Number.isFinite(decayTau)) param.setTargetAtTime(peak * sustainLevel, decayStart, decayTau);
  }
  if (releaseTau === 0) {
    param.setTargetAtTime(0, noteOff, 0.005);
    return noteOff + 0.03;
  }
  param.setTargetAtTime(0, noteOff, releaseTau);
  return noteOff + Math.min(4, releaseTau * 5);
};
