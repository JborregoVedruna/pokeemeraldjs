import { describe, expect, it } from 'vitest';
import easyChat from '../../../packages/pokeengine/public/data/easy_chat.json';
import config from '../../../packages/pokeemerald/public/data/game_config.json';
import { performBardSong, wordText, type EasyChatData, type GameConfig } from '../src';

// FASE 25: la voz del bardo de Mauville.

const DATA = easyChat as unknown as EasyChatData;
const LYRICS = (config as unknown as GameConfig).rotatingNpc.bardLyrics;

describe('canción del bardo', () => {
  const song = performBardSong(LYRICS, LYRICS.map((w) => wordText(DATA, w)), DATA.bard!);

  it('escribe las dos estrofas letra a letra, en orden', () => {
    expect(song.pages).toHaveLength(2);
    song.pages.forEach((page, i) => expect(song.reveal[i]).toHaveLength(page.length));
    const all = song.reveal.flat();
    expect([...all].sort((a, b) => a - b)).toEqual(all);
    expect(song.frames).toBeGreaterThan(all[all.length - 1]!);
  });

  it('canta los fonemas largos, uno detrás de otro, con su volumen y su tono', () => {
    expect(song.phonemes.length).toBeGreaterThanOrEqual(6);
    for (const [i, p] of song.phonemes.entries()) {
      expect(p.song).toMatch(/^ph_\w+_held$/);
      expect(p.volume).toHaveLength(p.pitch.length);
      expect(p.volume[0]).toBe(256);
      const next = song.phonemes[i + 1];
      if (next) expect(next.at).toBeGreaterThanOrEqual(p.at + p.volume.length);
    }
  });

  it('todas las palabras del sistema tienen voz, menos alguna especie o movimiento nuevos', () => {
    const plain = DATA.groups.filter((g) => !/pokemon|move/.test(g.key)).flatMap((g) => g.words);
    expect(plain.filter((w) => !DATA.bard!.words[String(w.word)]).length).toBeLessThan(plain.length * 0.05);
  });
});
