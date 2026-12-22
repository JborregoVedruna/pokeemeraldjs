import { describe, expect, it } from 'vitest';
import {
  isPokeNewsActive, newsOnTheAir, outbreakEncounter, outbreakShowReady, randomOutbreakShow, tryAddPokeNews, updateOutbreak,
  updateOutbreakShows, updatePokeNews, type MassOutbreakData,
} from '../src';

const outbreaks: MassOutbreakData[] = [
  { species: 'seedot', moves: ['bide'], level: 3, probability: 100, duration: 1, mapId: 'Route102' },
  { species: 'skitty', moves: ['growl'], level: 8, probability: 50, duration: 1, mapId: 'Route116' },
];

describe('Noticias Pokémon y brotes masivos', () => {
  it('una noticia nueva: 1 de 100, de un tipo que no esté ya', () => {
    const seq = [0, 1];
    const roll = (): number => seq.shift() ?? 0;
    expect(tryAddPokeNews([], 4, 4, roll)).toEqual([{ kind: 2, dayCountdown: 4, state: 1 }]);
    expect(tryAddPokeNews([], 4, 4, () => 5)).toBeNull();
    expect(tryAddPokeNews([{ kind: 1, dayCountdown: 2, state: 1 }], 4, 4, () => 0)).toBeNull();
  });

  it('la cuenta atrás: se borran las pasadas y vuelven a avisarse tras terminar el juego', () => {
    const news = [{ kind: 1, dayCountdown: 2, state: 0 }, { kind: 3, dayCountdown: 0, state: 2 }];
    expect(updatePokeNews(news, 1, true)).toEqual([{ kind: 1, dayCountdown: 1, state: 1 }]);
    expect(newsOnTheAir([{ kind: 1, dayCountdown: 3, state: 1 }], 4)).toBe(-1);
    expect(newsOnTheAir([{ kind: 1, dayCountdown: 2, state: 1 }], 4)).toBe(0);
    expect(isPokeNewsActive([{ kind: 2, dayCountdown: 0, state: 2 }], 2)).toBe(true);
  });

  it('el programa del brote sale al día siguiente y, al verlo, el brote dura sus días', () => {
    const show = randomOutbreakShow([], outbreaks, (n) => (n === 200 ? 0 : 1));
    expect(show?.data).toEqual({ outbreakIndex: 2, species: 'skitty', mapId: 'Route116', daysBeforeOutbreak: 1 });
    expect(randomOutbreakShow(show ? [show] : [], outbreaks, () => 0)).toBeNull();
    const next = updateOutbreakShows(show ? [show] : [], 1, false);
    expect(next[0] && outbreakShowReady(next[0], false)).toBe(true);
    expect(next[0] && outbreakShowReady(next[0], true)).toBe(false);
    const active = { ...outbreaks[0]!, daysLeft: 1 };
    expect(outbreakEncounter(active, 'Route102', () => 99)).toBe(true);
    expect(outbreakEncounter(active, 'Route103', () => 0)).toBe(false);
    expect(updateOutbreak(active, 1)?.daysLeft).toBe(0);
  });
});
