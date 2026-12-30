import { mkdirSync, writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { JOHTO, badTexts, breathe, dataWith, hasJohto } from './harness';
import { beginJourney, missing, type Journey } from './kantoStory';
import { JOHTO_CHAPTERS, JOHTO_START } from './johtoStory';

/** Con `WRITE_JOHTO_SAVES=1` se vuelven a escribir las partidas de prueba (packages/pokeheartgold/saves). */
const SAVES = process.env['WRITE_JOHTO_SAVES'] ? new URL('../../../packages/pokeheartgold/saves/', import.meta.url) : null;

describe.skipIf(!hasJohto)('la historia de HeartGold, de verdad', () => {
  let j: Journey;
  beforeAll(async () => {
    // A lo mismo se contesta que sí las primeras veces: HeartGold no acaba hasta que se acepta.
    const counter = (): ((question: string) => number) => {
      let [last, times] = ['', 0];
      return (question) => {
        times = question === last ? times + 1 : 0;
        last = question;
        return Math.floor(times / 3);
      };
    };
    const [asked, told] = [counter(), counter()];
    const choose = async (prompt: string, options: readonly string[]): Promise<number> => asked(`${prompt}|${options.join('|')}`) % options.length;
    const showMessage = async (pages: readonly string[]): Promise<boolean> => told(pages.join('|')) % 2 === 0;
    j = await beginJourney({ choose, showMessage }, JOHTO_START);
  });

  // Todos con la misma partida, uno detrás de otro.
  it.each(JOHTO_CHAPTERS)('$title', async ({ play, leaves, save }) => {
    // La partida que se guarda antes de cada trozo, en un sitio donde se pueda estar de pie.
    if (save) {
      const { data: map } = await dataWith({}, JOHTO).getMap(save.at[0] as never);
      expect(map.tiles[save.at[2] * map.width + save.at[1]]?.collision).toBe(0);
    }
    if (save && SAVES) {
      const [mapId, x, y, facing] = save.at;
      j.strengthen(1);
      await j.arrive(mapId, x, y, facing);
      mkdirSync(SAVES, { recursive: true });
      writeFileSync(new URL(`${save.name}.json`, SAVES), `${JSON.stringify(await j.save(), null, 1)}\n`);
    }
    if (j.has('FLAG_GOT_STARTER')) j.strengthen();
    const { game } = j;
    const heard = game.said.length;
    await play(j);
    // Si se ha perdido un combate (se despierta en casa o en un Centro), se cura y se vuelve a intentar, como haría un jugador.
    const lost = (): boolean => game.app.session.lastBattleOutcome === 'lose' && missing(j, leaves).length > 0;
    for (let tries = 0; tries < 3 && lost(); tries++) {
      j.strengthen();
      await play(j);
    }
    expect(missing(j, leaves)).toEqual([]);
    expect(badTexts(game.said.slice(heard))).toEqual([]);
    await breathe();
  });
});
