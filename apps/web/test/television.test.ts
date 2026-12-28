import type { TvShow } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { badTexts, startGame, type Game } from './harness';
import { orders } from './orders';

const SAVE = '22t-pokenews';
/** Una partida viendo la tele, con esos programas. */
const watch = async (seed: number, patch: Record<string, unknown>): Promise<Game> => {
  const game = await startGame(SAVE, {}, seed);
  game.app.session.player = game.app.session.requirePlayer().with(patch as never);
  game.said.length = 0;
  return game;
};
const show = (kind: string, data: TvShow['data']): TvShow => ({ kind, active: true, data });
const WORDS = '512,513,1024,1025,1536,65535';

const SHOWS: readonly TvShow[] = [
  show('fan_club_letter', { playerName: 'LEO', species: 'mudkip', words: WORDS }),
  show('recent_happenings', { playerName: 'LEO', words: WORDS }),
  show('recent_happenings', { playerName: 'LEO', words: '65535,65535,65535,65535,65535,65535' }),
  ...[0, 1, 2].map((questionAsked) => show('pkmn_fan_club_opinions', { playerName: 'LEO', species: 'mudkip', nickname: questionAsked ? 'BARRO' : '', questionAsked, words: WORDS })),
  ...['ABC', 'zoé 1', 'Q', 'BC', 'D', 'E', 'F', 'G', 'H'].map((nickname, i) => show('name_rater_show', { trainerName: 'LEO', species: 'mudkip', nickname, random: i % 3, random2: i % 2 })),
  ...['good', 'normal', 'bad'].map((pokeblockState) => show('lilycove_contest_lady', { contestName: 'COOLNESS', nickname: 'KIKI', playerName: 'LEO', pokeblockState })),
  ...[0, 1, 2, 3].map((place) => show('bravo_trainer_pokemon_profile', { playerName: 'LEO', species: 'mudkip', nickname: place ? 'BARRO' : 'Mudkip', category: place, rank: place, move: place === 1 ? '' : 'surf', place, words: WORDS })),
  ...[0, 1].flatMap((won) => [3, 8].map((numFights) => show('bravo_trainer_battle_tower_profile', { playerName: 'LEO', opponentName: 'ANA', species: 'mudkip', defeatedSpecies: 'zigzagoon', numFights, won, levelText: 'LV. 50', response: won, words: WORDS }))),
  show('mass_outbreak', { outbreakIndex: 1, species: 'seedot', mapId: 'Route102', daysBeforeOutbreak: 0, mapName: 'ROUTE 102' }),
];

