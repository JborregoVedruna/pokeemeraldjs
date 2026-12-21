import Phaser from 'phaser';
import type { AudioBank, IAudioPort, SongData, SoundEffect } from '@pokejs/core';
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
  private sfx: SongPlayer | null = null;
  private fanfares = 0;
  private readonly musicFade: GainNode | null;

  constructor(game: Phaser.Game, assetsBaseUrl: string) {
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
      this.musicFade.connect(this.musicBus);
      this.sfxBus.connect(destination);
      this.synth = new M4aSynth(context, fetchAudioAssets(assetsBaseUrl));
      void this.synth.loadBank();
    } else {
      this.synth = null;
      this.musicBus = null;
      this.sfxBus = null;
      this.musicFade = null;
    }
  }

  playMusic(trackId: string, options?: { readonly loop?: boolean; readonly fadeMs?: number }): void {
    if (this.music?.id === trackId) return;
    this.stopMusic(options?.fadeMs ?? 0);
    const synth = this.synth;
    const bus = this.musicFade ?? this.musicBus;
    // Una canción nueva suena a volumen normal aunque la anterior se fundiera.
    if (this.musicFade && this.synth) {
      this.musicFade.gain.cancelScheduledValues(this.synth.context.currentTime);
      this.musicFade.gain.value = 1;
    }
    if (!synth || !bus) return;
    const request = ++this.musicRequest;
    const current: { id: string; player: SongPlayer | null } = { id: trackId, player: null };
    this.music = current;
    void synth.prepare(trackId).then((song) => {
      if (!song || request !== this.musicRequest) return;
      current.player = synth.play(song, bus, options?.loop ?? true);
      if (this.fanfares > 0) current.player.pause();
    });
  }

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

  stopMusic(fadeMs = 0): void {
    this.musicRequest++;
    this.music?.player?.stop(fadeMs);
    this.music = null;
  }

  playSfx(effect: SoundEffect): void {
    const id = SFX[effect];
    if (!id) return;
    if (id.startsWith('mus_')) void this.playFanfare(id);
    else this.playSound(id);
  }

  playSound(soundId: string): void {
    const synth = this.synth;
    const bus = this.sfxBus;
    if (!synth || !bus) return;
    void synth.prepare(soundId).then((song) => {
      if (!song) return;
      // Un efecto nuevo corta al anterior salvo que este tenga más prioridad (como en el m4a).
      if (this.sfx && !this.sfx.isFinished && this.sfx.song.priority > song.priority) return;
      this.sfx?.stop();
      this.sfx = synth.play(song, bus, false);
    });
  }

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

  async playCry(speciesId: string, options?: { readonly volume?: number; readonly pan?: number }): Promise<void> {
    if (!this.synth || !this.sfxBus) return;
    await this.synth.playCry(speciesId, this.sfxBus, options);
  }

  setVolume(channel: 'music' | 'sfx', volume: number): void {
    const bus = channel === 'music' ? this.musicBus : this.sfxBus;
    if (bus) bus.gain.value = Math.max(0, Math.min(1, volume));
  }
}
