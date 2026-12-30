import Phaser from 'phaser';
import { VOICE, decodeVoice, type AudioBank, type CryMode, type CryOptions, type CryWave, type IAudioPort, type SongData, type SoundEffect, type VoiceCry } from '@pokejs/core';
import { recordSecond } from '../audio/recordSecond';
import { M4aSynth, type AudioAssets, type SongPlayer } from '../audio/M4aSynth';

/** Efectos del motor -> efectos (se_*) o fanfarrias (mus_*) del juego. */
const SFX: Readonly<Record<SoundEffect, string | null>> = {
  select: 'se_select',
  bump: 'se_wall_hit',
  cut: 'se_m_cut',
  rock_smash: 'se_m_rock_throw',
  ledge_jump: 'se_ledge',
  door: 'se_door',
  encounter: null,
  hit_normal: 'se_effective',
  hit_super_effective: 'se_super_effective',
  hit_not_very_effective: 'se_not_effective',
  faint: 'se_faint',
  level_up: 'mus_level_up',
  ball_throw: 'se_ball_throw',
  ball_shake: 'se_ball',
  catch: null,
  flee: 'se_flee',
  save: 'se_save',
};

/** Las maneras de gritar en las que suena la voz grabada. */
const VOICE_MODES: ReadonlySet<CryMode> = new Set(['normal', 'doubles', 'encounter', 'faint']);

/** Lee los ficheros que genera el data-pipeline en `<base>/audio/`. */
export const fetchAudioAssets = (baseUrl: string): AudioAssets => {
  const json = <T>(path: string): Promise<T> =>
    fetch(`${baseUrl}/audio/${path}`).then((r) => {
      if (!r.ok) throw new Error(`No se pudo cargar ${path}`);
      return r.json() as Promise<T>;
    });
  return {
    bank: () => json<AudioBank>('bank.json').catch(() => ({ voicegroups: {}, samples: {}, songs: [], cries: [] })),
    song: (id) => json<SongData>(`songs/${id}.json`),
    wav: (path) =>
      fetch(`${baseUrl}/audio/${path}`).then((r) => {
        if (!r.ok) throw new Error(`No se pudo cargar ${path}`);
        return r.arrayBuffer();
      }),
  };
};

/**
 * IAudioPort sobre Web Audio (el contexto de Phaser, que se desbloquea con la
 * primera pulsación): la música y los efectos del juego original con un
 * sintetizador al estilo m4a. Sin Web Audio, todo queda en silencio.
 */
export class PhaserAudio implements IAudioPort {
  private readonly synth: M4aSynth | null;
  private readonly musicBus: GainNode | null;
  private readonly sfxBus: GainNode | null;
  private music: { id: string; player: SongPlayer | null } | null = null;
  /** Pedido de música más reciente: si llega otro mientras carga, el anterior se descarta. */
  private musicRequest = 0;
  /** Los reproductores de efectos (SE1, SE2 y SE3): cada uno toca una canción. */
  private readonly sfx = new Map<number, SongPlayer>();
  /** La última petición de cada reproductor, para que una carga lenta no pise a otra más nueva. */
  private soundRequest = 0;
  private readonly soundRequests = new Map<string, number>();
  /** Baja la música mientras suena un grito. */
  private readonly duck: GainNode | null;
  private ducking = 0;
  private fanfares = 0;
  private readonly musicFade: GainNode | null;

  /** `voice`: la voz grabada de la partida, si hay. */
  constructor(game: Phaser.Game, assetsBaseUrl: string, private readonly voice: () => VoiceCry | undefined = () => undefined) {
    const manager = game.sound;
    const context = manager instanceof Phaser.Sound.WebAudioSoundManager ? manager.context : null;
    if (context) {
      const destination = manager instanceof Phaser.Sound.WebAudioSoundManager ? manager.masterVolumeNode : context.destination;
      this.musicBus = context.createGain();
      this.sfxBus = context.createGain();
      this.musicBus.gain.value = 0.6;
      this.sfxBus.gain.value = 0.8;
      this.musicBus.connect(destination);
      // La música (no las fanfarrias) pasa por su propio volumen de fundido (fadeoutbgm / fadeinbgm).
      this.musicFade = context.createGain();
      this.duck = context.createGain();
      this.musicFade.connect(this.duck).connect(this.musicBus);
      this.sfxBus.connect(destination);
      this.synth = new M4aSynth(context, fetchAudioAssets(assetsBaseUrl));
      void this.synth.loadBank();
    } else {
      this.synth = null;
      this.musicBus = null;
      this.sfxBus = null;
      this.musicFade = null;
      this.duck = null;
    }
  }

