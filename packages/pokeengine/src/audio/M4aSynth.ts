import { SONG_EVENT, type AudioBank, type CryMode, type CryOptions, type EnvelopeData, type SongData, type SongEvent, type VoiceData } from '@pokejs/core';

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

interface CrySettings {
  readonly length: number;
  readonly release: number;
  readonly pitch: number;
  readonly chorus: number;
  readonly volume: number;
  readonly reverse: boolean;
}

/** Los valores de partida de PlayCryInternal y lo que cambia cada CRY_MODE_* (CRY_VOLUME = 120). */
const CRY_DEFAULTS: CrySettings = { length: 210, release: 0, pitch: 15360, chorus: 0, volume: 120, reverse: false };
const CRY_MODES: Readonly<Record<CryMode, Partial<CrySettings>>> = {
  normal: {},
  doubles: { length: 20, release: 225 },
  encounter: { release: 225, pitch: 15600, chorus: 20, volume: 90 },
  high_pitch: { length: 50, release: 200, pitch: 15800, chorus: 20, volume: 90 },
  echo_start: { length: 25, reverse: true, release: 100, pitch: 15600, chorus: 192, volume: 90 },
  faint: { release: 200, pitch: 14440 },
  echo_end: { release: 220, pitch: 15555, chorus: 192, volume: 70 },
  roar_1: { length: 10, release: 100, pitch: 14848 },
  roar_2: { length: 60, release: 225, pitch: 15616 },
  growl_1: { length: 15, reverse: true, release: 125, pitch: 15200 },
  growl_2: { length: 100, release: 225, pitch: 15200 },
  weak: { pitch: 15000 },
  weak_doubles: { length: 20, release: 225, pitch: 15000 },
  dynamax: { length: 255, release: 255, pitch: 12150, chorus: 200 },
};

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
  /** Lo que se suma a la afinación de sus notas, en centésimas: el LFO y el tono de la canción. */
  detune: GainNode;
  /** Volumen de la pista (CC 7): los canales del Game Boy por `bus` y las muestras por `pcm` (llevan reverberación). */
  bus: GainNode;
  pcm: GainNode;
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
  /** Las muestras de la canción, camino de la reverberación. */
  private readonly pcm: GainNode;
  /** m4aMPlayPitchControl: el tono de toda la canción, en centésimas. */
  private readonly pitch: ConstantSourceNode;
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
    /** Paneo de toda la canción (m4aMPlayPanpotControl), de -64 a 63. */
    private panX = 0,
  ) {
    const ctx = synth.context;
    this.output = ctx.createGain();
    this.output.gain.value = song.volume / 127;
    this.output.connect(destination);
    this.pcm = ctx.createGain();
    this.pcm.gain.value = this.output.gain.value;
    this.pcm.connect(synth.pcmInput(destination));
    if (song.reverb !== undefined) synth.setReverb(song.reverb);
    this.pitch = ctx.createConstantSource();
    this.pitch.offset.value = 0;
    this.pitch.start();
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
      const detune = ctx.createGain();
      lfoDepth.connect(detune);
      this.pitch.connect(detune);
      lfo.start();
      const bus = ctx.createGain();
      bus.gain.value = 100 / 127;
      bus.connect(this.output);
      const pcm = ctx.createGain();
      pcm.gain.value = bus.gain.value;
      pcm.connect(this.pcm);
      return { program: 0, volume: 100, pan: 64, bend: 0, bendRange: 2, mod: 0, lfoSpeed: 22, lfo, lfoDepth, detune, bus, pcm };
    });
  }

  /** m4aMPlayPanpotControl: el lado de las notas que vienen. */
  setPan(pan: number): void { this.panX = pan; }

  /** ¿Ha acabado ya? */
  get isFinished(): boolean {
    return this.finished;
  }

  /** Duración de una pasada de la canción (hasta su último evento), en segundos. */
  get lengthSeconds(): number {
    return this.events[this.events.length - 1]?.time ?? 0;
  }

  /** Empieza a tocar. */
  start(): this {
    this.startAt = this.synth.context.currentTime + 0.05;
    this.timer = setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
    return this;
  }

  /** Avisa cuando acabe; al momento, si ya ha acabado. */
  onEnd(listener: () => void): void {
    if (this.finished) listener();
    else this.endListeners.push(listener);
  }

  /** m4aMPlayVolumeControl (0-256) y m4aMPlayPitchControl (1/256 de semitono), un valor por fotograma. */
  automate(volume: readonly number[], pitch: readonly number[]): void {
    const base = this.song.volume / 127;
    volume.forEach((v, i) => {
      for (const g of [this.output.gain, this.pcm.gain]) g.setValueAtTime((base * v) / 256, this.startAt + i * FRAME);
    });
    pitch.forEach((p, i) => this.pitch.offset.setValueAtTime((p * 100) / 256, this.startAt + i * FRAME));
  }

  /** Para y suelta las notas con su release (fadeMs > 0 = fundido). */
  stop(fadeMs = 0): void {
    if (this.finished) return;
    const now = this.synth.context.currentTime;
    if (fadeMs > 0) {
      // m4aMPlayFadeOut: el volumen baja en 16 pasos iguales.
      for (const g of [this.output.gain, this.pcm.gain]) {
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(0, now + fadeMs / 1000);
      }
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

  /** Sigue por donde se paró. */
  resume(): void {
    if (this.pausedAt === null || this.finished) return;
    this.startAt = this.synth.context.currentTime + 0.05 - this.pausedAt;
    this.pausedAt = null;
    this.timer = setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  /** Acaba del todo: para las notas y avisa. */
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
      setTimeout(() => {
        t.bus.disconnect();
        t.pcm.disconnect();
      }, 500);
    }
    this.pitch.stop();
    setTimeout(() => {
      this.output.disconnect();
      this.pcm.disconnect();
    }, 500);
    for (const l of this.endListeners.splice(0)) l();
  }

  /** Programa las notas de los próximos instantes. */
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

  /** Hace un evento de la canción: nota, volumen, lado, tono… */
  private apply({ track, event }: FlatEvent, at: number): void {
    const state = this.tracks[track];
    if (!state) return;
    const kind = event[1];
    if (kind === SONG_EVENT.note) {
      const [, , key, velocity, duration] = event;
      const seconds = this.durationSeconds(event[0], duration);
      const note = this.synth.playNote(this.song.voicegroup, state, key, velocity, at, seconds, state.bus, state.pcm, this.panX);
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
        state.pcm.gain.setValueAtTime(value / 127, at);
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

  /** Las notas de una pista que suenan en ese momento. */
  private activeOn(track: number, at: number): ActiveNote[] {
    return this.active.filter((n) => n.track === track && n.end > at);
  }

  /** Corta una nota sin que chasque. */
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

  /** Lo que dura una nota en segundos, según el tempo que lleve. */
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

  /** Los instrumentos del juego, leídos una sola vez. */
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

  /** Toca una canción por ese canal. */
  play(song: SongData, destination: AudioNode, loop: boolean, pan = 0): SongPlayer {
    return new SongPlayer(this, song, destination, loop, pan).start();
  }

  /** SetPokemonCryStereo: en mono, las muestras suenan igual por los dos lados. */
  stereo = true;
  private reverbLevel = 0;
  private readonly reverbs = new Map<AudioNode, { input: GainNode; wet: GainNode }>();

  /** m4aSoundMode(reverb): vale para todo lo que suena, hasta que otra canción ponga la suya. */
  setReverb(level: number): void {
    this.reverbLevel = level;
    for (const r of this.reverbs.values()) r.wet.gain.value = level / 256;
  }

  /**
   * Por dónde entran las muestras a un destino. La reverberación del m4a (SoundMainRAM_Reverb) suma a cada muestra lo que
   * salió (los dos lados) hace 7 y hace 6 fotogramas, por reverb / 512, y eso también vuelve a sonar después.
   */
  pcmInput(destination: AudioNode): AudioNode {
    const known = this.reverbs.get(destination);
    if (known) return known.input;
    const ctx = this.context;
    const input = ctx.createGain();
    input.connect(destination);
    const sum = ctx.createGain();
    sum.channelCount = 1;
    sum.channelCountMode = 'explicit';
    const wet = ctx.createGain();
    wet.gain.value = this.reverbLevel / 256;
    input.connect(sum);
    for (const frames of [7, 6]) {
      const delay = ctx.createDelay(0.5);
      delay.delayTime.value = frames * FRAME;
      sum.connect(delay).connect(wet);
    }
    wet.connect(sum);
    wet.connect(destination);
    this.reverbs.set(destination, { input, wet });
    return input;
  }

  private readonly cries = new Set<AudioBufferSourceNode>();

  /** Para los gritos que suenan. */
  stopCries(): void {
    for (const source of this.cries) source.stop();
  }

  /** Las muestras de un grito, sin nada aplicado. */
  async cryWave(species: string): Promise<{ readonly samples: Float32Array; readonly sampleRate: number } | null> {
    const bank = await this.loadBank();
    const path = `cries/${bank.cryAliases?.[species] ?? species}.wav`;
    if (!(await this.decode(path))) return null;
    const buffer = this.ready.get(path);
    return buffer ? { samples: buffer.getChannelData(0), sampleRate: buffer.sampleRate } : null;
  }

  /** Un grito (PlayCryInternal): volumen (0-127), paneo (-64 izquierda … 63 derecha) y modo. Resuelve al acabar. */
  async playCry(species: string, destination: AudioNode, options: CryOptions = {}): Promise<void> {
    const bank = await this.loadBank();
    const cry = bank.cryAliases?.[species] ?? species;
    if (!bank.cries.includes(cry)) return;
    const path = `cries/${cry}.wav`;
    if (!(await this.decode(path))) return;
    const mode = { ...CRY_DEFAULTS, ...CRY_MODES[options.mode ?? 'normal'] };
    const buffer = mode.reverse ? this.reversed(path) : this.ready.get(path);
    if (!buffer) return;
    const ctx = this.context;
    const at = ctx.currentTime;
    const gain = ctx.createGain();
    const peak = (options.volume ?? mode.volume) / 127;
    gain.gain.setValueAtTime(peak, at);
    const pan = this.panner(options.pan ?? 0);
    gain.connect(pan.input);
    pan.output.connect(destination);
    // SetPokemonCryPitch y SetPokemonCryChorus: el tono, y una segunda voz desafinada en 1/64 de semitono.
    const tune = ((mode.pitch + 0x80) >> 1) & 0x7f;
    const key = ((mode.pitch + 0x80) >> 8) & 0x7f;
    const cents = (t: number): number => (key - 60) * 100 + ((t - 0x40) / 64) * 100;
    const voices = [cents(tune), ...(mode.chorus ? [cents((mode.chorus + tune) & 0x7f)] : [])];
    // SetPokemonCryLength: a los `length` fotogramas suelta la nota, que se apaga por release / 256 en cada fotograma.
    const off = at + mode.length * FRAME;
    const tail = mode.release <= 0 ? 0 : mode.release >= 255 ? 2 : (-FRAME / Math.log(mode.release / 256)) * 5;
    if (mode.release <= 0) gain.gain.setTargetAtTime(0, off, 0.003);
    else gain.gain.setTargetAtTime(0, off, tail / 5);
    await Promise.all(
      voices.map((detune) => {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.detune.value = detune;
        source.connect(gain);
        source.start(at);
        source.stop(off + tail + 0.02);
        this.cries.add(source);
        return new Promise<void>((resolve) => {
          source.onended = () => {
            this.cries.delete(source);
            resolve();
          };
          // Sin audio activo no avanza: se cuenta su duración.
          if (ctx.state !== 'running') setTimeout(resolve, Math.min(buffer.duration, mode.length * FRAME + tail) * 1000);
        });
      }),
    );
    gain.disconnect();
    pan.output.disconnect();
  }

  /** Una voz grabada en vez del grito (Chatot_PlayCry): cada vez, con un tono distinto, hasta un cuarto más rápida. */
  async playVoice(samples: Float32Array, rate: number, destination: AudioNode, options: CryOptions = {}): Promise<void> {
    const ctx = this.context;
    // Web Audio no admite tan pocas muestras por segundo: se repite cada una.
    const repeat = Math.ceil(8000 / rate);
    const buffer = ctx.createBuffer(1, samples.length * repeat, rate * repeat);
    buffer.getChannelData(0).forEach((_, i, all) => { all[i] = samples[Math.floor(i / repeat)] ?? 0; });
    const gain = ctx.createGain();
    gain.gain.value = (options.volume ?? CRY_DEFAULTS.volume) / 127;
    const pan = this.panner(options.pan ?? 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 1 + Math.random() / 4;
    source.connect(gain).connect(pan.input);
    pan.output.connect(destination);
    source.start();
    this.cries.add(source);
    await new Promise<void>((resolve) => {
      source.onended = () => resolve();
      // Sin audio activo no avanza (y puede pararse a medias): como mucho, lo que dura y un poco más.
      setTimeout(resolve, buffer.duration * 1000 + (ctx.state === 'running' ? 300 : 0));
    });
    this.cries.delete(source);
    gain.disconnect();
    pan.output.disconnect();
  }

  /**
   * Paneo del m4a (TrkVolPitSet): derecha = (128 + y) / 256 e izquierda = (127 - y) / 256, con y de -128 a 127. Un
   * StereoPanner reparte por potencia, así que se busca su ángulo y se compensa el volumen (en el centro, igual).
   */
  private panner(y: number): { input: GainNode; output: AudioNode } {
    const right = (128 + Math.max(-128, Math.min(127, y))) / 256;
    const left = 1 - right;
    const input = this.context.createGain();
    input.gain.value = Math.hypot(left, right) / Math.SQRT1_2;
    const node = this.context.createStereoPanner();
    node.pan.value = (Math.atan2(right, left) / (Math.PI / 2)) * 2 - 1;
    input.connect(node);
    return { input, output: node };
  }

  /** Programa una nota; devuelve lo necesario para cambiar volumen/afinación mientras suena. */
  playNote(
    group: string,
    track: { readonly program: number; readonly pan: number; readonly bend: number; readonly bendRange: number; readonly detune: GainNode },
    key: number,
    velocity: number,
    at: number,
    duration: number,
    destination: AudioNode,
    pcm: AudioNode = destination,
    panX = 0,
  ): Omit<ActiveNote, 'track'> | null {
    const resolved = this.resolveVoice(group, track.program, key);
    if (!resolved) return null;
    const { voice, playedKey } = resolved;
    if (voice.type === 'none' || voice.type === 'split' || voice.type === 'drums') return null;
    const ctx = this.context;

    const gain = ctx.createGain();
    gain.gain.value = 0;
    // y = pan de la pista × 2 + panX. En mono, las muestras van al centro; los canales del Game Boy solo saben ir a un
    // lado, al otro o a los dos (CgbPan).
    const y = Math.max(-128, Math.min(127, ((voice.pan !== 0 ? voice.pan : track.pan) - 64) * 2 + panX));
    const sampled = voice.type === 'sample';
    const panner = this.panner(sampled ? (this.stereo ? y : 0) : y >= 43 ? 127 : y <= -43 ? -128 : 0);
    gain.connect(panner.input);
    panner.output.connect(sampled ? pcm : destination);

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
    track.detune.connect(source.detune);
    source.connect(gain);

    const peak = typeGain * (velocity / 127);
    const end = applyEnvelope(gain.gain, voice.type === 'sample' ? 'sample' : 'cgb', voice.env, peak, at, duration);
    source.start(at);
    source.stop(end + 0.02);
    source.onended = () => {
      track.detune.disconnect(source.detune);
      gain.disconnect();
      panner.output.disconnect();
    };
    return { start: at, end, gain, detune: source.detune, baseCents, sources: [source] };
  }

  // ----------------------------------------------------------------- voces

  /** El instrumento de esa nota; en los de percusión y los repartidos, cambia con la tecla. */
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

  /** Una muestra de sonido, ya leída. */
  private sample(label: string): Promise<AudioBuffer | null> {
    return this.decode(`samples/${label}.wav`);
  }

  /** Una muestra si ya está leída, del derecho o del revés. */
  private sampleNow(label: string, reverse: boolean): AudioBuffer | null {
    const path = `samples/${label}.wav`;
    return reverse ? this.reversed(path) : this.ready.get(path) ?? null;
  }

  /** La muestra al revés (gCryTable_Reverse y las voces _reverse). */
  private reversed(path: string): AudioBuffer | null {
    const key = `rev:${path}`;
    const ready = this.ready.get(key);
    if (ready) return ready;
    const forward = this.ready.get(path);
    if (!forward) return null;
    const copy = this.context.createBuffer(1, forward.length, forward.sampleRate);
    const src = forward.getChannelData(0);
    const dst = copy.getChannelData(0);
    for (let i = 0; i < src.length; i++) dst[i] = src[src.length - 1 - i] ?? 0;
    this.ready.set(key, copy);
    return copy;
  }

  private readonly ready = new Map<string, AudioBuffer>();

  /** Lee un fichero de sonido una sola vez. */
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

  /** La onda cuadrada de ese ciclo de trabajo. */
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

  /** La onda programable del tercer canal. */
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

  /** El ruido del cuarto canal. */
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

/** La frecuencia de una tecla MIDI (69 = la de 440 Hz). */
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