describe('la tele', () => {
  it.each(SHOWS.map((s, i) => [s.kind, i, s] as const))('%s (%i): se cuenta entero y ya no se repite', async (kind, i, tv) => {
    for (let seed = 1; seed <= 8; seed++) {
      const game = await watch(seed, { tv: { shows: [tv] } });
      await orders(game, ['setvar', 'VAR_0x8004', 0], ['special', 'DoTVShow']);
      expect(game.said.length).toBeGreaterThan(0);
      expect(badTexts(game.said)).toEqual([]);
      const { tv: after } = game.app.session.requirePlayer().data;
      expect(after?.shows?.[0]?.active).toBe(false);
      // Ver la noticia de un brote lo empieza.
      expect(Boolean(after?.outbreak)).toBe(kind === 'mass_outbreak');
    }
    void i;
  });

  it('un programa que nadie sabe contar no se ve', async () => {
    const game = await watch(1, { tv: { shows: [show('breaking_news', {})] } });
    await orders(game, ['setvar', 'VAR_0x8004', 0], ['special', 'DoTVShow'], ['special', 'GetRandomActiveShowIdx'], ['copyvar', 'VAR_TEMP_A', 'VAR_RESULT']);
    expect(game.said).toEqual([]);
  });

  it.each([1, 2, 3, 4])('las noticias Pokémon, tipo %i: se avisan, pasan y se acaban', async (kind) => {
    const said = new Set<string>();
    for (const [dayCountdown, state] of [[2, 1], [1, 1], [0, 1]] as const) {
      const game = await watch(1, { tv: { pokeNews: [{ kind, dayCountdown, state }] } });
      await orders(game, ['special', 'DoPokeNews']);
      expect(badTexts(game.said)).toEqual([]);
      expect(game.app.session.requirePlayer().data.tv?.pokeNews?.[0]?.state).toBe(dayCountdown === 0 ? 2 : 0);
      said.add(game.said.join('|'));
    }
    expect(said.size).toBe(3);
  });

  it('«En busca de entrenadores»: cuenta cómo fue el combate', async () => {
    const aired = { damaged: true, threwBall: false, healed: false, fainted: false };
    const said = new Set<string>();
    for (const [i, how] of [{}, { damaged: false }, { threwBall: true }, { healed: true }, { fainted: true }].entries()) {
      const game = await watch(1, { interviewers: { battleNum: 1 + (i % 2), mon1: 'mudkip', mon2: 'zigzagoon', lastMove: 'surf', quote: i ? 512 : 0xffff, onAir: true, mapSec: 'MAPSEC_ROUTE_111', aired: { ...aired, ...how }, damaged: false, threwBall: false, healed: false, fainted: false } });
      await orders(game, ['special', 'DoTVShowInSearchOfTrainers']);
      expect(badTexts(game.said)).toEqual([]);
      expect(game.app.session.requirePlayer().data.interviewers?.onAir).toBe(false);
      said.add(game.said.join('|'));
      // Ya se ha visto.
      game.said.length = 0;
      await orders(game, ['special', 'DoTVShowInSearchOfTrainers']);
      expect(game.said).toEqual([]);
    }
    expect(said.size).toBe(5);
  });
});

describe('las entrevistas', () => {
  it.each([[1, 'fan_club_letter'], [2, 'recent_happenings'], [3, 'pkmn_fan_club_opinions'], [6, 'bravo_trainer_pokemon_profile'], [7, 'bravo_trainer_battle_tower_profile'], [11, 'fan_club_special']] as const)('la %i sale en antena, y mientras tanto no hay otra', async (num, kind) => {
    const game = await watch(1, { tv: { shows: [] }, frontier: undefined });
    game.app.session.contestInterview = { species: 'mudkip', nickname: 'BARRO', category: 1, rank: 0, move: 'surf', place: 0 } as never;
    await orders(game, ['setvar', 'VAR_0x8005', num], ['special', 'InterviewBefore'], ['setvar', 'VAR_0x8005', num], ['special', num === 11 ? 'PutFanClubSpecialOnTheAir' : 'InterviewAfter']);
    const shows = (): readonly TvShow[] => game.app.session.requirePlayer().data.tv?.shows ?? [];
    expect(shows()).toMatchObject([{ kind, active: true, data: { playerName: game.app.session.requirePlayer().data.name } }]);
    await orders(game, ['setvar', 'VAR_0x8005', num], ['special', 'InterviewBefore'], ['setvar', 'VAR_0x8005', num], ['special', 'InterviewAfter']);
    expect(shows()).toHaveLength(1);
  });

  it('el club de fans del entrenador y el premio de la lotería se guardan una vez, sin emitirse', async () => {
    const game = await watch(1, { tv: { shows: [] } });
    for (let i = 0; i < 2; i++) await orders(game, ['special', 'TryPutTrainerFanClubOnAir'], ['setvar', 'VAR_0x8004', 1], ['setvar', 'VAR_0x8005', 'ITEM_MASTER_BALL'], ['special', 'TryPutLotteryWinnerReportOnAir']);
    expect(game.app.session.requirePlayer().data.tv?.shows?.map((s) => [s.kind, s.active])).toEqual([['trainer_fan_club', false], ['lotto_winner', false]]);
    expect(game.app.session.requirePlayer().data.tv?.shows?.[1]?.data).toMatchObject({ whichPrize: 3, item: 'master_ball' });
  });
});
