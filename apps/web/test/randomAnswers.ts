import { readdirSync } from 'node:fs';
import { SeededRandom, type MapEvent, type MapId } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { badTexts, breathe, dataWith, startGame, type Answers, type Game } from './harness';
import { screensAtRandom } from './screens';
import { WORLDS, beside } from './worlds';

/** Lo que se lleva: de todo, para que ningún menú se quede en «no tienes». */
const RICH = { money: 999999, coins: 5000 };

/** A estas salas del Frente solo se llega con el reto empezado (el equipo alquilado o elegido): aparecer dentro sin él no es una partida posible. */
const NEEDS_CHALLENGE = /^BattleFrontier_BattleFactory(?:PreBattle|Battle)Room$|Dome(?:PreBattle|Battle)Room$/;

/** Contesta a todo al azar, siempre con algo que la pantalla de verdad podría devolver. */
export const randomAnswers = (seed: number, asked: { times: number }): Answers => {
  const random = new SeededRandom(seed);
  const below = (n: number): number => (n > 0 ? random.nextInt(n) : -1);
  // Quien no sale nunca de un menú acaba saliendo.
  const tired = (): boolean => ++asked.times > 40;
  const orLeave = (n: number, cancellable = true): number => (cancellable && (tired() || random.nextInt(5) === 0) ? -1 : below(n));
  return {
    ...screensAtRandom(random),
    showMessage: async () => (tired() ? random.nextInt(2) === 0 : random.nextInt(4) > 0),
    choose: async (_prompt, options, settings) => (settings?.cancellable ? orLeave(options.length) : tired() ? options.length - 1 : below(options.length)),
    chooseFromList: async ({ rows, cancellable }) => orLeave(rows.length, cancellable !== false),
    chooseQuantity: async ({ max }) => (random.nextInt(5) === 0 ? 0 : 1 + below(max)),
    choosePartyMon: async () => (random.nextInt(6) === 0 ? -1 : below(3)),
    chooseMoveToForget: async () => random.nextInt(5),
    chooseBagItem: async () => (random.nextInt(4) === 0 ? null : (['oran_berry', 'potion', 'poke_ball', 'orange_mail'][below(4)] as never)),
    choosePokeblock: async (blocks) => (random.nextInt(4) === 0 ? -1 : below(blocks.length)),
    composeEasyChat: async ({ words, groups }) => {
      if (random.nextInt(5) === 0) return null;
      const list = groups.flatMap((g) => g.words);
      return words.map(() => list[below(list.length)]!.word);
    },
    battleAsk: async () => random.nextInt(2) === 0,
    askText: async (_prompt, { initial }) => (random.nextInt(2) === 0 ? 'AZAR' : initial),
    factorySelect: async () => [below(2), 2 + below(2), 4 + below(2)],
  };
};

/** Con cada persona, cartel y objeto de cada mapa de un juego, contestando al azar: nada falla y la partida sigue siendo válida. */
export const talkAtRandom = (folder: string, seed: number): void => {
  const world = WORLDS.find((w) => w.game === folder);
  describe.skipIf(!world)(`contestar al azar en ${folder}`, () => {
    it(`semilla ${seed}`, async () => {
      const { base, saves } = world!;
      const save = saves.at(-1)!;
      const mapNames = readdirSync(new URL(`../../../packages/${folder}/public/data/maps/`, import.meta.url)).map((f) => f.replace('.json', '')).sort();
      const asked = { times: 0 };
      const begin = (): Promise<Game> => startGame(save, randomAnswers(seed, asked), seed, {}, base);
      let game = await begin();
      const bag = { ...game.app.session.requirePlayer().data.inventory };
      const inventory = { ...bag, berries: ['oran_berry', 'sitrus_berry', 'pomeg_berry'].map((itemId) => ({ itemId, quantity: 50 })) };
      const wrong: string[] = [];
      let talked = 0;
      for (const name of mapNames.filter((n) => !NEEDS_CHALLENGE.test(n))) {
        const map = (await dataWith({}, base).getMap(name as MapId)).data;
        const things = (map.events as readonly MapEvent[]).filter((e) => e.kind !== 'coord_trigger' && e.kind !== 'weather_trigger')
          .map((e) => ({ at: e.at, label: 'scriptId' in e ? String(e.scriptId) : e.kind }));
        // Y una casilla de cada clase: el PC, la tele, las estanterías, los mapas…
        const seen = new Set<string>();
        map.tiles.forEach(({ behavior }, i) => {
          if (seen.has(behavior)) return;
          seen.add(behavior);
          things.push({ at: { x: i % map.width, y: Math.floor(i / map.width) } as MapEvent['at'], label: behavior });
        });
        for (const thing of things) {
          await breathe();
          asked.times = 0;
          const label = `${name} ${thing.label} (${thing.at.x},${thing.at.y})`;
          try {
            await game.moveTo(save, { mapId: name, ...beside(map, thing.at) }, { ...RICH, inventory });
            await game.send({ type: 'player.interact' });
            talked++;
            const bad = badTexts(game.said);
            if (bad.length > 0) wrong.push(`${label}: ${bad[0]}`);
            if (!game.over) {
              const { party, money } = game.app.session.requirePlayer().data;
              if (party.length < 1 || party.length > 6 || !(money >= 0 && money <= 999999)) wrong.push(`${label}: ${party.length} Pokémon, ${money} de dinero`);
            }
          } catch (error) {
            wrong.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
            game = await begin();
          }
          game.said.length = 0;
          game.calls.length = 0;
          game.events.length = 0;
          if (game.over) game = await begin();
        }
      }
      expect(talked).toBeGreaterThan(2000);
      expect(wrong).toEqual([]);
    }, 300_000);
  });
};
