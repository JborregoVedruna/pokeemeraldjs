import { TEST_BASE_CONFIG } from './emeraldConfig';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SIZE_RECORD, MapId, SpeciesId, PlayerState, SIZE_COMPARE, ScriptEngine, compareSize, formatSizeRecord, isDiveable, isUnableToEmerge, monSize, sizeHash, wildEncounterMethod, type GameConfig, type ScriptData, type ScriptEffect, type ScriptRun } from '../src';

// Datos de prueba propios (no son textos del juego).
const DATA: ScriptData = {
  labels: {
    Test_Moved: { kind: 'script', commands: [{ op: 'movewarp', args: [4, 23, 33] }, { op: 'end', args: [] }] },
    Test_Layout: { kind: 'script', commands: [{ op: 'setmaplayoutindex', args: ['LAYOUT_TEST_CLEAN'] }, { op: 'end', args: [] }] },
    Test_Dive: {
      kind: 'script',
      commands: [
        { op: 'setdivewarp', args: ['Test_Underwater', 9, 6] },
        { op: 'setescapewarp', args: ['Test_Underwater', 6, 5] },
        { op: 'end', args: [] },
      ],
    },
    Test_Puzzle: {
      kind: 'script',
      commands: [
        { op: 'initrotatingtilepuzzle', args: [0] },
        { op: 'moverotatingtileobjects', args: [4] },
        { op: 'turnrotatingtileobjects', args: [] },
        { op: 'freerotatingtilepuzzle', args: [] },
        { op: 'warp_in_place', args: ['Test_Gym', 7, 30] },
        { op: 'end', args: [] },
      ],
    },
    Test_Scene: {
      kind: 'script',
      commands: [
        { op: 'fadescreenspeed', args: ['FADE_TO_BLACK', 8] },
        { op: 'fadescreen', args: ['FADE_FROM_WHITE'] },
        { op: 'fadeoutbgm', args: [1] },
        { op: 'fadeinbgm', args: [1] },
        { op: 'dofieldeffectsparkle', args: [16, 42, 0] },
        { op: 'waitfieldeffect', args: ['FLDEFF_SPARKLE'] },
        { op: 'warpwhitefade', args: ['Test_City', 43, 32] },
        { op: 'end', args: [] },
      ],
    },
    Test_Tide: { kind: 'script', commands: [{ op: 'special', args: ['TestUpdateTide'] }, { op: 'end', args: [] }] },
    Test_Orb: {
      kind: 'script',
      commands: [
        { op: 'special', args: ['TestOrb'] },
        { op: 'special', args: ['TestOrbFade'] },
        { op: 'specialvar', args: ['VAR_RESULT', 'TestWeeks'] },
        { op: 'end', args: [] },
      ],
    },
    Test_SizeCompare: {
      kind: 'script',
      commands: [
        { op: 'setvar', args: ['VAR_0x8004', 0] },
        { op: 'setvar', args: ['VAR_RESULT', 0] },
        { op: 'special', args: ['TestCompareSeedotSize'] },
        { op: 'special', args: ['TestGetSeedotSizeRecordInfo'] },
        { op: 'end', args: [] },
      ],
    },
    Test_Pokeblock: { kind: 'script', commands: [{ op: 'specialvar', args: ['VAR_RESULT', 'TestFavoriteBlock'] }, { op: 'end', args: [] }] },
  },
  mapScripts: {},
  multichoices: {},
};

const CONFIG: GameConfig = {
  ...TEST_BASE_CONFIG,
  specials: {
    ...TEST_BASE_CONFIG.specials,
    actions: {
      ...TEST_BASE_CONFIG.specials.actions, TestFavoriteBlock: 'lead_mon.favorite_pokeblock_name', TestOrb: 'orb_effect.start',
      TestOrbFade: 'orb_effect.fade_out', TestWeeks: 'clock.week_count',
    },
    hourFlags: { TestUpdateTide: { flag: 'FLAG_TEST_TIDE', hours: [1, 0], fromOutdoors: true } },
    sizeRecords: {
      TestCompareSeedotSize: { species: 'SPECIES_SEEDOT', variable: 'VAR_TEST_SIZE', action: 'compare' },
      TestGetSeedotSizeRecordInfo: { species: 'SPECIES_SEEDOT', variable: 'VAR_TEST_SIZE', action: 'info' },
    },
    sizeRecordHolder: 'gText_Marco',
  },
};

