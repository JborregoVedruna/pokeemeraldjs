import { describe, expect, it } from 'vitest';
import { badTexts, startGame, type Answers } from './harness';
import { randomAnswers } from './randomAnswers';

/** Dónde se pide cada reto: la partida, a quién se le habla y si sale por esa casilla. */
const DESKS = [
  ['la Torre, individual', '23b-battle-tower', 6, 6], ['la Torre, doble', '23b-battle-tower', 10, 6], ['la Torre, con pareja', '23b-battle-tower', 14, 6],
  ['el Palacio, individual', '23d-battle-palace', 5, 7], ['el Palacio, doble', '23d-battle-palace', 19, 7],
  ['el Domo, individual', '23j-battle-dome', 5, 11], ['el Domo, doble', '23j-battle-dome', 17, 11],
  ['la Fábrica, individual', '23h-battle-factory', 4, 8], ['la Fábrica, doble', '23h-battle-factory', 14, 8],
  ['la Arena', '23f-battle-arena', 7, 8], ['el Pique', '23l-battle-pike', 5, 6], ['la Pirámide', '23k-battle-pyramid', 7, 13],
  ['la carpa de Verdanturf', '23e-verdanturf-tent', 6, 6], ['la carpa de Fallarbor', '23g-fallarbor-tent', 6, 6], ['la carpa de Slateport', '23i-slateport-tent', 6, 6],
] as const;

/** Quien va a por el reto: nivel libre, sin retirarse ni descansar. */
const eager: Answers = {
  showMessage: async (pages) => !/quit|cancel|retire|rest\b|record/i.test(pages.join(' ')),
  choose: async (_prompt, options) => Math.max(0, options.findIndex((o) => /CHALLENGE|OPEN LEVEL|GO ON|READY TO START|CONTINUE|^YES/i.test(o))),
};

describe('un reto entero en cada sitio del Frente Batalla', () => {
  it.each(DESKS)('%s: se entra, se combate y se vuelve a la recepción con el equipo de siempre', async (_, save, x, y) => {
    const game = await startGame(save, eager);
    const lobby = game.app.session.requirePlayer().data.location.mapId;
    const team = (): readonly string[] => game.app.session.requirePlayer().data.party.map((m) => m.uid);
    // La sala doble pide cuatro.
    const four = [...game.app.session.requirePlayer().data.party, { ...game.app.session.requirePlayer().data.party[0]!, uid: 'cuarto', speciesId: 'gardevoir', abilityId: 'trace', gender: 'female' }];
    await game.moveTo(save, { mapId: lobby, position: { x, y }, facing: 'up' }, save === '23b-battle-tower' ? { party: four } : {});
    const before = team();
    await game.send({ type: 'player.interact' });
    expect(game.events.some((e) => e.type === 'battle.started') || game.app.session.requirePlayer().data.location.mapId !== lobby).toBe(true);
    // La Pirámide, el Pique y la sala donde se busca pareja se recorren andando: aquí basta con entrar.
    if (!/pyramid|pike/.test(save) && x !== 14) {
      expect(game.app.session.requirePlayer().data.location.mapId).toBe(lobby);
      expect(team()).toEqual(before);
    }
    expect(badTexts(game.said)).toEqual([]);
  }, 60_000);

  it.each(DESKS)('%s, contestando al azar', async (_, save, x, y) => {
    const said: string[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const asked = { times: 0 };
      const random = randomAnswers(seed, asked);
      const game = await startGame(save, { ...random, choose: async (prompt, options, settings) => (seed % 2 ? eager.choose!(prompt, options, settings) : random.choose!(prompt, options, settings)) }, seed);
      const { mapId } = game.app.session.requirePlayer().data.location;
      await game.moveTo(save, { mapId, position: { x, y }, facing: 'up' });
      for (let i = 0; i < 3 && game.app.session.requirePlayer().data.location.mapId === mapId; i++) {
        asked.times = 0;
        await game.goTo(x, y);
        await game.send({ type: 'player.face', direction: 'up' } as never).catch(() => undefined);
        await game.send({ type: 'player.interact' });
      }
      expect(game.app.session.requirePlayer().data.party.length).toBeGreaterThan(0);
      said.push(...game.said);
    }
    expect(badTexts(said)).toEqual([]);
  }, 60_000);
});
