import { describe, expect, it } from 'vitest';
import { badTexts, saveNames, startGame } from './harness';

/** Todas las partidas de prueba: se cargan, se juega un poco y se guardan. */
describe('partidas de prueba', () => {
  it.each(saveNames)('%s se carga, se juega y se guarda', async (name) => {
    const game = await startGame(name);
    const { app } = game;
    expect(app.queries.player()?.party.length).toBeGreaterThan(0);
    await game.send({ type: 'player.interact' });
    for (let i = 0; i < 3; i++) await game.send({ type: 'world.tick' });
    await game.walk('down', 'down', 'left', 'left', 'up', 'up', 'right', 'right');
    if (game.over) return;
    expect(app.session.mode).toBe('overworld');
    expect(badTexts(game.said)).toEqual([]);

    const before = app.queries.player();
    expect(await game.send({ type: 'game.save', slot: 'otra' })).toBe(true);
    const saved = await app.queries.exportSave('otra');
    // Lo guardado es JSON: nada se pierde al escribirlo.
    expect(JSON.parse(JSON.stringify(saved?.player))).toEqual(JSON.parse(JSON.stringify({ ...before, playTimeMs: saved?.player.playTimeMs })));
  });
});
