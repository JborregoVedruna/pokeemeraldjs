import { describe, expect, it } from 'vitest';
import { TilePosition, type CameraSpot, type Film, type MapDescent, type MapStage } from '@pokejs/core';
import { JOHTO, badTexts, hasJohto, startGame, type Game } from './harness';

/** Juega un guion en un mapa y dice, en orden, lo que se ve encima de él. */
const watch = async (map: string, x: number, y: number, ...scripts: readonly string[]) => {
  const seen: string[] = [];
  const game = await startGame('johto/18-ho-oh', {
    playFilm: async (film: Film) => { seen.push(`película ${film.shots.map((s) => s.scene.replace(/_(day|evening|night)$/, '')).join('+')}`); },
    showMapEffect: async (stage: MapStage, index: number, object?: number) => { seen.push(`+${stage.effects[index]?.scene}${stage.effects[index]?.onObject ? `@${object}` : ''}`); },
    hideMapEffect: async (stage: MapStage, index: number) => { seen.push(`-${stage.effects[index]?.scene ?? 'todo'}`); },
    panCamera: async (spot: CameraSpot | null) => { seen.push(spot ? `cámara ${spot.x},${spot.y}` : 'cámara al jugador'); },
    flyDown: async (descent: MapDescent) => { seen.push(`baja ${descent.object}`); },
  } as never, 1, {}, JOHTO);
  game.app.session.player = game.app.session.requirePlayer().moveTo(map as never, TilePosition.of(x, y), 'up');
  for (const script of scripts) await game.app.scripts.run(script, null);
  expect(badTexts(game.said)).toEqual([]);
  return seen;
};

describe.runIf(hasJohto)('lo que se ve encima del mapa', () => {
  it('la llegada de Ho-Oh: la campana, las hojas, la película y él bajando', async () => {
    const seen = await watch('BellTowerRoof', 10, 13, 'Script_D17R0110_006');
    expect(seen[0]).toBe('+map_bell_rise');
    expect(seen).toEqual(expect.arrayContaining(['+map_leaves', '+map_bells_tower', '-todo', 'película ho_oh0+ho_oh1', 'baja 6', '+map_arrival_tower']));
    expect(seen.indexOf('película ho_oh0+ho_oh1')).toBeLessThan(seen.indexOf('baja 6'));
    // Y al final la cámara vuelve con el jugador.
    expect(seen.filter((s) => s.startsWith('cámara')).at(-1)).toBe('cámara al jugador');
  });

  it('la de Lugia: las olas, el brillo del ojo y la película de la cascada', async () => {
    const seen = await watch('WhirlIslandsB3FLugiaCave', 13, 30, 'Script_D40R0107_005');
    expect(seen).toEqual(expect.arrayContaining(['+map_waves', '+map_bells_cave', '+map_eye', 'película lugia', 'baja 6', '+map_arrival_cave']));
    expect(seen.filter((s) => s.startsWith('cámara')).at(-1)).toBe('cámara al jugador');
  });
});

/** Lo que hay en la mochila de unos objetos. */
const carried = (game: Game, ...items: readonly string[]): number[] => {
  const bag = Object.values(game.app.session.requirePlayer().data.inventory).flat() as { itemId: string; quantity: number }[];
  return items.map((id) => bag.find((s) => s.itemId === id)?.quantity ?? 0);
};
/** Cambia las banderas y las variables de quien juega. */
const mark = (game: Game, flags: readonly string[], vars: Readonly<Record<string, number>> = {}): void => {
  let player = game.app.session.requirePlayer();
  for (const flag of flags) player = player.setFlag(flag);
  for (const [name, value] of Object.entries(vars)) player = player.setVar(name, value);
  game.app.session.player = player;
};

describe.runIf(hasJohto)('los legendarios de las dos versiones, en la misma partida', () => {
  it('Don Pokémon da los dos orbes', async () => {
    const game = await startGame('johto/18-ho-oh', {}, 1, {}, JOHTO);
    await game.moveTo('johto/18-ho-oh', { mapId: 'Route30MrPokemonHouse', position: { x: 5, y: 7 }, facing: 'up' } as never);
    await game.app.scripts.run('Script_R30R0201_At02B0', null);
    await game.app.scripts.run('Script_R30R0201_002', null);
    const [red, blue] = carried(game, 'red_orb', 'blue_orb');
    expect(red).toBeGreaterThan(0);
    expect(blue).toBeGreaterThan(0);
    expect(badTexts(game.said)).toEqual([]);
  });

  it('la Torre Oculta lleva a Kyogre, después a Groudon y al final a Rayquaza', async () => {
    const game = await startGame('johto/18-ho-oh', {}, 1, {}, JOHTO);
    await game.moveTo('johto/18-ho-oh', { mapId: 'Route47', position: { x: 24, y: 38 }, facing: 'up' } as never);
    /** A dónde lleva la puerta de la torre con lo que haya pasado. */
    const door = async (flags: readonly string[] = [], vars: Readonly<Record<string, number>> = {}): Promise<string | undefined> => {
      mark(game, flags, vars);
      await game.app.scripts.run('Script_R47_002', null);
      return game.app.session.requireMap().warpAt(TilePosition.of(23, 37))?.destinationMap;
    };
    expect(await door()).toBe('EmbeddedTowerKyogreRoom');
    expect(await door(['FLAG_CAUGHT_KYOGRE'], { VAR_SCENE_EMBEDDED_TOWER: 4 })).toBe('EmbeddedTowerGroudonRoom');
    expect(await door([], { VAR_SCENE_EMBEDDED_TOWER: 5 })).toBe('EmbeddedTowerRayquazaRoom');
  });

  it('Groudon está aunque ya se haya capturado a Kyogre, si se tiene su orbe', async () => {
    const game = await startGame('johto/18-ho-oh', {}, 1, {}, JOHTO);
    const hidden = (): boolean => game.app.session.requirePlayer().hasFlag('FLAG_HIDE_EMBEDDED_TOWER_GROUDON');
    mark(game, ['FLAG_CAUGHT_KYOGRE', 'FLAG_BEAT_OR_ESCAPED_FROM_GROUDON_OR_KYOGRE', 'FLAG_HIDE_EMBEDDED_TOWER_GROUDON'], { VAR_SCENE_EMBEDDED_TOWER: 4 });
    // Sin el orbe no sale.
    await game.app.scripts.run('Script_D52R0101_001', null);
    expect(hidden()).toBe(true);
    await game.app.scripts.run('Script_R30R0201_At02B0', null);
    await game.app.scripts.run('Script_D52R0101_001', null);
    expect(hidden()).toBe(false);
  });

  it('Máximo suelta a Latias y a Latios', async () => {
    const game = await startGame('johto/24-gym-erika', {}, 1, {}, JOHTO);
    const { labels } = await (game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, { commands?: { op: string; args: unknown[] }[] }> }> }).load();
    // La escena entera, desde donde los enseña.
    const scene = Object.keys(labels).find((k) => k.startsWith('Script_T06_0') && labels[k]?.commands?.some((c) => c.op === 'showmonpic'));
    expect(scene).toBeDefined();
    await game.moveTo('johto/24-gym-erika', { mapId: 'Vermilion', position: { x: 40, y: 20 }, facing: 'up' } as never);
    await game.app.scripts.run(scene!, null);
    const loose = game.app.session.requirePlayer().data.roamers?.filter((r) => r.active).map((r) => String(r.mon.speciesId)) ?? [];
    expect(loose).toEqual(expect.arrayContaining(['latias', 'latios']));
    expect(badTexts(game.said)).toEqual([]);
  });
});
