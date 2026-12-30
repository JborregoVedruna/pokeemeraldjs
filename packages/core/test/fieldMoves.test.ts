import { TEST_BASE_CONFIG } from './emeraldConfig';
import { describe, expect, it } from 'vitest';
import {
  Collision,
  DataNotFoundError,
  EMPTY_GAME_CONFIG,
  isUnderBridge,
  wildEncounterMethod,
  GridOverworldEngine,
  InMemoryEventPublisher,
  InMemorySaveStorage,
  ItemId,
  MapId,
  PokemonInstance,
  ScriptEngine,
  SeededRandom,
  SpeciesId,
  TilePosition,
  WorldMap,
  canLearnByMachine,
  canUseFieldMove,
  clearedOnMapChange,
  createDomainServices,
  createGameApplication,
  fieldMovesOf,
  teachMove,
  waterScriptFor,
  type GameConfig,
  type IAudioPort,
  type IDataRepositoryPort,
  type IRendererPort,
  type Item,
  type MapTile,
  type PlayerState,
  type PokemonData,
  type RandomSource,
  type ScriptData,
  type Species,
  type StepInput,
  type WorldMapData,
} from '../src';
import { CATALOG, MOVES, SPECIES, makePlayer, makePokemon } from './helpers';

// ---------------------------------------------------------------- datos de prueba (propios, no del juego)

/** Pokémon que conoce los movimientos dados (los de campo no están en las fixtures de movimientos). */
const knowing = (moves: readonly string[], patch: Partial<PokemonData> = {}): PokemonData => {
  const base = makePokemon('zigzagoon', 30, ['tackle']);
  const slot = base.moves[0]!;
  return { ...base, moves: moves.map((moveId) => ({ ...slot, moveId: moveId as never })), ...patch };
};

const CONFIG: GameConfig = {
  ...TEST_BASE_CONFIG,
  fieldMoves: {
    FIELD_MOVE_CUT: { move: 'cut', unlockFlag: 'FLAG_BADGE_A' },
    FIELD_MOVE_FLASH: { move: 'flash', unlockFlag: null },
    FIELD_MOVE_SURF: { move: 'surf', unlockFlag: 'FLAG_BADGE_B' },
    FIELD_MOVE_STRENGTH: { move: 'strength', unlockFlag: null },
    FIELD_MOVE_WATERFALL: { move: 'waterfall', unlockFlag: null },
    FIELD_MOVE_DIVE: { move: 'dive', unlockFlag: null },
    FIELD_MOVE_FLY: { move: 'fly', unlockFlag: null },
    FIELD_MOVE_DIG: { move: 'dig', unlockFlag: null },
    FIELD_MOVE_SOFT_BOILED: { move: 'soft_boiled', unlockFlag: null },
  },
  field: {
    ...EMPTY_GAME_CONFIG.field,
    scripts: { surf: 'Test_UseSurf', dive: 'Test_UseDive', waterfall: 'Test_UseWaterfall', waterfallBlocked: 'Test_NoWaterfall', cutGrass: 'Test_CutGrass', flash: 'Test_Flash' },
    strengthFlag: 'FLAG_STRENGTH',
    flashFlag: 'FLAG_FLASH',
    clearOnMapChange: { flags: ['FLAG_STRENGTH'], prefixes: ['FLAG_TEMP_'] },
    pushableGraphics: ['boulder'],
    pushSound: 'se_push',
    surfMusic: 'mus_test_surf',
    darkFlashLevel: 8,
    flyDestinations: [{ name: 'PUEBLO', visitedFlag: 'FLAG_VISITED_TOWN', healLocation: 'HEAL_TOWN' }],
    flyMapTypes: ['route', 'town'],
  },
};

/**
 * Lago de 6×6: tierra (elevación 3) en las filas 0-2 (hierba alta en la fila 0),
 * agua (elevación 1) en las filas 3-5, una cascada en (4, 4) y agua de buceo en (1, 5).
 */
