import { describe, expect, it } from 'vitest';
import {
  activeContest, contestMinutesLeft, contestMonToBox, contestWild, endCatchContest, firstAble, judgeContest, scoreContestMon, startCatchContest,
  type CatchContestConfig, type PlayerState, type PokemonData,
} from '../src';
import { makePlayer, makePokemon } from './helpers';

const CONFIG: CatchContestConfig = {
  flag: 'PLAYING', nationalFlag: 'NATIONAL', ball: 'sport_ball', balls: 20, minutes: 20, entrants: 2,
  wilds: [
    { mons: [{ species: 'caterpie', min: 7, max: 18, from: 40, score: 60 }, { species: 'pinsir', min: 13, max: 14, from: 0, score: 100 }] },
    { day: 2, mons: [{ species: 'scyther', min: 27, max: 28, from: 50, score: 100 }] },
  ],
  rivals: [
    [{ species: 'paras', score: 280, spread: 50 }, { species: 'volbeat', score: 300, spread: 10, national: true, day: 2 }],
    [{ species: 'weedle', score: 220, spread: 20 }],
    [{ species: 'kakuna', score: 240, spread: 20 }],
  ],
  prizes: { first: ['sun_stone', 'moon_stone'], others: ['everstone', 'sitrus_berry', 'shed_shell'] },
  judging: { map: 'Park', x: 1, y: 2 }, scripts: { timeUp: 'T', ballsUp: 'B', retire: 'R' },
};
const mon = (species: string, extra: Partial<PokemonData> = {}): PokemonData => ({ ...makePokemon('snorlax', 14), speciesId: species as never, ...extra });
const player = (party: PokemonData[], flags: string[] = ['PLAYING']): PlayerState => makePlayer({ x: 1, y: 1 }, 'down', [], { flags }).with({ party });
/** Un azar que siempre da ese número, o el mayor que quepa. */
const always = (n: number) => ({ nextInt: (max: number) => Math.min(n, max - 1) }) as never;
const fainted = mon('snorlax', { currentHp: 0 });

