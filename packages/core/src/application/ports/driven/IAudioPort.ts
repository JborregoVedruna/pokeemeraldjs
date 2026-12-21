export type SoundEffect =
  | 'select'
  | 'bump'
  /** Árbol cortado y roca rota (movimientos de campo). */
  | 'cut'
  | 'rock_smash'
  | 'ledge_jump'
  | 'door'
  | 'encounter'
  | 'hit_normal'
  | 'hit_super_effective'
  | 'hit_not_very_effective'
  | 'faint'
  | 'level_up'
  | 'ball_throw'
  | 'ball_shake'
  | 'catch'
  | 'flee'
  | 'save';

/** Driven port de audio. Los ids de música son los MUS_* de pokeemerald en minúsculas. */
export interface IAudioPort {
  playMusic(trackId: string, options?: { readonly loop?: boolean; readonly fadeMs?: number }): void;
  stopMusic(fadeMs?: number): void;
  /** Funde la música que suena a silencio (en pausa) o de vuelta (FadeOutBGMTemporarily / FadeInBGM). Resuelve al acabar. */
  fadeMusic?(direction: 'out' | 'in', durationMs: number): Promise<void>;
  /**
   * Resuelve cuando termina la música que suena (una que no se repite), como mirar gMPlayInfo_BGM.status;
   * si cambia o se para antes, no resuelve.
   */
  waitMusicEnd?(): Promise<void>;
  playSfx(effect: SoundEffect): void;
  /** Efecto de sonido por su id del juego (se_pin, se_door…), p. ej. desde un script. */
  playSound(soundId: string): void;
  /** Fanfarria (mus_obtain_item…): pausa la música, suena una vez y la reanuda. Resuelve al terminar. */
  playFanfare(trackId: string): Promise<void>;
  /** Grito de un Pokémon. Resuelve al terminar. */
  /** `options`: volumen (0-127) y paneo (-64 … 63), para los gritos de ambiente. */
  playCry(speciesId: string, options?: { readonly volume?: number; readonly pan?: number }): Promise<void>;
  setVolume(channel: 'music' | 'sfx', volume: number): void;
}