const lakeTiles = (): MapTile[] => {
  const tiles: MapTile[] = [];
  for (let y = 0; y < 6; y++) {
    for (let x = 0; x < 6; x++) {
      if (y < 3) tiles.push({ collision: Collision.Passable, elevation: 3, behavior: y === 0 && x < 3 ? 'tall_grass' : 'normal' });
      else if (x === 4 && y === 4) tiles.push({ collision: Collision.Passable, elevation: 1, behavior: 'waterfall' });
      else tiles.push({ collision: Collision.Passable, elevation: 1, behavior: x === 1 && y === 5 ? 'dive_water' : 'deep_water' });
    }
  }
  return tiles;
};
const lakeData = (patch: Partial<WorldMapData> = {}): WorldMapData => ({
  id: MapId('Lake'), name: 'Lake', width: 6, height: 6, tiles: lakeTiles(), warps: [], connections: [], events: [],
  encounters: [{ method: 'land', rate: 1, slots: [{ speciesId: SpeciesId('wurmple'), minLevel: 3, maxLevel: 3, weight: 100 }] }],
  music: 'mus_lake', weather: null, tiledAsset: '', mapType: 'route', diveMap: MapId('Seafloor'),
  cutGrass: [0, 1, 2].map((x) => ({ x, y: 0, metatile: 1, impassable: false })),
  ...patch,
});
const LAKE = new WorldMap(lakeData());
const quiet = new GridOverworldEngine({ encountersEnabled: false });
const step = (player: PlayerState, direction: StepInput['direction'], extra: Partial<StepInput> = {}) =>
  quiet.step({ player, map: LAKE, direction, running: false, occupied: [], ...extra }, new SeededRandom(1));

// ---------------------------------------------------------------- dominio

