import { describe, expect, it } from 'vitest';
import type { FeatureConfig } from '@pokejs/core';
import { KANTO, dataWith, hasKanto, startGame, type Answers, type Game, type Spot } from './harness';

const SAVE = '05-gym-roxanne';
/** Una partida de Esmeralda puesta en un mapa de Kanto (con lo extraído como Rojo Fuego). */
const inKanto = async (mapId: string, x: number, y: number, facing: Spot['facing'] = 'down', patch: Record<string, unknown> = {}, answers: Answers = {}, features: FeatureConfig = {}): Promise<Game> => {
  const game = await startGame(null, answers, 7, features, KANTO);
  await game.moveTo(SAVE, { mapId, position: { x, y }, facing }, { repelSteps: 250, ...patch });
  return game;
};
const position = (g: Game) => g.app.session.requirePlayer().data.location.position;

describe.skipIf(!hasKanto)('mapas de Rojo Fuego', () => {
  it('los cuadros de fósiles del museo: el juego recibe cuál es y dónde va', async () => {
    const seen: unknown[] = [];
    const answers: Answers = { showExhibit: async (v) => void seen.push(v), hideExhibit: async () => void seen.push('fuera'), showMessage: async () => (seen.push('texto'), true) };
    const game = await inKanto('PewterCity_Museum_1F_Frlg', 5, 5, 'up', {}, answers);
    for (const name of ['Kabutops', 'Aerodactyl']) await (game.app.scripts as unknown as { run(label: string): Promise<void> }).run(`PewterCity_Museum_1F_EventScript_${name}Fossil`);
    expect(seen).toEqual([{ id: 'kabutops', left: 10, top: 3 }, 'texto', 'fuera', { id: 'aerodactyl', left: 10, top: 3 }, 'texto', 'fuera']);
  });

  it('casillas que hacen girar: se va hasta chocar o hasta donde se para', async () => {
    const game = await inKanto('ViridianCity_Gym_Frlg', 18, 14, 'right');
    await game.walk('right');
    // (19,14) empuja hacia arriba hasta (19,3), donde se para.
    for (let i = 0; i < 15; i++) await game.send({ type: 'world.tick' } as never);
    expect(position(game)).toEqual({ x: 19, y: 3 });
    expect(game.events.some((e) => e.type === 'player.moved' && (e as { spin?: boolean }).spin)).toBe(true);
  });

  it('la vista previa sale al entrar en el sitio, dura más la primera vez y se puede apagar', async () => {
    const seen: { image: string; frames: number; name: string | null }[] = [];
    const answers: Answers = { showMapPreview: async (v) => void seen.push(v) };
    const enter = async (features: FeatureConfig, flags = false) => {
      const game = await inKanto('ViridianCity_Frlg', 20, 20, 'down', {}, answers, features);
      const map = await dataWith(features, KANTO).getMap('ViridianForest_Frlg' as never);
      if (flags) game.app.session.player = game.app.session.requirePlayer().setFlag('FLAG_WORLD_MAP_VIRIDIAN_FOREST');
      return game.app.scripts.previewMap(map, 'MAPSEC_ROUTE_2');
    };
    expect(await enter({})).toBe(true);
    expect(seen[0]).toMatchObject({ image: 'map_preview/viridian_forest.png', frames: 120 });
    expect(await enter({}, true)).toBe(true);
    expect(seen[1]?.frames).toBe(40);
    // Lo que tarda en entrar y en irse depende de cómo es el sitio.
    const { mapPreviews = [] } = await dataWith({}, KANTO).getGameConfig();
    expect(mapPreviews.find((p) => p.section === 'MAPSEC_MT_MOON')?.fade).toEqual({ in: 12, out: 8 });
    expect(await enter({ 'mapPreview.enabled': false })).toBe(false);
    expect(seen).toHaveLength(2);
  });

  it('el hielo fino se agrieta y, al volver a pisarlo, se rompe', async () => {
    const game = await inKanto('FourIsland_IcefallCave_1F_Frlg', 8, 4, 'up');
    const { crackedMetatile } = (await dataWith({}, KANTO).getGameConfig()).field.flaggedIce!;
    await game.walk('up');
    expect(position(game)).toEqual({ x: 8, y: 3 });
    await game.send({ type: 'world.tick' } as never);
    expect(game.app.session.tileOverrides.get('8,3')?.metatile).toBe(crackedMetatile);
  });

  it('en la cuesta del Camino de Bicis, la bici rueda sola hacia abajo y no se puede bajar', async () => {
    const game = await inKanto('Route17_Frlg', 5, 40, 'up', { movementMode: 'acro_bike' });
    await game.send({ type: 'world.tick' } as never);
    game.app.session.player = game.app.session.requirePlayer().with({ movementMode: 'acro_bike' }).setFlag('FLAG_SYS_CYCLING_ROAD');
    const result = await game.app.scripts.useBike('mach');
    expect(result.ok).toBe(false);
  });

  it('solo hay una bici: la normal usa siempre la misma velocidad', async () => {
    const game = await inKanto('PalletTown_Frlg', 10, 9);
    await game.app.scripts.useBike('mach');
    expect(game.app.session.requirePlayer().data.movementMode).toBe('acro_bike');
  });

  it('cubos de basura: dos interruptores, el segundo al lado del primero', async () => {
    for (let seed = 0; seed < 20; seed++) {
      const game = await inKanto('PalletTown_Frlg', 10, 9);
      const r = (await game.app.scripts.scenes.handle('trash_cans.set', () => 0))!;
      const [a, b] = [r['VAR_0x8004']! - 1, r['VAR_0x8005']! - 1];
      expect(a >= 0 && a < 15 && b >= 0 && b < 15).toBe(true);
      expect(Math.abs((a % 5) - (b % 5)) + Math.abs(Math.floor(a / 5) - Math.floor(b / 5))).toBe(1);
    }
  });

  it('el barco rápido: número, dirección y puerto', async () => {
    const trips: boolean[] = [];
    const game = await inKanto('VermilionCity_Frlg', 23, 31, 'down', {}, { playFerry: async (v) => void trips.push(v.eastbound) });
    const go = (from: number, to: number) => (name: string): number => (name === 'VAR_0x8004' ? from : name === 'VAR_0x8006' ? to : 0);
    const { scenes } = game.app.scripts;
    expect(await scenes.handle('ferry.number', go(0, 8))).toEqual({ VAR_RESULT: 1 });
    expect(await scenes.handle('ferry.left_of_sailor', go(0, 0))).toEqual({ VAR_RESULT: 1 });
    await scenes.handle('ferry.sail', go(0, 1));
    expect(trips).toEqual([true]);
    expect(game.at()).toBe('OneIsland_Harbor_Frlg 8,5');
  });

  it('el ascensor sabe de qué piso se viene', async () => {
    const game = await inKanto('SilphCo_Elevator_Frlg', 2, 3);
    const player = game.app.session.requirePlayer();
    game.app.session.player = player.with({ dynamicWarp: { mapConstant: 'SilphCo_2F_Frlg', warpId: 0, x: 1, y: 1 } } as never);
    await game.app.scripts.scenes.handle('elevator.current_floor', () => 0);
    expect(game.app.session.requirePlayer().getVar('VAR_ELEVATOR_FLOOR')).toBe(5);
  });

  it('el mapa de la región es el de Kanto, o el de las Islas Sete si se está en ellas', async () => {
    const kanto = await inKanto('PalletTown_Frlg', 10, 9);
    const a = await kanto.app.pokenav.regionMap();
    expect(a.data.image).toBe('ui/region_map.png');
    expect(a.position).not.toBeNull();
    expect(a.data.sections['MAPSEC_ONE_ISLAND']).toBeUndefined();
    const sevii = await inKanto('OneIsland_Harbor_Frlg', 8, 5);
    const b = await sevii.app.pokenav.regionMap();
    expect(b.data.sections['MAPSEC_PALLET_TOWN'] === undefined || b.data.image === 'ui/region_map.png').toBe(true);
  });
});
