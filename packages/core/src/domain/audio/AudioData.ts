/**
 * Formato de la música y los efectos que exporta el data-pipeline a partir de
 * sound/ de pokeemerald (MIDI + voicegroups del motor m4a de GBA). Son datos
 * puros: los reproduce el adaptador de audio.
 */

/** Tipos de evento de una pista. Todos empiezan por el tick (24 por negra). */
export const SONG_EVENT = {
  note: 0,
  program: 1,
  volume: 2,
  pan: 3,
  /** Pitch bend MIDI (-8192…8191). */
  bend: 4,
  /** Rango del bend en semitonos (CC 20 en mid2agb). */
  bendRange: 5,
  /** Profundidad del vibrato (CC 1). */
  mod: 6,
  /** Velocidad del LFO (CC 21). */
  lfoSpeed: 7,
} as const;

export type SongEvent =
  | readonly [tick: number, kind: typeof SONG_EVENT.note, key: number, velocity: number, duration: number]
  | readonly [tick: number, kind: Exclude<(typeof SONG_EVENT)[keyof typeof SONG_EVENT], typeof SONG_EVENT.note>, value: number];

export interface SongData {
  readonly id: string;
  readonly voicegroup: string;
  /** Volumen maestro (-V de midi.cfg, 0-127). */
  readonly volume: number;
  /** Prioridad (-P): los efectos con más prioridad no los corta otro de menos. */
  readonly priority: number;
  /** Reproductor (gSongTable): 0 la música, 1–3 los efectos; uno nuevo solo corta al que suena en el suyo. */
  readonly player?: number;
  /** Reverberación (-R, 0-127); sin ella se queda la que hubiera. */
  readonly reverb?: number;
  readonly ppq: number;
  /** Cambios de tempo: [tick, microsegundos por negra]. */
  readonly tempos: readonly (readonly [number, number])[];
  /** Bucle (marcadores "[" y "]"); null si la canción no se repite. */
  readonly loopStart: number | null;
  readonly loopEnd: number | null;
  readonly endTick: number;
  readonly tracks: readonly (readonly SongEvent[])[];
}

/** Envolvente: en muestras, valores 0-255 del m4a; en canales del Game Boy (CGB), 0-7 y sustain 0-15. */
export interface EnvelopeData {
  readonly attack: number;
  readonly decay: number;
  readonly sustain: number;
  readonly release: number;
}

export type VoiceData =
  | { readonly type: 'sample'; readonly key: number; readonly pan: number; readonly sample: string; readonly fixed: boolean; readonly reverse: boolean; readonly env: EnvelopeData }
  | { readonly type: 'square'; readonly key: number; readonly pan: number; readonly duty: number; readonly env: EnvelopeData }
  | { readonly type: 'wave'; readonly key: number; readonly pan: number; readonly wave: readonly number[]; readonly env: EnvelopeData }
  | { readonly type: 'noise'; readonly key: number; readonly pan: number; readonly period: number; readonly env: EnvelopeData }
  /** Instrumento repartido por tramos de notas (voice_keysplit): table[nota] = índice en `group`. */
  | { readonly type: 'split'; readonly group: string; readonly table: readonly number[] }
  /** Batería (voice_keysplit_all): cada nota es una voz de `group`. */
  | { readonly type: 'drums'; readonly group: string }
  | { readonly type: 'none' };

export interface VoicegroupData {
  /** Primera nota del grupo (las baterías empiezan en 36). */
  readonly offset: number;
  readonly voices: readonly VoiceData[];
}

export interface SampleData {
  readonly rate: number;
  /** Nota a la que la muestra suena a su frecuencia original. */
  readonly baseKey: number;
  readonly loopStart: number | null;
  readonly loopEnd: number;
}

/** Índice de audio (audio/bank.json). */
export interface AudioBank {
  readonly voicegroups: Readonly<Record<string, VoicegroupData>>;
  readonly samples: Readonly<Record<string, SampleData>>;
  readonly songs: readonly string[];
  readonly cries: readonly string[];
  /** Especies que usan el grito de otra (formas alternativas, CRY_* compartidos): especie -> fichero. */
  readonly cryAliases?: Readonly<Record<string, string>>;
}