  /** Pone una música; si ya es la que suena, no hace nada. */
  playMusic(trackId: string, options?: { readonly loop?: boolean; readonly fadeMs?: number }): void {
    if (this.music?.id === trackId) return;
    // FadeOutAndPlayNewMapMusic: la nueva empieza cuando la anterior se ha apagado del todo.
    if (this.music) this.stopMusic(options?.fadeMs ?? 0);
    const wait = Math.max(0, this.fadingUntil - Date.now());
    const synth = this.synth;
    const bus = this.musicFade ?? this.musicBus;
    // Una canción nueva suena a volumen normal aunque la anterior se fundiera.
    if (!synth || !bus) return;
    const request = ++this.musicRequest;
    const current: { id: string; player: SongPlayer | null } = { id: trackId, player: null };
    this.music = current;
    const faded = wait > 0 ? new Promise((done) => setTimeout(done, wait)) : null;
    void Promise.all([synth.prepare(trackId), faded]).then(([song]) => {
      if (!song || request !== this.musicRequest) return;
      if (this.musicFade) {
        this.musicFade.gain.cancelScheduledValues(synth.context.currentTime);
        this.musicFade.gain.value = 1;
      }
      current.player = synth.play(song, bus, options?.loop ?? true);
      if (this.fanfares > 0) current.player.pause();
    });
  }

  /** Espera a que acabe la música que suena. */
  waitMusicEnd(): Promise<void> {
    const current = this.music;
    return new Promise((resolve) => {
      const attach = (): void => {
        if (this.music !== current) return;
        if (!current?.player) {
          setTimeout(attach, 100);
          return;
        }
        current.player.onEnd(() => {
          if (this.music === current) resolve();
        });
        // Sin audio activo (el navegador aún no lo ha permitido) la canción no avanza: se cuenta su duración.
        if (this.synth?.context.state !== 'running') {
          setTimeout(() => {
            if (this.music === current) resolve();
          }, current.player.lengthSeconds * 1000);
        }
      };
      attach();
    });
  }

  /** Baja o sube poco a poco el volumen de la música, sin pararla. */
  async fadeMusic(direction: 'out' | 'in', durationMs: number): Promise<void> {
    const gain = this.musicFade?.gain;
    const context = this.synth?.context;
    if (gain && context) {
      const now = context.currentTime;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(direction === 'out' ? 0 : 1, now + durationMs / 1000);
      if (direction === 'in') this.music?.player?.resume();
    }
    await new Promise((resolve) => setTimeout(resolve, durationMs));
    if (direction === 'out') this.music?.player?.pause();
  }

  /** Hasta cuándo se está apagando la música anterior (FadeOutBGM): la siguiente espera. */
  private fadingUntil = 0;

  /** Apaga poco a poco la música, salvo que sea esa. */
  fadeOutUnless(trackId: string | null, fadeMs: number): void {
    if (this.music && this.music.id !== trackId) this.stopMusic(fadeMs);
  }

  /** Para la música, de golpe o en ese tiempo. */
  stopMusic(fadeMs = 0): void {
    this.musicRequest++;
    if (this.music?.player || fadeMs === 0) this.fadingUntil = fadeMs > 0 ? Date.now() + fadeMs : 0;
    this.music?.player?.stop(fadeMs);
    this.music = null;
  }

  /** Hace sonar un efecto por su papel (cursor, choque…); cada juego dice cuál es. */
  playSfx(effect: SoundEffect): void {
    const id = SFX[effect];
    if (!id) return;
    if (id.startsWith('mus_')) void this.playFanfare(id);
    else this.playSound(id);
  }

  /** Hace sonar un efecto por su nombre. `pan`: de −1 (izquierda) a 1 (derecha). */
  playSound(soundId: string, options?: { readonly pan?: number }): void {
    const synth = this.synth;
    const bus = this.sfxBus;
    if (!synth || !bus) return;
    const request = ++this.soundRequest;
    this.soundRequests.set(soundId, request);
    void synth.prepare(soundId).then((song) => {
      // Se ha parado mientras cargaba.
      if (!song || this.soundRequests.get(soundId) === undefined) return;
      const slot = song.player ?? 1;
      const current = this.sfx.get(slot);
      // Un efecto nuevo corta al de su reproductor salvo que este tenga más prioridad (como en el m4a).
      if (current && !current.isFinished && current.song.priority > song.priority) return;
      current?.stop();
      this.sfx.set(slot, synth.play(song, bus, true, options?.pan ?? 0));
    });
  }

  /** Canta una sílaba con ese volumen y ese tono (el bardo). */
  sing(songId: string, volume: readonly number[], pitch: readonly number[]): void {
    const synth = this.synth;
    const bus = this.sfxBus;
    if (!synth || !bus) return;
    void synth.prepare(songId).then((song) => {
      if (!song) return;
      const slot = song.player ?? 2;
      this.sfx.get(slot)?.stop();
      const player = synth.play(song, bus, true);
      player.automate(volume, pitch);
      this.sfx.set(slot, player);
      setTimeout(() => player.stop(), (volume.length * 1000) / 60);
    });
  }

  /** Carga sonidos antes de que hagan falta (los fonemas del bardo tienen que entrar a tiempo). */
  async preload(ids: readonly string[]): Promise<void> {
    await Promise.all(ids.map((id) => this.synth?.prepare(id)));
  }

