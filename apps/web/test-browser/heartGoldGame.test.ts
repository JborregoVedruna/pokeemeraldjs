import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerTexts } from '@pokejs/core';
import { loadHeartGoldGame } from '@pokejs/pokeheartgold';

describe('la definición de HeartGold', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it.each([
    ['el fichero no está', async () => ({ ok: false })],
    ['falla la red', async () => { throw new Error('sin red'); }],
    ['no es un JSON', async () => ({ ok: true, json: async () => { throw new SyntaxError('mal'); } })],
  ])('si %s, arranca sin presentación y guarda en sus ranuras', async (_, answer) => {
    vi.stubGlobal('fetch', vi.fn(answer));
    expect(await loadHeartGoldGame('/data/')).toEqual({ saves: 'heartgold' });
  });

  it('con sus datos: la portada, Oak con chico y chica, y dónde se empieza', async () => {
    const game = await loadHeartGoldGame('/heartgold/data/');
    expect(game).toMatchObject({ saves: 'heartgold', start: { mapId: 'NewBarkPlayerHouse2F', money: 3000 }, professor: { demoSpecies: 'marill' } });
    expect(game.title?.screen).toBeTypeOf('function');
    // Los textos se cargan después: se piden al enseñarlos.
    registerTexts('en', { gText_Boy: 'BOY', gText_Girl: 'GIRL' });
    expect(game.professor?.characters.map((c) => [c.gender, c.label])).toEqual([['male', 'BOY'], ['female', 'GIRL']]);
    expect(game.starterScreen).toBeDefined();
  });
});
