import { describe, expect, it } from 'vitest';
import { ContestService, GameSession, IMAGE_EFFECT, applyImageEffect, paintPicture, quantizeImage, type IDataRepositoryPort } from '../src';
import { makePlayer, makePokemon } from './helpers';

// FASE 20, tanda 6: los cuadros (contest_painting.c, image_processing_effects.c).

const ALPHA = 1 << 15;
const rgb = (r: number, g: number, b: number): number => (b << 10) | (g << 5) | r;
const canvas = (fill: number): Uint16Array => new Uint16Array(64 * 64).fill(fill);

describe('filtros de los cuadros', () => {
  it('INVERT invierte cada canal y deja lo transparente', () => {
    const px = canvas(rgb(1, 2, 3));
    px[0] = ALPHA;
    applyImageEffect(px, IMAGE_EFFECT.INVERT, 0, []);
    expect(px[0]).toBe(ALPHA);
    expect(px[1]).toBe(rgb(30, 29, 28));
  });

  it('OUTLINE_COLORED: lo oscuro toma el color de la personalidad y lo demás queda blanco', () => {
    const px = canvas(rgb(5, 5, 5));
    px[100] = rgb(31, 31, 31);
    applyImageEffect(px, IMAGE_EFFECT.OUTLINE_COLORED, 3, []);
    expect(px[0]).toBe(rgb(23, 0, 0)); // personalidad 3: rojo, fuerza 0
    expect(px[100]).toBe(rgb(31, 31, 31));
  });

  it('la cuantización estándar redondea a múltiplos de 4 entre 6 y 30 y reparte índices', () => {
    const px = canvas(ALPHA);
    px[0] = rgb(1, 9, 31);
    px[1] = rgb(1, 9, 31);
    px[2] = rgb(16, 16, 16);
    const { indices, palette } = quantizeImage(px, 'standard_limited');
    expect(indices[0]).toBe(1);
    expect(indices[1]).toBe(1);
    expect(indices[2]).toBe(2);
    expect(indices[3]).toBe(0);
    expect(palette[1]).toBe(rgb(6, 12, 30));
    expect(palette[0xdf]).toBe(rgb(15, 15, 15));
  });

  it('carboncillo usa la paleta gris', () => {
    const px = canvas(rgb(20, 20, 20));
    const { palette } = paintPicture(px, IMAGE_EFFECT.CHARCOAL, 0, []);
    expect(palette[32]).toBe(rgb(31, 31, 31));
  });
});

describe('cuadros de los ganadores', () => {
  const repo = {
    getContest: async () => ({
      effects: { e: { type: 'appeal', appeal: 40, jam: 0, fn: 'HighlyAppealing' } },
      opponents: ['a', 'b', 'c'].map((id) => ({ id, filter: 'none', species: 'charmander', nickname: id, trainerName: 'T', trainerGfx: 1, aiFlags: [], rank: 'master', categories: ['cool'], moves: ['tackle'], condition: { cool: 0, beauty: 0, cute: 0, smart: 0, tough: 0, sheen: 0 } })),
      defaultWinners: [{ species: 'bulbasaur', category: 'smart', monName: 'BULBY', trainerName: 'ANN', rank: 'hyper' }],
      ai: { table: {}, labels: {}, commands: [] },
    }),
    getAllMoves: async () => new Map([['tackle', { contest: { category: 'cool', effect: 'e', comboStarter: null, comboMoves: [] } }]]),
    getSpecies: async (id: string) => ({ id, name: id, baseSpecies: id }),
  } as unknown as IDataRepositoryPort;
  const setup = async () => {
    const session = new GameSession();
    const mon = { ...makePokemon('squirtle', 50, ['tackle']), ribbons: ['cool_normal', 'cool_super', 'cool_hyper'] };
    session.player = makePlayer({ x: 1, y: 1 }, 'down', [mon]);
    let n = 0;
    const random = { nextInt: (m: number) => n++ % m };
    const contest = new ContestService(session, repo, random as never);
    await contest.tryEnter('cool', 3, 0, { gameClearFlag: 'F', playerGfx: { male: 1, female: 2 } });
    contest.entry!.standings = { total: [0, 0, 0, 900], round2: [0, 0, 0, 800], place: [1, 2, 3, 0] };
    n = 4;
    return { session, contest };
  };

  it('sin guardar, el salón muestra los ganadores por defecto y el museo está vacío', async () => {
    const { contest } = await setup();
    const p = await contest.painting(1);
    expect(p?.winner.monName).toBe('BULBY');
    expect(p?.winner.category).toBe(3);
    expect(await contest.countMuseumPaintings()).toBe(0);
  });

  it('al ganar: el salón se desplaza, el artista guarda el último y el museo y la cinta se dan al aceptar', async () => {
    const { contest, session } = await setup();
    await contest.saveWinner('hall');
    await contest.saveWinner('artist');
    expect((await contest.painting(1))?.winner.species).toBe('squirtle');
    expect((await contest.painting(2))?.winner.monName).toBe('BULBY');
    const artist = await contest.painting(0);
    expect(artist?.isForArtist).toBe(true);
    expect(artist?.winner.category).toBe(5 % 3); // el segundo Random() % 3, categoría COOL
    expect(await contest.saveWinner('museum')).toBe(true);
    expect(await contest.countMuseumPaintings()).toBe(1);
    expect((await contest.painting(9))?.winner.species).toBe('squirtle');
    expect(contest.giveArtistRibbon()).toBe(true);
    expect(contest.giveArtistRibbon()).toBe(false);
    expect(session.requirePlayer().data.party[0]!.ribbons).toContain('artist');
  });
});
