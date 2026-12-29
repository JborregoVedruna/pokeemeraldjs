import { describe, expect, it } from 'vitest';
import { TilePosition, type Film } from '@pokejs/core';
import { JOHTO, badTexts, hasJohto, startGame } from './harness';

describe.runIf(hasJohto)('el tren magneto', () => {
  it('lleva de Trigal a Azafrán y de vuelta, con su película', async () => {
    const films: string[][] = [];
    const game = await startGame('johto/27-gym-blaine', { playFilm: async (film: Film) => { films.push(film.shots.map((s) => s.scene)); } } as never, 1, {}, JOHTO);
    const player = () => game.app.session.requirePlayer();
    const ride = async (from: string, x: number, y: number, script: string): Promise<string> => {
      game.app.session.player = player().moveTo(from as never, TilePosition.of(x, y), 'down');
      await game.app.scripts.run(script, null);
      return player().mapId as string;
    };
    expect(await ride('GoldenrodMagnetTrainStation2F', 14, 11, 'Script_T25R0503_000')).toMatch(/^SaffronMagnetTrainStation/);
    expect(await ride('SaffronMagnetTrainStation2F', 14, 11, 'Script_T11R0603_000')).toMatch(/^GoldenrodMagnetTrainStation/);
    // De día o de noche, según el reloj, y con quien juega; en el último plano no sale nadie.
    expect(films.map((f) => f.map((s) => s.replace(/day|night/, 'T')))).toEqual([['train0_0_T_male', 'train0_1_T_male', 'train0_2_T'], ['train1_0_T_male', 'train1_1_T_male', 'train1_2_T']]);
    expect(badTexts(game.said)).toEqual([]);
  });
});
