import { afterEach, describe, expect, it } from 'vitest';
import { saveNames, startStage, type Stage } from './stage';

/** Cuántos ficheros se reparten las partidas, para hacerlas a la vez. */
const PARTS = 8;

/** En cada partida de prueba se juega un rato al azar, siempre igual: nada falla, el equipo sigue entero y se vuelve al mapa. */
export const explorePart = (part: number): void => {
  describe(`jugar al azar, parte ${part}`, () => {
    let s: Stage | null = null;
    afterEach(() => { s?.destroy(); s = null; });

    it.each(saveNames.map((name, i) => [name, i] as const).filter(([, i]) => i % PARTS === part))('%s', async (name, i) => {
      s = await startStage({ save: name });
      await s.run(60);
      // Primero, hablar con lo que haya delante.
      await s.press('a');
      await s.explore(1500, i + 1);
      await s.backToMap();
      expect(s.errors).toEqual([]);
      expect(s.app.session.requirePlayer().party.length).toBeGreaterThan(0);
      expect(s.app.session.currentMap?.contains(s.app.session.requirePlayer().position)).toBe(true);
    });
  });
};
