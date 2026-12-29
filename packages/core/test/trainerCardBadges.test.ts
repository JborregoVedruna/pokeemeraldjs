import { describe, expect, it } from 'vitest';
import { badgeCount, badgePages, cardBadges } from '../src';

/** Alguien con esas medallas. */
const having = (...flags: string[]) => ({ hasFlag: (flag: string) => flags.includes(flag) });
/** Una configuración con ocho medallas para obedecer y, si se dice, otras tantas para la ficha. */
const config = (shown?: number) => {
  const flags = (n: number): string[] => Array.from({ length: n }, (_, i) => `B${i + 1}`);
  return { flags: { pokenav: '', pokedex: '', gameClear: '', badges: flags(8) }, trainerCard: { starFlags: [], ...(shown ? { badges: flags(shown) } : {}) } };
};

describe('las medallas de la ficha', () => {
  it('sin nada más, son las de siempre, en una página', () => {
    expect(cardBadges(config())).toHaveLength(8);
    expect(badgePages(having('B2'), config())).toEqual([{ first: 0, owned: [false, true, false, false, false, false, false, false] }]);
  });

  it('la segunda página sale al conseguir alguna de las suyas', () => {
    expect(badgePages(having('B1', 'B8'), config(16))).toHaveLength(1);
    const pages = badgePages(having('B1', 'B11'), config(16));
    expect(pages.map((p) => p.first)).toEqual([0, 8]);
    expect(pages[1]?.owned.indexOf(true)).toBe(2);
    expect(badgeCount(having('B1', 'B11', 'OTHER'), config(16))).toBe(2);
  });

  it('vale cualquier número, también ninguna', () => {
    expect(badgePages(having('B20'), config(20)).map((p) => [p.first, p.owned.length])).toEqual([[0, 8], [16, 4]]);
    const none = { ...config(), flags: { ...config().flags, badges: [] } };
    expect(badgePages(having(), none)).toEqual([{ first: 0, owned: [] }]);
  });
});
