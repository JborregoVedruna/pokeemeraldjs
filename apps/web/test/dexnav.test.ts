import { TilePosition, dexNavLevel, dexNavShinyRolls, dexNavTiles, pickDexNavTile, type DexNavSearchView, type EncounterTable, type FeatureConfig, type TileBehavior } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { dataWith, startGame, type Answers, type Game } from './harness';

const ON: FeatureConfig = { 'dexnav.enabled': true, 'dexnav.menuFlag': '*', 'dexnav.searchLevels': true };
const route = async (features: FeatureConfig, answers: Answers = {}): Promise<Game> => {
  const g = await startGame('01-littleroot', answers, 5, features);
  await g.moveTo('01-littleroot', { mapId: 'Route101', position: { x: 13, y: 4 }, facing: 'down' });
  return g;
};
const first = { nextInt: () => 0 } as never;

describe('DexNav', () => {
  it('apagado, ni sale en el menú ni busca', async () => {
    const g = await route({});
    expect(await g.app.dexNav.available()).toEqual({ inMenu: false, opens: false });
    await g.send({ type: 'dexnav.search', species: 'wurmple', area: 'land' });
    expect(g.app.dexNav.searching).toBe(false);
  });

  it('la pantalla: lo que sale aquí, sin repetir, y lo capturado', async () => {
    const g = await route(ON);
    expect(await g.app.dexNav.available()).toEqual({ inMenu: true, opens: true });
    const view = await g.app.dexNav.view();
    expect([...view.land.species].sort()).toEqual(['poochyena', 'wurmple', 'zigzagoon']);
    expect(view.water).toEqual({ species: [], complete: true });
    expect(view.land.complete).toBe(view.land.species.every((s) => view.caught.has(s)));
    g.app.dexNav.register('wurmple', 'land');
    expect((await g.app.dexNav.view()).registered).toBe('wurmple');
  });

  it('buscarlo, acercarse despacio y luchar con él: la cadena y su nivel suben', async () => {
    let view: DexNavSearchView | null = null;
    let rival = '';
    const g = await route({ ...ON, 'encounters.random': false }, {
      showDexNavSearch: async (v) => { view = v; },
      showBattle: async (s) => { rival = String(s.sides.opponent.party[0]?.speciesId); },
    });
    for (let i = 0; i < 20 && !g.app.dexNav.searching; i++) await g.send({ type: 'dexnav.search', species: 'wurmple', area: 'land' });
    expect(view).toMatchObject({ species: 'wurmple', effect: 'shaking_grass', concealed: false, chain: 0 });
    const at = view!.at;
    for (let i = 0; i < 80 && rival === ''; i++) {
      const p = g.app.session.requirePlayer().position;
      const direction = p.x !== at.x ? (p.x < at.x ? 'right' : 'left') : p.y < at.y ? 'down' : 'up';
      const before = `${p.x},${p.y}`;
      await g.send({ type: 'player.move', direction, running: false, creep: true });
      await g.send({ type: 'player.move', direction, running: false, creep: true });
      const q = g.app.session.requirePlayer().position;
      if (rival === '' && `${q.x},${q.y}` === before) g.app.session.player = g.app.session.requirePlayer().moveTo(g.app.session.requirePlayer().mapId, q.step(direction), direction);
    }
    expect(rival).toBe('wurmple');
    expect(g.app.session.requirePlayer().data.dexNav).toMatchObject({ chain: 1, searchLevels: { wurmple: 1 } });
    expect(view).toBeNull();
  });

  it('correr cerca lo espanta y corta la cadena', async () => {
    let view: DexNavSearchView | null = null;
    const g = await route({ ...ON, 'encounters.random': false }, { showDexNavSearch: async (v) => { view = v; } });
    for (let i = 0; i < 20 && !g.app.dexNav.searching; i++) await g.send({ type: 'dexnav.search', species: 'wurmple', area: 'land' });
    const player = g.app.session.requirePlayer();
    g.app.session.player = player.with({ dexNav: { ...player.data.dexNav!, chain: 7 } });
    const { x, y } = view!.at;
    g.app.session.player = g.app.session.requirePlayer().moveTo(player.mapId, TilePosition.of(x - 3, y), 'left');
    for (const d of ['left', 'right', 'up', 'down'] as const) if (g.app.dexNav.searching) await g.send({ type: 'player.move', direction: d, running: true });
    for (const d of ['left', 'right', 'up', 'down'] as const) if (g.app.dexNav.searching) { await g.send({ type: 'player.move', direction: d, running: true }); await g.send({ type: 'player.move', direction: d, running: true }); }
    expect(g.app.dexNav.searching).toBe(false);
    expect(g.said.join()).toMatch(/more slowly/);
    expect(g.app.session.requirePlayer().data.dexNav?.chain).toBe(0);
  });

  it('el modo detector encuentra a uno escondido, y con R se ve cuál es', async () => {
    let view: DexNavSearchView | null = null;
    const g = await route({ ...ON, 'dexnav.detectorFlag': '*', 'encounters.random': false }, { showDexNavSearch: async (v) => { view = v; } });
    const map = g.app.session.requireMap();
    (map.data.encounters as EncounterTable[]).push({ method: 'hidden', rate: 0, slots: [{ speciesId: 'ralts' as never, minLevel: 5, maxLevel: 5, weight: 100 }] });
    for (let i = 0; i < 200 && !g.app.dexNav.searching; i++) {
      const player = g.app.session.requirePlayer();
      g.app.session.player = player.with({ dexNav: { chain: 0, registered: null, searchLevels: {}, steps: 99 } });
      await g.walk(...(i % 2 ? ['left', 'left'] as const : ['right', 'right'] as const));
    }
    (map.data.encounters as EncounterTable[]).pop();
    expect(view).toMatchObject({ concealed: true });
    await g.send({ type: 'dexnav.search_registered' });
    expect(view).toMatchObject({ concealed: false });
  });

  /** Busca a un Wurmple en la Ruta 101, con esa ventana: la partida y lo último que se ha enseñado. */
  const searching = async (extra: FeatureConfig = {}) => {
    const shown: { view: DexNavSearchView | null } = { view: null };
    const g = await route({ ...ON, 'encounters.random': false, ...extra }, { showDexNavSearch: async (v) => { shown.view = v; } });
    // El servicio entero: las pantallas solo ven una parte.
    const nav = g.app.dexNav as unknown as { readonly searching: boolean; register(species: string, area: string): void; pressR(): Promise<boolean>; end(): Promise<void>; afterStep(step: { rushes: boolean; creeps: boolean }): Promise<boolean> };
    nav.register('wurmple', 'land');
    // Con R en el mapa se busca al registrado.
    for (let i = 0; i < 20 && !nav.searching; i++) await nav.pressR();
    return { g, nav, shown };
  };

  it('con R se busca al registrado, y mientras dura no se empieza otra búsqueda', async () => {
    const { nav, shown } = await searching();
    expect(shown.view).toMatchObject({ species: 'wurmple', concealed: false });
    expect(await nav.pressR()).toBe(false);
    nav.register('', 'land');
    await nav.end();
    expect([shown.view, nav.searching]).toEqual([null, false]);
  });

  it('lo que se mueve depende de la casilla donde se esconde', async () => {
    const { g, nav, shown } = await searching();
    const map = g.app.session.requireMap();
    const tile = map.data.tiles[shown.view!.at.y * map.data.width + shown.view!.at.x] as { behavior: TileBehavior };
    const real = tile.behavior;
    const seen: Record<string, string | undefined> = {};
    try {
      for (const behavior of ['long_grass', 'sand', 'ash_grass', 'mountain_top', 'normal'] as const) {
        tile.behavior = behavior;
        await nav.afterStep({ rushes: false, creeps: true });
        seen[behavior] = shown.view?.effect;
      }
    } finally {
      tile.behavior = real;
    }
    expect(seen).toEqual({ long_grass: 'shaking_long_grass', sand: 'sand_hole', ash_grass: 'shaking_grass', mountain_top: 'cave_dust', normal: 'sparkle' });
  });

  it('en una cueva se cambia de sitio al acercarse, dos veces como mucho; de cerca se sabe con qué ataca', async () => {
    const { g, nav, shown } = await searching();
    const { data: map } = g.app.session.requireMap();
    const player = g.app.session.requirePlayer();
    g.app.session.player = player.with({ dexNav: { ...player.data.dexNav!, searchLevels: { wurmple: 50 } } });
    await nav.end();
    const real = map.mapType!;
    let most = 0;
    let move: string | null = null;
    try {
      (map as { mapType: string }).mapType = 'underground';
      // El sitio nuevo se sortea y muchas veces no hay (se escapa): se repite la búsqueda hasta verlo todo.
      for (let tries = 0; tries < 300 && (most < 3 || !g.said.join().includes('got away')); tries++) {
        for (let i = 0; i < 1000 && !nav.searching; i++) await nav.pressR();
        expect(shown.view!.effect).toBe('cave_dust');
        const spots = new Set<string>();
        for (let i = 0; i < 6 && shown.view; i++) {
          const { x, y } = shown.view.at;
          spots.add(`${x},${y}`);
          // Cada vez, a dos pasos de donde está ahora.
          g.app.session.player = g.app.session.requirePlayer().moveTo(g.app.session.requirePlayer().mapId, TilePosition.of(x - 2, y), 'right');
          await nav.afterStep({ rushes: false, creeps: true });
          move ??= shown.view?.move ?? null;
        }
        most = Math.max(most, spots.size);
        await nav.end();
        g.app.session.player = player.with({ dexNav: { ...player.data.dexNav!, searchLevels: { wurmple: 50 } } });
      }
    } finally {
      (map as { mapType: string }).mapType = real;
    }
    expect([most, typeof move]).toEqual([3, 'string']);
    expect(g.said.join()).toContain('got away');
  });

  it('el del detector se pierde sin decir nada, y al acercarse se descubre solo', async () => {
    const hidden: EncounterTable = { method: 'hidden', rate: 0, slots: [{ speciesId: 'ralts' as never, minLevel: 5, maxLevel: 5, weight: 100 }] };
    /** Encuentra a uno escondido con el detector. */
    const detect = async () => {
      const { g, nav, shown } = await searching({ 'dexnav.detectorFlag': '*' });
      await nav.end();
      const tables = g.app.session.requireMap().data.encounters as EncounterTable[];
      tables.push(hidden);
      try {
        for (let i = 0; i < 200 && !nav.searching; i++) {
          g.app.session.player = g.app.session.requirePlayer().with({ dexNav: { chain: 9, registered: null, searchLevels: {}, steps: 99 } });
          await nav.afterStep({ rushes: false, creeps: true });
        }
      } finally {
        tables.pop();
      }
      expect(shown.view).toMatchObject({ concealed: true });
      /** Se pone a esa distancia y da un paso. */
      const step = async (far: number) => {
        const { x, y } = shown.view!.at;
        g.app.session.player = g.app.session.requirePlayer().moveTo(g.app.session.requirePlayer().mapId, TilePosition.of(x - far, y), 'right');
        return nav.afterStep({ rushes: false, creeps: true });
      };
      return { g, shown, step };
    };
    const lost = await detect();
    const talked = lost.g.said.length;
    // Muy lejos: se va, sin aviso y sin romper la racha.
    expect(await lost.step(60)).toBe(false);
    expect([lost.shown.view, lost.g.said.length - talked, lost.g.app.session.requirePlayer().data.dexNav?.chain]).toEqual([null, 0, 9]);
    const near = await detect();
    await near.step(1);
    expect(near.shown.view).toMatchObject({ concealed: false });
  });

  it('lo que no sale aquí no se encuentra', async () => {
    const g = await route(ON);
    await g.send({ type: 'dexnav.search', species: 'mew', area: 'land' });
    expect(g.said.join()).toMatch(/couldn't be found nearby/);
  });
});

describe('reglas del DexNav', () => {
  const table: EncounterTable = { method: 'land', rate: 20, slots: [{ speciesId: 'wurmple' as never, minLevel: 4, maxLevel: 6, weight: 50 }, { speciesId: 'wurmple' as never, minLevel: 2, maxLevel: 3, weight: 50 }] };
  it('la cadena sube el nivel, uno cada cinco', () => {
    const plain = { nextInt: (n: number) => (n === 100 ? 50 : 0) } as never;
    expect(dexNavLevel(table, 'wurmple', 0, plain)).toBe(2);
    expect(dexNavLevel(table, 'wurmple', 23, plain)).toBe(6);
    expect(dexNavLevel(table, 'wurmple', 0, first)).toBe(12);
    expect(dexNavLevel(table, 'mew', 0, plain)).toBeNull();
  });
  it('y las tiradas de variocolor, a los 50 y a los 100', () => {
    const plain = { nextInt: () => 50 } as never;
    expect([10, 50, 100].map((c) => dexNavShinyRolls(c, plain))).toEqual([0, 5, 10]);
  });
  it('no se esconde pegado al jugador', () => {
    const tiles = dexNavTiles({ x: 20, y: 20 }, { area: 'land', size: 12, small: false, buffer: 2, cave: false }, () => true);
    expect(tiles.every((t) => Math.abs(t.x - 20) + Math.abs(t.y - 20) > 2)).toBe(true);
    expect(tiles[0]).toMatchObject({ x: 13, y: 13 });
    expect(pickDexNavTile([], first)).toBeNull();
  });
});

it('ningún mapa de Esmeralda tiene los que solo salen buscándolos (hidden_mons)', async () => {
  const map = await dataWith({}).getMap('Route101' as never);
  expect(map.encounterTable('hidden')).toBeUndefined();
});
