import { readdirSync } from 'node:fs';
import type { FeatureConfig, MapEvent, MapId } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { breathe, dataWith, startGame, type Game } from './harness';
import { randomAnswers } from './randomAnswers';
import { WORLDS, beside } from './worlds';

/** Lo que el juego puede pedir y no encontrar: cada vez falta una cosa. */
const OPTIONAL = [
  'getItem', 'getMove', 'getSpecies', 'getAbility', 'getTrainer', 'getAllItems', 'getAllMoves', 'getAllSpecies', 'getHealLocations', 'getBerries', 'getRegionMap', 'getDecorations', 'getEasyChat',
  'getBattlePartner', 'getContest', 'getFrontier', 'getMatchCall', 'getTrainerHill', 'getTrainerTower', 'getAthletics', 'getChallenges', 'getStrings',
] as const;

describe('a un juego propio le pueden faltar datos', () => {
  it.each(WORLDS.map((w) => [w.game, w] as const))('%s: con cada cosa que falta, se sigue o se dice cuál es; nunca revienta', async (game, { base, saves }) => {
    // Un repositorio aparte, que falla en lo que toque.
    const features = { 'prueba.faltan': 1 } as unknown as FeatureConfig;
    const repository = dataWith(features, base) as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
    let missing: string | null = null;
    let asked = 0;
    for (const name of OPTIONAL) {
      const real = repository[name]?.bind(repository);
      if (!real) continue;
      repository[name] = async (...args) => {
        if (missing !== name) return real(...args);
        asked++;
        throw new Error(`${name} no encontrado: ${String(args[0] ?? '')}`);
      };
    }
    const save = saves.at(-1)!;
    const times = { times: 0 };
    const begin = (): Promise<Game> => { missing = null; return startGame(save, randomAnswers(23, times), 23, features, base); };
    let play = await begin();
    const wrong: string[] = [];
    const names = readdirSync(new URL(`../../../packages/${game}/public/data/maps/`, import.meta.url)).map((f) => f.replace('.json', '')).sort();
    let turn = 0;
    for (const name of names.filter((n) => !/BattleFactory|Dome(?:PreBattle|Battle)Room$/.test(n))) {
      const map = (await dataWith({}, base).getMap(name as MapId)).data;
      for (const event of (map.events as readonly MapEvent[]).filter((e) => e.kind !== 'coord_trigger' && e.kind !== 'weather_trigger')) {
        await breathe();
        times.times = 0;
        const lacking = OPTIONAL[turn++ % OPTIONAL.length]!;
        try {
          missing = null;
          await play.moveTo(save, { mapId: name, ...beside(map, event.at) });
          missing = lacking;
          await play.send({ type: 'player.interact' });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          // En las salas de un reto, sin haberlo empezado, no se puede estar.
          if (!/no encontrad|ningún reto en marcha/.test(message)) wrong.push(`${name} ${event.kind} (${event.at.x},${event.at.y}) sin ${lacking}: ${message}`);
          play = await begin();
        }
        if (play.over) play = await begin();
        play.said.length = 0;
        play.calls.length = 0;
        play.events.length = 0;
      }
    }
    missing = null;
    expect(asked).toBeGreaterThan(100);
    expect(wrong).toEqual([]);
  }, 600_000);
});
