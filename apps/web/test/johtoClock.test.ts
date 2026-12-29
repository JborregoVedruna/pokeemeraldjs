import { afterEach, describe, expect, it } from 'vitest';
import { hasJohto, JOHTO, startGame, startTime } from './harness';

const SAVE = 'johto/05-gym-bugsy';
/** Oculta a Tuscany, que solo está los martes en la Ruta 29. */
const TUSCANY = 'FLAG_UNK_207';
const { at: usual } = startTime;

describe.skipIf(!hasJohto)('el reloj de Johto es el del dispositivo', () => {
  afterEach(() => void (startTime.at = usual));

  it.each([['domingo', 27, true], ['lunes', 28, true], ['martes', 29, false], ['miércoles', 30, true]])('el %s se nota quién está en la Ruta 29', async (_, day, hidden) => {
    startTime.at = new Date(2026, 11, day, 12).getTime();
    const game = await startGame(SAVE, {}, 7, {}, JOHTO);
    // Se entra andando desde Pueblo Primavera: al cambiar de mapa se decide quién está.
    await game.moveTo(SAVE, { mapId: 'NewBark', position: { x: 0, y: 14 }, facing: 'left' });
    await game.walk('left');
    expect(game.at()).toMatch(/^Route29/);
    expect(game.app.session.requirePlayer().hasFlag(TUSCANY)).toBe(hidden);
  });
});
