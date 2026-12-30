/** El banco de sonido de HeartGold: el del motor y, encima, las canciones del cartucho. */
import type { Soundtrack } from './sound';

/** Un grupo de instrumentos, mirado solo por las muestras y los grupos que cita. */
type Loose = Readonly<Record<string, unknown>>;

/** `assets/audio/bank.json`. */
export interface SoundBank {
  readonly voicegroups: Readonly<Record<string, Loose>>;
  readonly samples: Readonly<Record<string, Loose>>;
  readonly songs: readonly string[];
  readonly [field: string]: unknown;
}

/** Las canciones y efectos del cartucho (`SEQ_*`) que salen en unos datos; los demás (`mus_*` y `se_*`) los trae el motor. */
export const songNames = (json: string): string[] => [...new Set([...json.matchAll(/"(seq_\w+)"/gi)].map((m) => (m[1] ?? '').toUpperCase()))];

/** El banco con lo del cartucho añadido. */
export const mergeBank = (base: SoundBank, track: Soundtrack): SoundBank => ({
  ...base, voicegroups: { ...base.voicegroups, ...track.voicegroups } as SoundBank['voicegroups'], samples: { ...base.samples, ...track.samples } as unknown as SoundBank['samples'],
  songs: [...new Set([...base.songs, ...track.songs.map((s) => s.id)])].sort(),
});
