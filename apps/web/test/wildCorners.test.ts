import { TilePosition, type DexNavSearchView, type FeatureConfig } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, startGame, type Answers, type Game } from './harness';

/** El DexNav cuando algo sale mal, los que copian a un salvaje y los salvajes que se acercan. */
const player = (g: Game) => g.app.session.requirePlayer();
/** Lo que hace el DexNav por dentro a cada paso. */
const nav = (g: Game) => g.app.dexNav as unknown as { afterStep(step: { rushes: boolean; creeps: boolean }): Promise<boolean>; onMapLoaded(): Promise<void> };
const DEXNAV: FeatureConfig = { 'dexnav.enabled': true, 'dexnav.menuFlag': '*', 'dexnav.searchLevels': true, 'encounters.random': false };

describe('el DexNav', () => {
  /** Buscando uno en la hierba de la Ruta 101, con lo que se ve de la búsqueda. */
  const searching = async (): Promise<{ g: Game; view: () => DexNavSearchView | null }> => {
    let view: DexNavSearchView | null = null;
    const g = await startGame('01-littleroot', { showDexNavSearch: async (v) => { view = v; } }, 5, DEXNAV);
    await g.moveTo('01-littleroot', { mapId: 'Route101', position: { x: 13, y: 4 }, facing: 'down' });
    g.app.dexNav.register('wurmple', 'land');
    for (let i = 0; i < 20 && !g.app.dexNav.searching; i++) await g.send({ type: 'dexnav.search_registered' });
    expect(view).toMatchObject({ species: 'wurmple' });
    return { g, view: () => view };
  };
  const put = (g: Game, x: number, y: number): void => { g.app.session.player = player(g).moveTo(player(g).mapId, TilePosition.of(x, y), 'down'); };

  it('si se tarda más de la cuenta, se escapa', async () => {
    const { g } = await searching();
    g.wait(1);
    await nav(g).afterStep({ rushes: false, creeps: true });
    expect([g.app.dexNav.searching, g.said.join(' ')]).toEqual([false, expect.stringMatching(/got away/i)]);
  });

  it('si uno se aleja, se pierde la señal', async () => {
    const { g, view } = await searching();
    const { dexNav } = await data.getGameConfig();
    const { x, y } = view()!.at;
    put(g, x, y + dexNav!.maxProximity + 1);
    await nav(g).afterStep({ rushes: false, creeps: true });
    expect([g.app.dexNav.searching, g.said.join(' ')]).toEqual([false, expect.stringMatching(/signal/i)]);
  });

  it('al cambiar de mapa se acaban la búsqueda y la cadena', async () => {
    const { g, view } = await searching();
    g.app.session.player = player(g).with({ dexNav: { ...player(g).data.dexNav!, chain: 9 } });
    await nav(g).onMapLoaded();
    expect([g.app.dexNav.searching, view(), player(g).data.dexNav!.chain]).toEqual([false, null, 0]);
  });
});

describe('el que sigue al jugador', () => {
  it('un Ditto toma a veces el aspecto de un salvaje de la zona, y luego vuelve al suyo', async () => {
    const looks: string[] = [];
    const answers: Answers = { moveObject: async (_id, steps) => { for (const s of steps) if (s.kind === 'transform') looks.push(s.graphicsId); } };
    const features: FeatureConfig = { 'followers.enabled': true, 'followers.copyWild': true, 'encounters.random': false };
    const g = await startGame('01-littleroot', answers, 5, features);
    const ditto = { ...player(g).data.party[0]!, speciesId: 'ditto', moves: [{ moveId: 'transform', pp: 10, ppUps: 0 }] };
    await g.moveTo('01-littleroot', { mapId: 'Route101', position: { x: 10, y: 8 }, facing: 'down' }, { party: [ditto] });
    for (let i = 0; i < 1500 && looks.length < 2; i++) { const d = i % 2 ? 'left' : 'right'; await g.walk(d, d); }
    expect(looks).toHaveLength(2);
    expect(looks[0]).toMatch(/^mon:(poochyena|wurmple|zigzagoon)$/);
    expect(looks[1]).toBe('mon:ditto');
  }, 60_000);
});