const player = (patch: Partial<PlayerState['data']> = {}): PlayerState =>
  PlayerState.fromJSON({
    name: 'Ana', gender: 'male', trainerId: 1, location: { mapId: MapId('Test'), position: { x: 0, y: 0 }, facing: 'down' },
    movementMode: 'walk', party: [], boxes: [], inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [] },
    money: 0, flags: [], vars: {}, pokedex: { seen: [], caught: [] }, badges: [], repelStepsLeft: 0, playTimeMs: 0, ...patch,
  });

const engine = new ScriptEngine(DATA, CONFIG);
const runAll = (label: string, p: PlayerState = player()) => {
  let run: ScriptRun = engine.start(label, null);
  let current = p;
  const effects: ScriptEffect[] = [];
  for (let i = 0; i < 50; i++) {
    const step = engine.next(run, { player: current, speciesName: (s: string) => s });
    run = step.run;
    current = step.player;
    if (!step.effect) break;
    // `end` cierra el mensaje que hubiera abierto: no es parte de lo que se prueba.
    if (step.effect.kind !== 'close_message') effects.push(step.effect);
    if (run.done) break;
  }
  return { effects, player: current };
};

describe('FASE 21: comandos de script nuevos', () => {
  it('setmaplayoutindex cambia el layout del mapa', () => {
    expect(runAll('Test_Layout').effects).toEqual([{ kind: 'map_layout', layout: 'LAYOUT_TEST_CLEAN' }]);
  });

  it('movewarp aparta una entrada del mapa', () => {
    expect(runAll('Test_Moved').effects).toEqual([{ kind: 'move_warp', index: 4, x: 23, y: 33 }]);
  });

  it('setdivewarp fija el destino de Buceo y setescapewarp lee x, y con tres argumentos', () => {
    const { effects, player: p } = runAll('Test_Dive');
    expect(effects).toEqual([{ kind: 'dive_warp', mapConstant: 'Test_Underwater', x: 9, y: 6 }]);
    expect(p.data.escape).toEqual({ mapId: 'Test_Underwater', x: 6, y: 5 });
  });

  it('el puzle giratorio y el teletransporte del gimnasio', () => {
    expect(runAll('Test_Puzzle').effects).toEqual([
      { kind: 'rotating_tiles', action: 'init', trickHouse: false },
      { kind: 'rotating_tiles', action: 'move', puzzle: 4 },
      { kind: 'rotating_tiles', action: 'turn' },
      { kind: 'rotating_tiles', action: 'free' },
      { kind: 'warp', mapConstant: 'Test_Gym', warpId: null, x: 7, y: 30, teleport: true },
    ]);
  });

  it('fundidos con velocidad y a blanco, música, destello y warp con fundido blanco', () => {
    expect(runAll('Test_Scene').effects).toEqual([
      { kind: 'fade', to: 'black', speed: 8 },
      { kind: 'fade', to: 'clear', white: true },
      { kind: 'audio', action: 'fade_out_music', id: '1' },
      { kind: 'audio', action: 'fade_in_music', id: '1' },
      { kind: 'sparkle', x: 16, y: 42 },
      { kind: 'wait_sparkle' },
      { kind: 'warp', mapConstant: 'Test_City', warpId: null, x: 43, y: 32, white: true },
    ]);
  });

  it('los specials del orbe y de las semanas los resuelve el runner', () => {
    expect(runAll('Test_Orb').effects).toEqual([
      { kind: 'field_special', action: 'orb_effect.start' },
      { kind: 'field_special', action: 'orb_effect.fade_out' },
      { kind: 'field_special', action: 'clock.week_count' },
    ]);
  });

  it('los specials de flag por hora los resuelve el runner con su tabla', () => {
    expect(runAll('Test_Tide').effects).toEqual([{ kind: 'hour_flag', flag: 'FLAG_TEST_TIDE', hours: [1, 0], fromOutdoors: true }]);
  });

  it('el Pokécubo favorito según la naturaleza del primero del equipo (0 si es neutra)', () => {
    const mon = (nature: string) => ({ speciesId: 'test', nature, isEgg: false }) as unknown as PlayerState['data']['party'][number];
    // Firme (adamant): le gusta el picante -> el primer Pokécubo (rojo).
    const adamant = engine.next(engine.start('Test_Pokeblock', null), { player: player({ party: [mon('adamant')] }), speciesName: (s) => s });
    expect(adamant.run.temps['VAR_RESULT']).toBe(1);
    expect(adamant.run.strVars[0]).toBe('gPokeblockNames_1');
    const hardy = engine.next(engine.start('Test_Pokeblock', null), { player: player({ party: [mon('hardy')] }), speciesName: (s) => s });
    expect(hardy.run.temps['VAR_RESULT']).toBe(0);
  });
});