describe('Movimientos de campo: cuadrícula', () => {
  it('sin Surf no se entra al agua; haciendo Surf se nada y se baja a tierra de elevación 3', () => {
    expect(step(makePlayer({ x: 2, y: 2 }, 'down'), 'down').outcome.kind).toBe('blocked');
    expect(step(makePlayer({ x: 2, y: 4 }, 'down', [], { movementMode: 'surf' }), 'down').player.position.toJSON()).toEqual({ x: 2, y: 5 });

    const ashore = step(makePlayer({ x: 2, y: 3 }, 'up', [], { movementMode: 'surf' }), 'up');
    expect(ashore.player.position.toJSON()).toEqual({ x: 2, y: 2 });
    expect(ashore.player.data.movementMode).toBe('walk');
    expect(ashore.events.map((e) => e.type)).toContain('player.surf_dismounted');
  });

  it('una cascada solo se sube con Cascada (no nadando hacia arriba)', () => {
    expect(step(makePlayer({ x: 4, y: 5 }, 'up', [], { movementMode: 'surf' }), 'up').outcome.kind).toBe('blocked');
    expect(step(makePlayer({ x: 3, y: 4 }, 'right', [], { movementMode: 'surf' }), 'right').outcome.kind).toBe('moved');
  });

  it('con Fuerza la roca avanza si detrás hay hueco; hacia el agua no', () => {
    const pushed = step(makePlayer({ x: 0, y: 1 }, 'right'), 'right', { occupied: [TilePosition.of(1, 1)], pushable: [{ localId: 7, at: TilePosition.of(1, 1) }] });
    expect(pushed.outcome).toEqual({ kind: 'pushed', localId: 7, to: TilePosition.of(2, 1) });
    expect(pushed.player.position.toJSON()).toEqual({ x: 0, y: 1 });
    const intoWater = step(makePlayer({ x: 1, y: 1 }, 'down'), 'down', { occupied: [TilePosition.of(1, 2)], pushable: [{ localId: 7, at: TilePosition.of(1, 2) }] });
    expect(intoWater.outcome.kind).toBe('blocked');
  });

  it('Dulce Aroma fuerza el encuentro aunque la tasa no salga', () => {
    const never: RandomSource = { nextInt: (n) => n - 1, range: (_min, max) => max, chance: () => false, nextUint32: () => 0xffffffff };
    const player = makePlayer({ x: 0, y: 0 }, 'down', [knowing(['tackle'])]);
    const engine = new GridOverworldEngine();
    expect(engine.rollEncounter(player, LAKE, 'land', never)).toBeNull();
    expect(engine.rollEncounter(player, LAKE, 'land', never, { guaranteed: true })?.slot.speciesId).toBe('wurmple');
  });

  it('el agua lanza Surf solo con la medalla y un Pokémon que lo sepa; Cascada y Buceo, haciendo Surf', () => {
    const party = [knowing(['surf', 'dive', 'waterfall'])];
    expect(waterScriptFor(makePlayer({ x: 2, y: 2 }, 'down', party), LAKE, CONFIG)).toBeNull();
    const withBadge = makePlayer({ x: 2, y: 2 }, 'down', party, { flags: ['FLAG_BADGE_B'] });
    expect(waterScriptFor(withBadge, LAKE, CONFIG)).toBe('Test_UseSurf');
    expect(canUseFieldMove(withBadge, CONFIG, 'FIELD_MOVE_SURF')).toBe(true);
    expect(waterScriptFor(makePlayer({ x: 4, y: 5 }, 'up', party, { movementMode: 'surf' }), LAKE, CONFIG)).toBe('Test_UseWaterfall');
    expect(waterScriptFor(makePlayer({ x: 3, y: 4 }, 'right', party, { movementMode: 'surf' }), LAKE, CONFIG)).toBe('Test_NoWaterfall');
    expect(waterScriptFor(makePlayer({ x: 1, y: 5 }, 'down', party, { movementMode: 'surf' }), LAKE, CONFIG)).toBe('Test_UseDive');
  });

  it('lista los movimientos de campo del Pokémon y qué flags se borran al cambiar de mapa', () => {
    expect(fieldMovesOf(knowing(['tackle', 'surf', 'cut']), CONFIG)).toEqual(['FIELD_MOVE_CUT', 'FIELD_MOVE_SURF']);
    expect(clearedOnMapChange(CONFIG, 'FLAG_TEMP_3')).toBe(true);
    expect(clearedOnMapChange(CONFIG, 'FLAG_STRENGTH')).toBe(true);
    expect(clearedOnMapChange(CONFIG, 'FLAG_BADGE_A')).toBe(false);
  });
});

describe('Movimientos de campo: scripts', () => {
  const scripts: ScriptData = {
    labels: {
      Test_Cut: {
        kind: 'script',
        commands: [
          { op: 'checkfieldmove', args: ['FIELD_MOVE_CUT', 'TRUE'] },
          { op: 'goto_if_eq', args: ['VAR_RESULT', 'PARTY_SIZE', 'Test_End'] },
          { op: 'setfieldeffectargument', args: [0, 'VAR_RESULT'] },
          { op: 'dofieldeffect', args: ['FLDEFF_USE_CUT_ON_TREE'] },
          { op: 'special', args: ['RockSmashWildEncounter'] },
          { op: 'end', args: [] },
        ],
      },
      Test_Tunnel: { kind: 'script', commands: [{ op: 'specialvar', args: ['VAR_RESULT', 'TryUpdateTunnel'] }, { op: 'end', args: [] }] },
      Test_End: { kind: 'script', commands: [{ op: 'end', args: [] }] },
    },
    mapScripts: {},
  };
  const config: GameConfig = {
    ...CONFIG,
    specials: {
      ...CONFIG.specials,
      conditionals: { TryUpdateTunnel: { unlessFlag: 'FLAG_OPENED', cases: [{ flag: 'FLAG_ROCK_1', setVar: { name: 'VAR_TUNNEL', value: 4 } }] } },
    },
  };
  const engine = new ScriptEngine(scripts, config);
  const env = (player: PlayerState) => ({ player, speciesName: (s: string) => s, localIdOf: () => undefined, transferredSpecies: null });

  it('checkfieldmove da el hueco del Pokémon (o PARTY_SIZE sin medalla) y dofieldeffect lo pasa', () => {
    const party = [knowing(['tackle']), knowing(['cut'])];
    const locked = engine.next(engine.start('Test_Cut'), env(makePlayer({ x: 0, y: 0 }, 'down', party)));
    expect(locked.run.temps['VAR_RESULT']).toBe(6);
    expect(locked.effect?.kind).not.toBe('field_effect');

    const player = makePlayer({ x: 0, y: 0 }, 'down', party, { flags: ['FLAG_BADGE_A'] });
    const first = engine.next(engine.start('Test_Cut'), env(player));
    expect(first.effect).toEqual({ kind: 'field_effect', effect: 'cut_tree', partySlot: 1 });
    expect(engine.next(first.run, env(player)).effect).toEqual({ kind: 'wild_encounter', method: 'rock_smash' });
  });

  it('un specialvar condicional fija la variable si su flag está activa', () => {
    const done = engine.next(engine.start('Test_Tunnel'), env(makePlayer({ x: 0, y: 0 }, 'down', [], { flags: ['FLAG_ROCK_1'] })));
    expect(done.player.getVar('VAR_TUNNEL')).toBe(4);
    expect(done.run.temps['VAR_RESULT']).toBe(1);
  });
});

