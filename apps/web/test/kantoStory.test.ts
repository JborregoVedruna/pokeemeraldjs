import { mkdirSync, writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { badTexts, breathe, hasKanto } from './harness';
import { beginJourney, CHAPTERS, missing, type Journey } from './kantoStory';

/** Con `WRITE_KANTO_SAVES=1` se vuelven a escribir las partidas de prueba (packages/pokefirered/saves). */
const SAVES = process.env['WRITE_KANTO_SAVES'] ? new URL('../../../packages/pokefirered/saves/', import.meta.url) : null;

describe.skipIf(!hasKanto)('la historia de Rojo Fuego, de verdad', () => {
  const pictures: string[] = [];
  let j: Journey;
  beforeAll(async () => {
    j = await beginJourney({ showMonPic: async (v) => void pictures.push(`${v.species} ${v.left},${v.top}`), hideMonPic: async () => void pictures.push('fuera') });
  });

  // Todos con la misma partida, uno detrás de otro.
  it.each(CHAPTERS)('$title', async ({ play, leaves, save }) => {
    if (save && SAVES) {
      const [mapId, x, y, facing] = save.at;
      j.strengthen(1);
      await j.arrive(mapId, x, y, facing);
      mkdirSync(SAVES, { recursive: true });
      writeFileSync(new URL(`${save.name}.json`, SAVES), `${JSON.stringify(await j.save(), null, 1)}\n`);
    }
    if (j.has('FLAG_SYS_POKEMON_GET')) j.strengthen();
    const { game } = j;
    const heard = game.said.length;
    await play(j);
    expect(missing(j, leaves)).toEqual([]);
    expect(badTexts(game.said.slice(heard))).toEqual([]);
    await breathe();
  });

  it('el inicial se ve en su ventana al preguntar por él', () => {
    expect(pictures.slice(0, 2)).toEqual(['bulbasaur 10,3', 'fuera']);
  });

  it('se ha pasado por los créditos con las ocho medallas', () => {
    expect(j.game.app.session.requirePlayer().data.badges).toHaveLength(8);
    expect(j.has('FLAG_SYS_GAME_CLEAR')).toBe(true);
  });
});
