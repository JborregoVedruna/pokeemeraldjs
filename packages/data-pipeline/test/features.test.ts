import { readFileSync } from 'node:fs';
import { FEATURES, type GameConfig } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { FEATURE_DEFINES } from '../src/extractors/features';

describe('funciones opcionales de expansion', () => {
  it('cada una sale de su #define', () => {
    expect(Object.keys(FEATURE_DEFINES).sort()).toEqual(Object.keys(FEATURES).sort());
  });

  it('Esmeralda las tiene todas como el catálogo: apagadas', () => {
    const config = JSON.parse(readFileSync(new URL('../../../packages/pokeemerald/public/data/game_config.json', import.meta.url), 'utf8')) as GameConfig;
    expect(config.features).toEqual({});
  });

  it('el README las explica todas, con su valor por defecto y su #define', () => {
    const readme = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8');
    const rows = new Map([...readme.matchAll(/^\| `([\w.]+)` \| (.+?) \| (.+?) \| `(\w+)` \|\r?$/gm)].map((m) => [m[1] ?? '', { value: m[3] ?? '', define: m[4] ?? '' }]));
    const wrong = Object.entries(FEATURES).filter(([id, spec]) => {
      if (id.startsWith('rules.')) return !readme.includes('`' + id.slice('rules.'.length) + '`');
      const source = FEATURE_DEFINES[id as keyof typeof FEATURES] as string | { readonly define?: string; readonly generation?: string };
      const value = spec.kind === 'switch' ? (spec.default ? 'sí' : 'no') : spec.kind === 'flag' ? 'sin flag' : spec.default === null ? 'sin variable' : String(spec.default);
      const row = rows.get(id);
      return !row || row.define !== (typeof source === 'string' ? source : source.define ?? source.generation) || row.value.replace(/ \(.*$/, '').replace(/`/g, '') !== value;
    });
    expect(wrong.map(([id]) => id)).toEqual([]);
  });
});