describe('FASE 21: casillas de agua (metatile_behavior.c)', () => {
  it('encuentros: agua con Surf, algas buceando y arena profunda en tierra', () => {
    expect(wildEncounterMethod('dive_water', 'surf')).toBe('water');
    expect(wildEncounterMethod('calm_dive_water', 'surf')).toBeNull();
    expect(wildEncounterMethod('seaweed', 'underwater')).toBe('water');
    expect(wildEncounterMethod('seaweed_no_surfacing', 'underwater')).toBe('water');
    expect(wildEncounterMethod('no_surfacing', 'underwater')).toBeNull();
    expect(wildEncounterMethod('deep_sand', 'land')).toBe('land');
    expect(wildEncounterMethod('sand', 'land')).toBeNull();
  });

  it('bucear y emerger', () => {
    expect(isDiveable('calm_dive_water')).toBe(true);
    expect(isDiveable('deep_water')).toBe(false);
    expect(isUnableToEmerge('seaweed_no_surfacing')).toBe(true);
    expect(isUnableToEmerge('seaweed')).toBe(false);
  });
});

describe('FASE 21: récords de tamaño (pokemon_size_record.c)', () => {
  const ivs = { hp: 31, attack: 31, defense: 31, speed: 31, spAttack: 31, spDefense: 31 };

  it('el récord de partida de un Seedot (0,5 m) mide 1\'08" (con el redondeo del original)', () => {
    expect(monSize(5, DEFAULT_SIZE_RECORD)).toBe(500);
    expect(formatSizeRecord(monSize(5, DEFAULT_SIZE_RECORD))).toBe(`1'08"`);
  });

  it('el número sale de la personalidad (16 bits bajos) y los 4 bits bajos de los IV', () => {
    // IV 31 -> 15: (15 ^ 15) * 15 = 0, así que el número son los dos bytes de la personalidad.
    expect(sizeHash({ personality: 0x1234abcd, ivs })).toBe(0xcdab);
  });

  it('los specials de la tabla comparan el Pokémon elegido y guardan el récord nuevo', () => {
    const ivs31 = { hp: 31, attack: 31, defense: 31, speed: 31, spAttack: 31, spDefense: 31 };
    const seedot = { speciesId: SpeciesId('seedot'), isEgg: false, personality: 0xffff, ivs: ivs31 } as unknown as PlayerState['data']['party'][number];
    let run: ScriptRun = engine.start('Test_SizeCompare', null);
    let p = player({ party: [seedot] });
    const env = { player: p, speciesName: (s: string) => s, speciesHeight: () => 5 };
    for (let i = 0; i < 10 && !run.done; i++) {
      const step = engine.next(run, { ...env, player: p });
      run = step.run;
      p = step.player;
      if (!step.effect) break;
    }
    expect(p.getVar('VAR_TEST_SIZE')).toBe(0xffff);
    // Tras el info, STR_VAR_2 es quien tiene el récord (ya no Marco) y STR_VAR_3 su tamaño.
    expect(run.strVars[1]).toBe('Ana');
  });

  it('compara con el récord: más grande lo sustituye; otra especie u otro más pequeño no', () => {
    const big = { speciesId: SpeciesId('seedot'), isEgg: false, personality: 0xffff, ivs };
    const out = compareSize(big, 'seedot', 5, DEFAULT_SIZE_RECORD);
    expect(out.result).toBe(SIZE_COMPARE.larger);
    expect(out.record).toBe(0xffff);
    expect(compareSize({ ...big, speciesId: SpeciesId('lotad') }, 'seedot', 5, DEFAULT_SIZE_RECORD).result).toBe(SIZE_COMPARE.incorrectSpecies);
    expect(compareSize({ ...big, personality: 0 }, 'seedot', 5, DEFAULT_SIZE_RECORD).result).toBe(SIZE_COMPARE.smaller);
    expect(compareSize(null, 'seedot', 5, DEFAULT_SIZE_RECORD).result).toBe(SIZE_COMPARE.none);
  });
});
