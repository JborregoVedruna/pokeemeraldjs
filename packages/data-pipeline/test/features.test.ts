import { readFileSync } from 'node:fs';
import { FEATURES, type GameConfig } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { FEATURE_DEFINES } from '../src/extractors/features';

describe('funciones opcionales de expansion', () => {
  it('cada una sale de su #define', () => {
    expect(Object.keys(FEATURE_DEFINES).sort()).toEqual(Object.keys(FEATURES).sort());
  });

  it('Esmeralda las tiene todas como el catálogo: apagadas', () => {
    const config = JSON.parse(readFileSync(new URL('../../../apps/web/public/data/game_config.json', import.meta.url), 'utf8')) as GameConfig;
    expect(config.features).toEqual({});
  });
});
