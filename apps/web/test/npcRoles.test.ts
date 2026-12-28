import { describe, expect, it } from 'vitest';
import { badTexts, breathe, startGame } from './harness';
import { randomAnswers } from './randomAnswers';

const MAUVILLE = { mapId: 'MauvilleCity_PokemonCenter_1F', position: { x: 2, y: 4 }, facing: 'up' } as const;
const LILYCOVE = { mapId: 'LilycoveCity_PokemonCenter_1F', position: { x: 1, y: 4 }, facing: 'up' } as const;
const SAVE = '22d-hall-of-fame-pc';

/** Habla muchas veces con quien esté ahí, contestando al azar, sin volver a cargar la partida entre medias. */
const talk = async (spot: typeof MAUVILLE | typeof LILYCOVE, trainerId: number, patch: Record<string, unknown> = {}) => {
  const said: string[] = [];
  const states: unknown[] = [];
  for (let seed = 1; seed <= 12; seed++) {
    const asked = { times: 0 };
    const game = await startGame(SAVE, randomAnswers(seed, asked), seed);
    const { inventory } = game.app.session.requirePlayer().data;
    await game.moveTo(SAVE, spot, { trainerId, rotatingNpc: undefined, lady: undefined, stats: { steps: 90_000, saved_game: 30, trainer_battles: 200, wild_battles: 300, fishing_encounters: 50, pokemon_trades: 9 }, inventory: { ...inventory, items: [...inventory.items, { itemId: 'nugget', quantity: 3 }, { itemId: 'revive', quantity: 3 }] }, ...patch });
    for (let i = 0; i < 14; i++) {
      asked.times = 0;
      await breathe();
      await game.send({ type: 'player.interact' });
      const { data } = game.app.session.requirePlayer();
      states.push(spot === MAUVILLE ? data.rotatingNpc : data.lady);
      expect(data.party).toHaveLength(3);
    }
    said.push(...game.said);
  }
  expect(badTexts(said)).toEqual([]);
  return { said, states: states as Record<string, unknown>[] };
};

describe('el personaje que cambia de papel, hablando muchas veces con él', () => {
  it('el bardo canta y se le cambia la letra', async () => {
    const { states } = await talk(MAUVILLE, 0);
    expect(states.every((s) => s?.kind === 'bard')).toBe(true);
    expect(states.some((s) => s.songChanged)).toBe(true);
  });

  it('el hipster enseña una palabra al día', async () => {
    const { states } = await talk(MAUVILLE, 2);
    expect(states.some((s) => s?.kind === 'hipster' && s.taughtWord)).toBe(true);
  });

  it('el comerciante cambia un adorno por otro, que pasa a ser suyo', async () => {
    const { states } = await talk(MAUVILLE, 4, { decorations: ['small_desk', 'pokemon_desk', 'red_brick', 'pichu_doll', 'cute_tv'] });
    const traded = states.find((s) => s?.kind === 'trader' && s.traded) as { traderItems: { name: string; decoration: string }[] } | undefined;
    expect(traded?.traderItems.some((t) => ['small_desk', 'pokemon_desk', 'red_brick', 'pichu_doll', 'cute_tv'].includes(t.decoration))).toBe(true);
  });

  it('el cuentacuentos aprende historias de las estadísticas del jugador y las cuenta', async () => {
    const { states } = await talk(MAUVILLE, 6);
    expect(states.some((s) => s?.kind === 'storyteller' && (s.tales as unknown[]).length > 0)).toBe(true);
  });

  it('Giddy no se calla', async () => {
    const { said, states } = await talk(MAUVILLE, 8);
    expect(states.some((s) => s?.kind === 'giddy' && Number(s.questionNum) > 2)).toBe(true);
    expect(new Set(said).size).toBeGreaterThan(15);
  });
});

describe('las tres damas', () => {
  it.each([[0, 'quiz'], [2, 'favor'], [4, 'contest']] as const)('con el ID %i: %s', async (trainerId, kind) => {
    const { said, states } = await talk(LILYCOVE, trainerId);
    expect(new Set(states.map((s) => s?.[kind] !== undefined))).toEqual(new Set([true]));
    // Según lo que se le conteste cambia de estado.
    expect(new Set(states.map((s) => JSON.stringify(s))).size).toBeGreaterThan(3);
    expect(new Set(said).size).toBeGreaterThan(5);
  });
});
