import { readdirSync, readFileSync } from 'node:fs';
import type { Direction, MapEvent, MapId, WorldMapData } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { breathe, badTexts, dataWith, hasKanto, KANTO, startGame } from './harness';

/** Cada juego, con una partida recién empezada y otra con el juego terminado. */
const WORLDS = [
  { game: 'pokeemerald', base: '', saves: ['01-littleroot', '22d-hall-of-fame-pc'], things: 3500 },
  { game: 'pokefirered', base: KANTO, saves: ['kanto/01-pallet', 'kanto/19-champion'], things: 2500 },
].filter(({ base }) => !base || hasKanto);

const SIDES: readonly (readonly [Direction, number, number])[] = [['up', 0, 1], ['down', 0, -1], ['left', 1, 0], ['right', -1, 0]];

/** La casilla libre desde la que se llega a algo, mirándolo. */
const beside = (map: WorldMapData, at: { x: number; y: number }): { position: { x: number; y: number }; facing: Direction } => {
  const free = ([, dx, dy]: (typeof SIDES)[number]): boolean => {
    const [x, y] = [at.x + dx, at.y + dy];
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
    return map.tiles[y * map.width + x]?.collision !== 1 && !map.events.some((e) => e.at.x === x && e.at.y === y);
  };
  const [facing, dx, dy] = SIDES.find(free) ?? SIDES[0]!;
  return { position: { x: at.x + dx, y: at.y + dy }, facing };
};

describe.each(WORLDS)('el mundo de $game', ({ game: folder, base, saves, things }) => {
  const mapNames = readdirSync(new URL(`../../../packages/${folder}/public/data/maps/`, import.meta.url)).map((f) => f.replace('.json', '')).sort();
  const mapData = async (name: string): Promise<WorldMapData> => (await dataWith({}, base).getMap(name as MapId)).data;

  it('los movimientos y los Pokémon de todos los entrenadores están en el catálogo', () => {
    const read = (path: string): unknown => JSON.parse(readFileSync(new URL(`../../../packages/${path}`, import.meta.url), 'utf8'));
    const ids = (name: string): Set<string> => new Set((read(`pokeengine/public/data/${name}.json`) as { id: string }[]).map((x) => x.id));
    const known = { moves: ids('moves'), species: ids('species') };
    const wrong = new Set<string>();
    let mons = 0;
    const visit = (value: unknown): void => {
      if (!value || typeof value !== 'object') return;
      const { speciesId, moves } = value as { speciesId?: unknown; moves?: unknown };
      if (typeof speciesId === 'string') {
        mons++;
        if (!known.species.has(speciesId)) wrong.add(speciesId);
        if (Array.isArray(moves)) for (const move of moves) if (typeof move === 'string' && !known.moves.has(move)) wrong.add(move);
      }
      Object.values(value).forEach(visit);
    };
    visit(read(`${folder}/public/data/trainers.json`));
    if (base) visit(read(`${folder}/public/data/trainer_tower.json`));
    expect(mons).toBeGreaterThan(1000);
    expect([...wrong]).toEqual([]);
  });

  it('cada puerta lleva a una casilla que existe', async () => {
    const wrong: string[] = [];
    for (const name of mapNames) {
      await breathe();
      const map = await mapData(name);
      for (const [i, warp] of map.warps.entries()) {
        if (/DYNAMIC|NONE/.test(String(warp.destinationMap)) || !warp.destinationMap) continue;
        const target = mapNames.includes(String(warp.destinationMap)) ? await mapData(String(warp.destinationMap)) : null;
        if (!target || !target.warps[Number(warp.destinationWarpId)]) wrong.push(`${name}#${i} -> ${String(warp.destinationMap)}#${String(warp.destinationWarpId)}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  // Con la partida recién empezada y con el juego terminado: se habla con todos, se leen los carteles y se pisa cada disparador.
  it.each(saves)('se puede tratar con todo lo que hay en los mapas (%s)', async (save) => {
    const wrong: string[] = [];
    let talked = 0;
    let game = await startGame(save, {}, 7, {}, base);
    for (const name of mapNames) {
      await breathe();
      const map = await mapData(name);
      for (const event of map.events as readonly MapEvent[]) {
        const from = beside(map, event.at);
        const label = `${name} ${event.kind} ${'scriptId' in event ? String(event.scriptId) : ''} (${event.at.x},${event.at.y})`;
        try {
          await game.moveTo(save, { mapId: name, ...from });
          if (event.kind === 'coord_trigger' || event.kind === 'weather_trigger') await game.walk(from.facing);
          else await game.send({ type: 'player.interact' });
          await game.walk('down', 'up');
          talked++;
          const bad = badTexts(game.said);
          if (bad.length > 0) wrong.push(`${label}: ${bad[0]}`);
        } catch (error) {
          wrong.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
          game = await startGame(save, {}, 7, {}, base);
        }
        game.said.length = 0;
        game.calls.length = 0;
        game.events.length = 0;
        if (game.over) game = await startGame(save, {}, 7, {}, base);
      }
    }
    expect(talked).toBeGreaterThan(things);
    expect(wrong).toEqual([]);
  }, 170_000);
});