describe('MT y MO', () => {
  it('solo aprende quien puede y, con 4 movimientos, olvidando uno que no sea de MO', () => {
    const zig = SPECIES.get('zigzagoon')!;
    const withMachine: Species = { ...zig, teachableMoves: ['surf' as never] };
    expect(canLearnByMachine(withMachine, 'surf' as never)).toBe(true);
    expect(canLearnByMachine(zig, 'surf' as never)).toBe(false);
    const full = PokemonInstance.create(knowing(['tackle', 'cut', 'growl', 'tail_whip']));
    const surf = { ...MOVES.get('tackle')!, id: 'surf' as never };
    expect(teachMove(full, surf, null, ['cut']).ok).toBe(false);
    expect(teachMove(full, surf, 1, ['cut']).ok).toBe(false);
    const learned = teachMove(full, surf, 0, ['cut']);
    expect(learned.ok && learned.value.data.moves.map((m) => m.moveId)).toEqual(['surf', 'cut', 'growl', 'tail_whip']);
  });
});

// ---------------------------------------------------------------- aplicación

describe('Movimientos de campo: aplicación', () => {
  const heard: string[] = [];
  const renderer = new Proxy({} as IRendererPort, {
    get: (_target, prop) => {
      if (prop === 'showMessage') return async () => true;
      if (prop === 'choose' || prop === 'chooseFromList') return async () => 0;
      // Mapa de Vuelo: el primer destino (PUEBLO).
      if (prop === 'chooseFlyDestination') return async () => 0;
      return async () => undefined;
    },
  });
  const audio: IAudioPort = {
    playMusic: (id) => heard.push(`music:${id}`), stopMusic: () => {}, playSfx: () => {}, playSound: (id) => heard.push(`se:${id}`),
    playFanfare: async () => {}, playCry: async () => {}, setVolume: () => {},
  };
  const TOWN = new WorldMap(lakeData({ id: MapId('Town'), name: 'Town', mapType: 'town', cutGrass: [], music: 'mus_town' }));
  const CAVE = new WorldMap(lakeData({ id: MapId('Cave'), name: 'Cave', mapType: 'underground', requiresFlash: true, allowEscaping: true }));
  const maps = new Map<string, WorldMap>([LAKE, TOWN, CAVE].map((m) => [m.id, m]));
  const scripts: ScriptData = {
    labels: {
      Test_UseSurf: {
        kind: 'script',
        commands: [
          { op: 'checkfieldmove', args: ['FIELD_MOVE_SURF'] },
          { op: 'setfieldeffectargument', args: [0, 'VAR_RESULT'] },
          { op: 'dofieldeffect', args: ['FLDEFF_USE_SURF'] },
          { op: 'end', args: [] },
        ],
      },
      Test_CutGrass: { kind: 'script', commands: [{ op: 'dofieldeffect', args: ['FLDEFF_USE_CUT_ON_GRASS'] }, { op: 'end', args: [] }] },
      Test_Flash: { kind: 'script', commands: [{ op: 'animateflash', args: [1] }, { op: 'setflashlevel', args: [1] }, { op: 'end', args: [] }] },
    },
    mapScripts: {},
  };
  const HM_SURF: Item = {
    id: ItemId('hm_surf'), name: 'HM03', pocket: 'tm_hm', price: 0, usage: 'field', effect: { kind: 'teach_move', moveId: 'surf' as never }, description: '', icon: '', reusable: true,
  };
  const data: IDataRepositoryPort = {
    getSpecies: async (id) => (id === 'zigzagoon' ? { ...SPECIES.get(id)!, teachableMoves: ['surf' as never] } : SPECIES.get(id) ?? Promise.reject(new DataNotFoundError('species', id))),
    getAllSpecies: async () => SPECIES as never,
    getMove: async (id) => MOVES.get(id) ?? { ...MOVES.get('tackle')!, id: id as never },
    getAllMoves: async () => MOVES as never,
    getAbility: async (id) => Promise.reject(new DataNotFoundError('ability', id)),
    getItem: async (id) => (id === 'hm_surf' ? HM_SURF : CATALOG.items.get(id) ?? Promise.reject(new DataNotFoundError('item', id))),
    getAllItems: async () => CATALOG.items as never,
    getTrainer: async (id) => Promise.reject(new DataNotFoundError('trainer', id)),
    getTypeChart: async () => CATALOG.typeChart,
    getMap: async (id) => maps.get(id) ?? Promise.reject(new DataNotFoundError('map', id)),
    getNewGameFlags: async () => [],
    getHealLocations: async () => [{ id: 'HEAL_TOWN', mapId: 'Town', x: 1, y: 1, fly: { mapId: 'Town', x: 2, y: 1 } }],
    getRegionMap: async () => ({ image: '', origin: { x: 0, y: 0 }, cellSize: 8, sections: {}, aliases: {}, playerIcons: { male: '', female: '' } }),
    getGameConfig: async () => ({ ...CONFIG, unforgettableMoves: ['surf'] }),
    getMatchCall: async () => Promise.reject(new DataNotFoundError('match_call', '')),
    getEasyChat: async () => ({ maskBits: 9, groups: [], screens: {}, mysteryGiftPhrase: [] }),
    getDecorations: async () => ({ decorations: [], capacity: {} }),
    getBerries: async () => ({ berries: [], initialTrees: [] }),
    getScripts: async () => scripts,
  };
  const start = async (mapId: string, position: { x: number; y: number }, facing: StepInput['direction'], party: readonly PokemonData[], flags: readonly string[] = []) => {
    heard.length = 0;
    const random = new SeededRandom(3);
    const app = createGameApplication(
      { renderer, audio, data, storage: new InMemorySaveStorage(), events: new InMemoryEventPublisher(), random, clock: { now: () => 0, isoNow: () => '' } },
      createDomainServices(CATALOG, random, { encountersEnabled: false }),
    );
    await app.commands.dispatch({
      type: 'game.new',
      options: { playerName: 'Test', gender: 'male', mapId: MapId(mapId), position, facing, starter: { speciesId: SpeciesId('zigzagoon'), level: 5 }, items: [] },
    });
    const player = app.session.requirePlayer();
    app.session.player = player.with({ party, flags: [...player.data.flags, ...flags] });
    return app;
  };
  const fieldMove = (app: Awaited<ReturnType<typeof start>>, fieldMove: string, targetIndex: number | null = null) =>
    app.commands.dispatch({ type: 'party.field_move', partyIndex: 0, fieldMove, targetIndex });

  it('pulsar A delante del agua sube a la tabla de Surf (con su música) y al llegar a tierra se baja', async () => {
    const app = await start('Lake', { x: 2, y: 2 }, 'down', [knowing(['surf'])], ['FLAG_BADGE_B']);
    await app.commands.dispatch({ type: 'player.interact' });
    expect(app.session.requirePlayer().data.movementMode).toBe('surf');
    expect(app.session.requirePlayer().position.toJSON()).toEqual({ x: 2, y: 3 });
    expect(heard).toContain('music:mus_test_surf');
    await app.commands.dispatch({ type: 'player.move', direction: 'up', running: false });
    await app.commands.dispatch({ type: 'player.move', direction: 'up', running: false });
    expect(app.session.requirePlayer().data.movementMode).toBe('walk');
    expect(heard.at(-1)).toBe('music:mus_lake');
  });

  it('con Fuerza activa la roca se mueve al empujarla', async () => {
    const boulder = { kind: 'npc' as const, localId: 5, at: { x: 1, y: 1 }, graphicsId: 'boulder', facing: 'down' as const, scriptId: null };
    maps.set('Lake', new WorldMap(lakeData({ events: [boulder] })));
    try {
      const app = await start('Lake', { x: 0, y: 1 }, 'right', [knowing(['strength'])], ['FLAG_STRENGTH']);
      await app.commands.dispatch({ type: 'player.move', direction: 'right', running: false });
      expect(app.session.objects.get(5)).toMatchObject({ x: 2, y: 1 });
      expect(heard).toContain('se:se_push');
    } finally {
      maps.set('Lake', LAKE);
    }
  });

  it('Vuelo lleva a una ciudad visitada y borra Fuerza y las flags temporales; Excavar saca de la cueva', async () => {
    const app = await start('Lake', { x: 0, y: 1 }, 'down', [knowing(['fly', 'dig'])], ['FLAG_VISITED_TOWN', 'FLAG_STRENGTH', 'FLAG_TEMP_1']);
    expect((await fieldMove(app, 'FIELD_MOVE_FLY')).ok).toBe(true);
    let player = app.session.requirePlayer();
    expect(player.mapId).toBe('Town');
    expect(player.position.toJSON()).toEqual({ x: 2, y: 1 });
    expect(player.hasFlag('FLAG_STRENGTH')).toBe(false);
    expect(player.hasFlag('FLAG_TEMP_1')).toBe(false);

    // Fuera de una cueva Excavar no sirve; dentro, vuelve a la salida apuntada.
    expect((await fieldMove(app, 'FIELD_MOVE_DIG')).ok).toBe(false);
    app.session.player = app.session.requirePlayer().with({ escape: { mapId: 'Lake', x: 1, y: 2 } });
    app.session.currentMap = CAVE;
    expect((await fieldMove(app, 'FIELD_MOVE_DIG')).ok).toBe(true);
    player = app.session.requirePlayer();
    expect(player.mapId).toBe('Lake');
    expect(player.position.toJSON()).toEqual({ x: 1, y: 2 });
  });

  it('Destello ilumina la cueva una vez y Corte siega la hierba de alrededor', async () => {
    const app = await start('Cave', { x: 1, y: 1 }, 'down', [knowing(['flash', 'cut'])], ['FLAG_BADGE_A']);
    expect(app.session.flashLevel).toBe(8);
    expect((await fieldMove(app, 'FIELD_MOVE_FLASH')).ok).toBe(true);
    expect(app.session.requirePlayer().hasFlag('FLAG_FLASH')).toBe(true);
    expect(app.session.flashLevel).toBe(1);
    expect((await fieldMove(app, 'FIELD_MOVE_FLASH')).ok).toBe(false);

    expect((await fieldMove(app, 'FIELD_MOVE_CUT')).ok).toBe(true);
    expect([...app.session.tileOverrides.keys()].sort()).toEqual(['0,0', '1,0', '2,0']);
  });

  it('Ovoescudo cede 1/5 de los PS a otro Pokémon', async () => {
    const healer = knowing(['soft_boiled']);
    const hurt = { ...knowing(['tackle']), uid: 'hurt' as never, currentHp: 1 };
    const app = await start('Lake', { x: 0, y: 1 }, 'down', [healer, hurt]);
    const cost = Math.floor(healer.stats.hp / 5);
    expect((await fieldMove(app, 'FIELD_MOVE_SOFT_BOILED', 1)).ok).toBe(true);
    const party = app.session.requirePlayer().data.party;
    expect(party[0]!.currentHp).toBe(healer.currentHp - cost);
    expect(party[1]!.currentHp).toBe(1 + cost);
  });

  it('una MO se enseña sin gastarse', async () => {
    const app = await start('Lake', { x: 0, y: 1 }, 'down', [knowing(['tackle'])]);
    const player = app.session.requirePlayer();
    const bag = player.inventory.add('tm_hm', ItemId('hm_surf'), 1);
    if (bag.ok) app.session.player = player.withInventory(bag.value);
    const uid = app.session.requirePlayer().data.party[0]!.uid;
    expect((await app.commands.dispatch({ type: 'item.use', itemId: ItemId('hm_surf'), targetUid: uid })).ok).toBe(true);
    const after = app.session.requirePlayer();
    expect(after.data.party[0]!.moves.map((m) => m.moveId)).toEqual(['tackle', 'surf']);
    expect(after.inventory.quantityOf(ItemId('hm_surf'))).toBe(1);
  });
});