  /** Para un efecto o, sin decir cuál, todos. */
  stopSound(soundId?: string): void {
    if (soundId) this.soundRequests.delete(soundId);
    for (const [slot, player] of this.sfx) {
      if (soundId ? player.song.id === soundId : slot !== 3) player.stop();
    }
  }

  /** ¿Suena algún efecto? (IsSEPlaying). */
  soundsPlaying(): boolean {
    for (const [slot, player] of this.sfx) if (slot !== 3 && !player.isFinished) return true;
    return false;
  }

  /** Mueve de lado los efectos que suenan. */
  panSounds(pan: number): void {
    for (const [slot, player] of this.sfx) if (slot !== 3 && !player.isFinished) player.setPan(pan);
  }

  /** Sonido en estéreo o en mono. */
  setStereo(on: boolean): void {
    if (this.synth) this.synth.stereo = on;
  }

  /** Toca una fanfarria callando la música y espera a que acabe. */
  async playFanfare(trackId: string): Promise<void> {
    const synth = this.synth;
    const bus = this.musicBus;
    if (!synth || !bus) return;
    const song = await synth.prepare(trackId);
    if (!song) return;
    this.fanfares++;
    this.music?.player?.pause();
    await new Promise<void>((resolve) => synth.play(song, bus, false).onEnd(resolve));
    this.fanfares--;
    if (this.fanfares === 0) this.music?.player?.resume();
  }

  /** Hace sonar el grito de una especie. `options`: tono, volumen, lado y forma de sonar. */
  async playCry(speciesId: string, options?: CryOptions): Promise<void> {
    if (!this.synth || !this.sfxBus) return;
    // PlayCry_Normal: la música a 85/256 hasta que acaba (Task_DuckBGMForPokemonCry).
    const ducks = options?.volume === undefined && options?.mode !== 'doubles' && options?.mode !== 'weak_doubles';
    const gain = ducks ? this.duck?.gain : undefined;
    if (gain) {
      this.ducking++;
      gain.value = 85 / 256;
    }
    try {
      // Con la voz del jugador grita solo quien la ha aprendido, y no en los gritos cambiados (Chatot_CryPatternUsesRecording).
      const voice = this.voice();
      const recorded = voice?.species === speciesId && !options?.original && VOICE_MODES.has(options?.mode ?? 'normal');
      await (recorded ? this.synth.playVoice(decodeVoice(voice.data), VOICE.rate, this.synth.pcmInput(this.sfxBus), options) : this.synth.playCry(speciesId, this.synth.pcmInput(this.sfxBus), options));
    } finally {
      if (gain && --this.ducking === 0) gain.value = this.restingLevel;
    }
  }

  private microphone: MediaStream | null = null;

  /** Pide el micrófono; el navegador pregunta al jugador la primera vez. */
  async openMicrophone(): Promise<boolean> {
    // Sin él (o sin permiso) no se graba nada. Fuera de https, el navegador ni lo ofrece.
    this.microphone = this.synth ? await (globalThis.navigator?.mediaDevices?.getUserMedia({ audio: true }) ?? Promise.resolve(null)).catch(() => null) : null;
    return this.microphone !== null;
  }

  /** Graba un segundo con el micrófono y lo suelta. */
  async recordVoice(): Promise<Float32Array | null> {
    if (!this.microphone) await this.openMicrophone();
    const stream = this.microphone;
    this.microphone = null;
    if (!stream || !this.synth) return null;
    try {
      return await recordSecond(stream, this.synth.context);
    } catch {
      return null;
    } finally {
      for (const track of stream.getTracks()) track.stop();
    }
  }

  /** Para los gritos. */
  stopCry(): void {
    this.synth?.stopCries();
  }

  /** La onda de un grito, para dibujarla en la Pokédex; `null` si no se tiene. */
  async cryWave(speciesId: string): Promise<CryWave | null> {
    return (await this.synth?.cryWave(speciesId)) ?? null;
  }

  private musicLevel = 1;
  private quiet = false;

  /** El volumen de la música cuando no suena un grito. */
  private get restingLevel(): number {
    return this.quiet ? Math.min(0.5, this.musicLevel) : this.musicLevel;
  }

  /** El volumen al que se queda la música de fondo. */
  setMusicLevel(level: number): void {
    this.musicLevel = level;
    if (this.duck && this.ducking === 0) this.duck.gain.value = this.restingLevel;
  }

  /** La deja a la mitad mientras hay algo por encima del juego, o la devuelve al volumen que tenía. */
  quietMusic(on: boolean): void {
    this.quiet = on;
    this.setMusicLevel(this.musicLevel);
  }

  /** El volumen general de la música o de los efectos (de 0 a 1). */
  setVolume(channel: 'music' | 'sfx', volume: number): void {
    const bus = channel === 'music' ? this.musicBus : this.sfxBus;
    if (bus) bus.gain.value = Math.max(0, Math.min(1, volume));
  }
}
