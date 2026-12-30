import { describe, expect, it } from 'vitest';
import { startGame } from './harness';

describe('los puentes de Hoenn', () => {
  // Una casilla de agua justo encima de cada puente y la primera de agua al otro lado.
  it.each([['Route110', 20, 29, 33], ['Route119', 18, 32, 35], ['Route120', 18, 14, 17], ['Route120', 27, 66, 69]])('en %s se navega por debajo (%i,%i)', async (mapId, x, from, to) => {
    const game = await startGame('04-rustboro');
    await game.moveTo('04-rustboro', { mapId, position: { x, y: from }, facing: 'down' }, { movementMode: 'surf', repelSteps: 250 });
    await game.walk(...Array.from({ length: to - from }, () => 'down' as const));
    const { location, movementMode } = game.app.session.requirePlayer().data;
    expect([location.position, movementMode]).toEqual([{ x, y: to }, 'surf']);
  });
});

describe('el cuentacuentos de Malvalona', () => {
  it.each([true, false])('entre un cuento y otro pregunta de verdad, y sigue con cualquier respuesta (%s)', async (yes) => {
    const asked: unknown[] = [];
    // La pregunta va sola, detrás del texto que ya se ha leído.
    const game = await startGame('04-rustboro', { showMessage: async (pages, options) => { if ((options as { ask?: string } | undefined)?.ask) asked.push(pages); return yes; } });
    await game.app.scripts.run('MauvilleCity_PokemonCenter_1F_EventScript_GiddyTellTale');
    expect(asked.length).toBeGreaterThan(0);
  });
});
