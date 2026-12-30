import { describe, expect, it } from 'vitest';
import { hasKanto, KANTO, kantoSaveNames, startGame, type Game } from './harness';

/** El jugador de esa partida. */
const player = (g: Game) => g.app.session.requirePlayer();

describe.skipIf(!hasKanto)('las escaleras mecánicas', () => {
  it('giran por etapas mientras se sube, y paran al llegar a la otra planta', async () => {
    const save = kantoSaveNames[4]!;
    const game = await startGame(save, {}, undefined, undefined, KANTO);
    await game.moveTo(save, { mapId: 'CeladonCity_PokemonCenter_1F_Frlg', position: { x: 2, y: 6 }, facing: 'left' });
    const from = game.calls.length;
    await game.walk('left');
    expect(game.at()).toMatch(/^CeladonCity_PokemonCenter_2F_Frlg /);
    expect(game.calls.slice(from).filter((c) => c === 'setMetatiles').length).toBeGreaterThanOrEqual(6);
    // Y de vuelta, la de bajar.
    await game.goTo(1, 6);
    expect(game.at()).toBe('CeladonCity_PokemonCenter_1F_Frlg 2,6');
    expect(player(game).facing).toBe('right');
  });
});
