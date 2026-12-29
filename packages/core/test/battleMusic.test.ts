import { describe, expect, it } from 'vitest';
import { battleMusicFor } from '../src/domain/services/battleMusic';
import { EMPTY_GAME_CONFIG, MapId } from '../src';
import { makePlayer } from './helpers';

describe('la música de combate de otra región', () => {
  const config = { ...EMPTY_GAME_CONFIG, audio: { ...EMPTY_GAME_CONFIG.audio, regionalBattle: { flag: 'FLAG_PORT', maps: ['Far'], themes: { near: 'far' } } } };
  const there = (mapId: string, ...flags: string[]) => {
    const player = makePlayer({ x: 0, y: 0 }, 'down');
    return player.with({ flags, location: { ...player.data.location, mapId: MapId(mapId) } });
  };

  it('cambia allí y con la flag, y solo los temas que tienen otro', () => {
    expect(battleMusicFor(config, there('Far', 'FLAG_PORT'), 'near')).toBe('far');
    expect(battleMusicFor(config, there('Far', 'FLAG_PORT'), 'legend')).toBe('legend');
  });

  it('en su región, sin la flag o si el juego no tiene otra, la de siempre', () => {
    expect(battleMusicFor(config, there('Near', 'FLAG_PORT'), 'near')).toBe('near');
    expect(battleMusicFor(config, there('Far'), 'near')).toBe('near');
    expect(battleMusicFor(EMPTY_GAME_CONFIG, there('Far', 'FLAG_PORT'), 'near')).toBe('near');
  });
});
