/** El banco de sonido de HeartGold: el del juego de base, solo con lo que se usa, y encima las canciones del cartucho. */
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

/** Los nombres de canciones y efectos que salen en unos datos: los del cartucho (`SEQ_*`) y los del motor (`mus_*` y `se_*`). */
export const songNames = (json: string): { readonly own: string[]; readonly shared: string[] } => {
  const all = [...new Set([...json.matchAll(/"((?:SEQ|MUS|SE|seq|mus|se)_\w+)"/g)].map((m) => (m[1] ?? '').toLowerCase()))];
  return { own: all.filter((n) => n.startsWith('seq_')).map((n) => n.toUpperCase()), shared: all.filter((n) => !n.startsWith('seq_')) };
};

/** Las muestras que usan unos grupos de instrumentos, y los grupos a los que llevan. */
export const samplesOf = (bank: SoundBank, groups: Iterable<string>): Set<string> => {
  const [seen, samples, queue] = [new Set<string>(), new Set<string>(), [...groups]];
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
    const group = bank.voicegroups[name];
    if (!group || seen.has(name)) continue;
    seen.add(name);
    for (const m of JSON.stringify(group).matchAll(/"(sample|group)":"([^"]+)"/g)) (m[1] === 'sample' ? samples.add(m[2] ?? '') : queue.push(m[2] ?? ''));
  }
  return samples;
};

/** El banco con lo del cartucho añadido. */
export const mergeBank = (base: SoundBank, track: Soundtrack, songs: readonly string[]): SoundBank => ({
  ...base, voicegroups: { ...base.voicegroups, ...track.voicegroups } as SoundBank['voicegroups'], samples: { ...base.samples, ...track.samples } as unknown as SoundBank['samples'],
  songs: [...new Set([...songs, ...track.songs.map((s) => s.id)])].sort(),
});
