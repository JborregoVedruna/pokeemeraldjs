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

/** Maneras de gritar (CRY_MODE_*, PlayCryInternal): cambian la duración, el tono, el eco… */
export type CryMode =
  | 'normal' | 'doubles' | 'encounter' | 'high_pitch' | 'echo_start' | 'faint' | 'echo_end' | 'roar_1' | 'roar_2'
  | 'growl_1' | 'growl_2' | 'weak' | 'weak_doubles' | 'dynamax';

export interface CryOptions {
  readonly volume?: number;
  readonly pan?: number;
  readonly mode?: CryMode;
  /** Siempre el grito de la especie, aunque haya una voz grabada (Chatot_SetForceDefaultCry: la Pokédex). */
  readonly original?: boolean;
}

export interface CryWave {
  readonly samples: Float32Array;
  readonly sampleRate: number;
}

/** Driven port de audio. Los ids de música son los MUS_* de pokeemerald en minúsculas. */
export interface IAudioPort {
  /** `fadeMs`: la que suena se apaga en ese tiempo y la nueva empieza después. */
  playMusic(trackId: string, options?: { readonly loop?: boolean; readonly fadeMs?: number }): void;
  stopMusic(fadeMs?: number): void;
  /** Apaga la música en `fadeMs` si la que suena no es `trackId`; la siguiente espera a que termine. */
  fadeOutUnless?(trackId: string | null, fadeMs: number): void;
  /** Funde la música que suena a silencio (en pausa) o de vuelta (FadeOutBGMTemporarily / FadeInBGM). Resuelve al acabar. */
  fadeMusic?(direction: 'out' | 'in', durationMs: number): Promise<void>;
  /**
   * Resuelve cuando termina la música que suena (una que no se repite), como mirar gMPlayInfo_BGM.status;
   * si cambia o se para antes, no resuelve.
   */
  waitMusicEnd?(): Promise<void>;
  playSfx(effect: SoundEffect): void;
  /** Efecto de sonido por su id del juego (se_pin, se_door…), p. ej. desde un script. */
  playSound(soundId: string, options?: { readonly pan?: number }): void;
  /**
   * Un fonema del bardo: suena con ese volumen (0-256) y ese tono (1/256 de semitono) en cada fotograma, y se para al
   * acabar. Corta al anterior.
   */
  sing?(songId: string, volume: readonly number[], pitch: readonly number[]): void;
  preload?(ids: readonly string[]): Promise<void>;
  /** Para un efecto (m4aSongNumStop) o, sin decir cuál, los de los dos reproductores normales (no la lluvia ni el aviso de PS). */
  stopSound?(soundId?: string): void;
  /** Si suena algún efecto en los dos reproductores normales (IsSEPlaying). */
  soundsPlaying?(): boolean;
  /** Mueve de lado los efectos que suenan (SE12PanpotControl), de -64 a 63. */
  panSounds?(pan: number): void;
  /** Estéreo o mono (opción SONIDO). */
  setStereo?(on: boolean): void;
  /** Fanfarria (mus_obtain_item…): pausa la música, suena una vez y la reanuda. Resuelve al terminar. */
  playFanfare(trackId: string): Promise<void>;
  /** Grito de un Pokémon. Resuelve al terminar. */
  /**
   * `options`: volumen (0-127) y paneo (-64 … 63), para los gritos de ambiente, y el modo (CRY_MODE_*). La música baja
   * mientras suena, salvo con volumen propio (PlayCry_NormalNoDucking) o en el modo `doubles`.
   */
  playCry(speciesId: string, options?: CryOptions): Promise<void>;
  /** Pide el micrófono (el navegador pregunta al jugador). Devuelve si se puede usar. */
  openMicrophone?(): Promise<boolean>;
  /** Graba un segundo con el micrófono y lo suelta. Las muestras van de -1 a 1; `null`, si no se ha podido. */
  recordVoice?(): Promise<Float32Array | null>;
  /** Corta los gritos que suenan (StopCry); su promesa se resuelve. */
  stopCry?(): void;
  /** Las muestras del grito (de -1 a 1), para dibujar su onda. */
  cryWave?(speciesId: string): Promise<CryWave | null>;
  /** Volumen de la música mientras dure una pantalla (m4aMPlayVolumeControl): 1 el normal. */
  setMusicLevel?(level: number): void;
  setVolume(channel: 'music' | 'sfx', volume: number): void;
}
