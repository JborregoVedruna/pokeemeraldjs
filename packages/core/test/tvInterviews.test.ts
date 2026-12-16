import { describe, expect, it } from 'vitest';
import { tvShowPages, type TvShow, type TvShowContext } from '../src';

const groups = {
  sTVFanClubTextGroup: ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7'],
  sTVRecentHappeninssTextGroup: ['R0', 'R1', 'R2', 'R3', 'R4', 'R5'],
  sTVFanClubOpinionsTextGroup: ['O0', 'O1', 'O2', 'O3', 'O4'],
};
const ctx = (rolls: number[]): TvShowContext => ({
  groups,
  speciesName: (id) => id.toUpperCase(),
  random: () => rolls.shift() ?? 0,
  word: (w) => `w${w}`,
});
const show = (kind: string, data: Record<string, string | number>): TvShow => ({ kind, active: true, data });

describe('Programas de las entrevistas (tv.c)', () => {
  it('la carta al club de fans repite la frase si sale el 1 y acaba con la nota', () => {
    const pages = tvShowPages(show('fan_club_letter', { playerName: 'LEO', species: 'mudkip', words: '1,2,3,4,65535,65535' }), null as never, ctx([0, 1, 2, 5]));
    expect(pages.map((p) => p.text ?? p.label)).toEqual(['L0', 'w1 w2\nw3 w4', 'L1', 'L2', 'w1 w2\nw3 w4', 'L3', 'L5', 'L7']);
    expect(pages.at(-1)?.strVars[2]).toBe(String(5 + 0x46));
  });

  it('las opiniones dicen la pregunta que se hizo y las dos palabras', () => {
    const pages = tvShowPages(show('pkmn_fan_club_opinions', { playerName: 'LEO', species: 'mudkip', nickname: '', questionAsked: 2, words: '7,8' }), null as never, ctx([]));
    expect(pages.map((p) => p.label)).toEqual(['O0', 'O3', 'O4']);
    expect(pages[0]?.strVars[2]).toBe('MUDKIP');
    expect(pages[2]?.strVars[2]).toBe('w8');
  });

  it('lo que pasó hace poco elige uno de tres comentarios', () => {
    const pages = tvShowPages(show('recent_happenings', { playerName: 'LEO', words: '1,65535,65535,65535,65535,65535' }), null as never, ctx([0, 2]));
    expect(pages.map((p) => p.text ?? p.label)).toEqual(['R0', 'w1\n', 'R1', 'R4', 'R5']);
  });
});