describe('los puentes con paso por debajo (field.surfUnderBridges)', () => {
  /** El lago con un puente de lado a lado en la fila 4: por encima se anda y por debajo se navega. */
  const BRIDGE = new WorldMap(lakeData({
    tiles: lakeTiles().map((t, i) => (Math.floor(i / 6) !== 4 ? t : { collision: Collision.Passable, elevation: i % 6 === 0 ? 4 : 15, behavior: 'bridge_ocean' as const })),
  }));
  const under = { map: BRIDGE, surfUnderBridges: true } as const;
  const swimmer = (x: number, y: number) => makePlayer({ x, y }, 'down', [], { movementMode: 'surf' });

  it('navegando se pasa por debajo y se sale por el otro lado', () => {
    const below = step(swimmer(2, 3), 'down', under);
    expect(below.player.position.toJSON()).toEqual({ x: 2, y: 4 });
    expect(below.player.data.movementMode).toBe('surf');
    expect(step(below.player, 'down', under).player.position.toJSON()).toEqual({ x: 2, y: 5 });
  });

  it('por la cabecera del puente no se pasa, ni por ninguna parte si el juego no lo tiene', () => {
    expect(step(swimmer(0, 3), 'down', under).outcome.kind).toBe('blocked');
    expect(step(swimmer(2, 3), 'down', { map: BRIDGE }).outcome.kind).toBe('blocked');
  });

  it('los de los estanques también tienen paso, y por debajo salen los salvajes del agua', () => {
    for (const behavior of ['bridge_ocean', 'bridge_pond_low', 'bridge_pond_med', 'bridge_pond_high'] as const) {
      expect([0, 1, 3, 4, 15].filter((elevation) => isUnderBridge({ behavior, elevation }))).toEqual([0, 1, 15]);
      expect([wildEncounterMethod(behavior, 'surf'), wildEncounterMethod(behavior, 'land')]).toEqual(['water', null]);
    }
    expect(isUnderBridge({ behavior: 'normal', elevation: 15 })).toBe(false);
  });

  it('andando por encima no se cae al agua ni se sale a navegar', () => {
    const walker = makePlayer({ x: 2, y: 4 }, 'down', [knowing(['surf'])], { flags: ['FLAG_BADGE_B'] });
    expect(step(walker, 'down', under).outcome.kind).toBe('blocked');
    expect(waterScriptFor(walker, BRIDGE, CONFIG)).toBe('Test_UseSurf');
    expect(waterScriptFor(walker, BRIDGE, { ...CONFIG, field: { ...CONFIG.field, surfUnderBridges: true } })).toBeNull();
  });
});
