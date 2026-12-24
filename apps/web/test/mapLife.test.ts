import { describe, expect, it } from 'vitest';
import { TilePosition } from '@pokejs/core';
import { startGame, type Game, type Spot } from './harness';

const at = (mapId: string, x: number, y: number, facing: Spot['facing'] = 'down'): Spot => ({ mapId, position: { x, y }, facing });
/** Cuántas veces sale un combate andando de un lado a otro. */
const battles = async (game: Game, laps: number): Promise<number> => {
  for (let i = 0; i < laps; i++) await game.walk('left', 'left', 'right', 'right');
  return game.events.filter((e) => e.type === 'battle.started').length;
};
const tick = async (game: Game, times: number): Promise<void> => {
  for (let i = 0; i < times; i++) await game.send({ type: 'world.tick' } as never);
};

describe('la vida del mapa', () => {
  it('en Malvalanova hay salvajes (MB_INDOOR_ENCOUNTER)', async () => {
    const game = await startGame('09-mauville');
    {
      await game.moveTo('09-mauville', at('NewMauville_Inside', 33, 34, 'left'));
      expect(game.app.session.effectiveMap().tileAt(TilePosition.of(33, 34)).behavior).toBe('indoor_encounter');
      expect(await battles(game, 60)).toBeGreaterThan(0);
    }
  }, 60_000);

  it('los ninjas de la Ruta 113 están bajo la ceniza hasta que ven al jugador, y desde entonces no se mueven', async () => {
    const game = await startGame('09-mauville');
    await game.moveTo('09-mauville', at('Route113', 29, 8, 'up'));
    const ninja = [...game.app.session.objects.values()].find((o) => o.event.disguise === 'buried' && o.x === 29)!;
    expect(game.app.session.buriedObjects.has(ninja.event.localId)).toBe(true);
    await game.walk('up');
    expect(game.calls).toContain('playFieldEffect');
    expect(game.app.session.buriedObjects.has(ninja.event.localId)).toBe(false);
    expect(ninja.movement).toBeNull();
    expect(game.events.some((e) => e.type === 'battle.ended')).toBe(true);
  }, 60_000);

  it('quien hace un recorrido no para, y los demás también se mueven mientras el jugador anda', async () => {
    const game = await startGame('09-mauville');
    await game.moveTo('09-mauville', at('Route117', 5, 5));
    const patrols = [...game.app.session.objects.values()].filter((o) => o.event.movement?.kind === 'patrol');
    expect(patrols.length).toBeGreaterThan(0);
    const start = patrols.map((o) => `${o.x},${o.y}`);
    await tick(game, 1);
    expect(patrols.map((o) => `${o.x},${o.y}`)).not.toEqual(start);
    const places = new Set<string>();
    for (let i = 0; i < 40; i++) {
      await game.walk(i % 2 ? 'left' : 'right');
      places.add(patrols.map((o) => `${o.x},${o.y}`).join());
    }
    expect(places.size).toBeGreaterThan(3);
  }, 60_000);

  it('los que imitan al jugador en la hierba de la Ruta 119 dan su paso a la vez', async () => {
    const game = await startGame('09-mauville');
    await game.moveTo('09-mauville', at('Route119', 16, 118, 'up'));
    const copies = [...game.app.session.objects.values()].filter((o) => o.event.movement?.kind === 'copy');
    expect(copies.length).toBe(6);
    await tick(game, 1);
    const before = copies.map((o) => `${o.x},${o.y},${o.facing}`);
    await game.walk('left', 'left', 'right');
    expect(copies.map((o) => `${o.x},${o.y},${o.facing}`)).not.toEqual(before);
  }, 60_000);
});
