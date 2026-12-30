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

describe('los salvajes a la vista', () => {
  const VISIBLE: FeatureConfig = { 'visibleWild.enabled': true, 'visibleWild.approachForBattle': true, 'visibleWild.despawnSound': true, 'encounters.random': false };
  /** En la hierba de la Ruta 101 con uno ya fuera: la partida, su número y lo que ha sonado. */
  const withOne = async (features: FeatureConfig = {}, answers: Answers = {}) => {
    const g = await startGame('01-littleroot', answers, 5, { ...VISIBLE, ...features });
    await g.moveTo('01-littleroot', { mapId: 'Route101', position: { x: 13, y: 4 }, facing: 'down' });
    for (let i = 0; i < 600 && g.app.session.wildIds.size === 0; i++) await g.send({ type: 'world.tick' });
    const id = [...g.app.session.wildIds][0]!;
    return { g, id, object: g.app.session.objects.get(id)!, service: g.app.scripts.visibleWild };
  };

  it('para luchar se acerca hasta ponerse al lado, y se miran', async () => {
    const { g, id, object, service } = await withOne();
    const at = player(g).position;
    Object.assign(object, { x: at.x, y: at.y - 3 });
    await service.approach(id);
    expect([object.x, object.y]).toEqual([at.x, at.y - 1]);
    await service.faceEachOther(id);
    expect([player(g).facing, object.facing]).toEqual(['up', 'down']);
    // Con alguien en medio, se queda donde está.
    Object.assign(object, { x: at.x, y: at.y - 3 });
    const other = [...g.app.session.objects].find(([key]) => key !== id)![1];
    Object.assign(other, { x: at.x, y: at.y - 2, visible: true });
    await service.approach(id);
    expect([object.x, object.y]).toEqual([at.x, at.y - 3]);
    // Sin la función encendida, o si ya no está, no se mueve nadie.
    await service.approach(999);
    await service.faceEachOther(999);
    expect(player(g).facing).toBe('up');
  });

  it('el Repelente ahuyenta a los de nivel más bajo que el del primero', async () => {
    const { g, id, object, service } = await withOne();
    const at = player(g).position;
    Object.assign(object, { x: at.x, y: at.y - 2 });
    const info = service.at(id)!;
    g.app.session.player = player(g).with({ repelStepsLeft: 50, party: player(g).data.party.map((m) => ({ ...m, level: info.level })) });
    await service.tick();
    expect(service.at(id)).toBe(info);
    g.app.session.player = player(g).with({ party: player(g).data.party.map((m) => ({ ...m, level: info.level + 1 })) });
    await service.tick();
    expect([service.at(id), g.app.session.objects.has(id)]).toEqual([null, false]);
  });

  it('al quitar la función con el salvaje fuera, desaparece', async () => {
    const { g, id, service } = await withOne({ 'visibleWild.disabledFlag': 'FLAG_SIN_SALVAJES' });
    g.app.session.player = player(g).setFlag('FLAG_SIN_SALVAJES');
    await service.tick();
    expect(g.app.session.objects.has(id)).toBe(false);
  });
});