describe('el concurso de capturas', () => {
  it('compite el primero que puede luchar, y los demás se guardan', () => {
    const [a, b] = [mon('snorlax'), mon('gengar')];
    const p = startCatchContest(player([fainted, a, b]), CONFIG, 2, 1000, always(0));
    expect(p.data.party).toEqual([a]);
    expect(p.data.catchContest).toMatchObject({ startedAt: 1000, balls: 20, wilds: 0, lead: 1, mon: null, party: [fainted, a, b] });
    expect([firstAble([]), firstAble([fainted])]).toEqual([0, 0]);
  });

  it('los rivales son distintos, y traen lo que toca ese día', () => {
    const rivals = (flags: string[], day: number, n: number) => startCatchContest(player([mon('snorlax')], flags), CONFIG, day, 0, always(n)).data.catchContest!;
    expect(rivals([], 2, 0).rivals).toEqual([{ rival: 0, species: 'paras', score: 230 }, { rival: 1, species: 'weedle', score: 200 }]);
    // Con la Pokédex Nacional y en su día, puede traer el otro; y ese día salen otros salvajes.
    expect(rivals(['NATIONAL'], 2, 1)).toMatchObject({ wilds: 1, rivals: [{ rival: 1 }, { rival: 2 }] });
    const national = { ...CONFIG, rivals: CONFIG.rivals.slice(0, 1) };
    expect(startCatchContest(player([mon('snorlax')], ['NATIONAL']), national, 2, 0, always(1)).data.catchContest!.rivals).toEqual([{ rival: 0, species: 'volbeat', score: 291 }]);
    // Otro día, los de siempre.
    expect(rivals(['NATIONAL'], 4, 0).wilds).toBe(0);
  });

  it('solo cuenta mientras está puesta su bandera', () => {
    const p = startCatchContest(player([mon('snorlax')]), CONFIG, 2, 0, always(0));
    expect(activeContest(p.data, CONFIG)).toBe(p.data.catchContest);
    expect([activeContest(p.clearFlag('PLAYING').data, CONFIG), activeContest(p.data, undefined), activeContest(player([]).data, CONFIG)]).toEqual([null, null, null]);
  });

  it('el tiempo y los que salen', () => {
    const contest = startCatchContest(player([mon('snorlax')]), CONFIG, 2, 0, always(0)).data.catchContest!;
    expect([0, 59_999, 60_000, 19 * 60_000, 20 * 60_000, 99 * 60_000].map((t) => contestMinutesLeft(contest, CONFIG, t))).toEqual([20, 20, 19, 1, 0, 0]);
    expect([contestWild(contest, CONFIG, always(0)), contestWild(contest, CONFIG, always(40))]).toEqual([{ species: 'pinsir', level: 13 }, { species: 'caterpie', level: 18 }]);
    // Si el azar no llega a ninguno, el último.
    expect(contestWild({ ...contest, wilds: 1 }, CONFIG, always(0)).species).toBe('scyther');
  });

  it('puntúa la especie, el nivel, las características y los PS', () => {
    const ivs = { hp: 31, attack: 31, defense: 31, speed: 31, spAttack: 31, spDefense: 31 };
    const best = mon('pinsir', { ivs });
    const { mons } = CONFIG.wilds[0]!;
    expect(scoreContestMon(best, mons)).toBe(400);
    expect(scoreContestMon({ ...best, currentHp: Math.floor(best.stats.hp / 2), ivs: { ...ivs, hp: 0 } }, mons)).toBeLessThan(340);
    expect(scoreContestMon(mon('snorlax'), mons)).toBe(0);
  });

  it('los puestos y los premios', () => {
    const base = startCatchContest(player([mon('snorlax')]), CONFIG, 2, 0, always(0));
    const contest = base.data.catchContest!;
    const judged = (score: number, flags = false) => judgeContest(flags ? base.setFlag('NATIONAL') : base, { ...contest, mon: mon('pinsir', { currentHp: 0, ivs: { hp: 0, attack: 0, defense: 0, speed: 0, spAttack: 0, spDefense: 0 } }), rivals: contest.rivals.map((r, i) => ({ ...r, score: score + i })) }, CONFIG, always(1));
    // El suyo vale 200: con los mismos puntos va por delante.
    expect([judged(199), judged(199, true)].map((j) => [j.place, j.prize])).toEqual([[0, 'sun_stone'], [0, 'moon_stone']]);
    expect([judged(200).place, judged(200).prize]).toEqual([1, 'everstone']);
    expect([judged(300).place, judged(300).prize]).toEqual([2, 'sitrus_berry']);
    expect(judged(200).contest.ranking!.map((r) => r.rival)).toEqual([1, null, 0]);
    // Sin traer nada, el último; más allá del tercero, el premio de participar.
    const none = judgeContest(base, { ...contest, rivals: [...contest.rivals, ...contest.rivals] }, CONFIG, always(0));
    expect([none.place, none.prize, none.contest.ranking!.at(-1)]).toEqual([3, 'shed_shell', { rival: null, species: null, score: 0 }]);
  });

  it('al acabar vuelve el equipo, con el que compitió como ha quedado, y el capturado', () => {
    const [a, b, caught] = [mon('snorlax'), mon('gengar'), mon('pinsir')];
    const p = startCatchContest(player([fainted, a, b]), CONFIG, 2, 0, always(0));
    const hurt = { ...a, currentHp: 1 };
    const withMon = p.with({ party: [hurt], catchContest: { ...p.data.catchContest!, mon: caught } });
    const back = endCatchContest(withMon);
    expect([back.data.party, back.data.catchContest]).toEqual([[fainted, hurt, b, caught], undefined]);
    expect(endCatchContest(p).data.party).toEqual([fainted, a, b]);
    expect(endCatchContest(back)).toBe(back);
    expect(contestMonToBox(withMon.data.catchContest!)).toBe(false);
  });

  it('con el equipo lleno, el capturado va al PC; si tampoco cabe, se pierde', () => {
    const party = ['a', 'b', 'c', 'd', 'e', 'f'].map(() => mon('snorlax'));
    const p = startCatchContest(player(party), CONFIG, 2, 0, always(0));
    const contest = { ...p.data.catchContest!, mon: mon('pinsir') };
    const back = endCatchContest(p.with({ catchContest: contest }));
    expect([back.data.party.length, JSON.stringify(back.data.boxes).includes('pinsir'), contestMonToBox(contest)]).toEqual([6, true, true]);
    const full = Array.from({ length: 14 }, () => Array.from({ length: 30 }, () => mon('gengar')));
    expect(JSON.stringify(endCatchContest(p.with({ catchContest: contest, boxes: full as never })).toJSON())).not.toContain('pinsir');
  });
});
