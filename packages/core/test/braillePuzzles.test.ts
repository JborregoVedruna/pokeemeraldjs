import { TEST_BASE_CONFIG } from './emeraldConfig';
import { describe, expect, it } from 'vitest';
import { MapId, PlayerState, ScriptEngine, lapPuzzleStep, type GameConfig, type LapPuzzleConfig, type ScriptData } from '../src';

const player = (patch: Partial<PlayerState['data']> = {}): PlayerState =>
  PlayerState.fromJSON({
    name: 'Ana', gender: 'male', trainerId: 1, location: { mapId: MapId('IslandCave'), position: { x: 8, y: 21 }, facing: 'up' },
    movementMode: 'walk', party: [], boxes: [], inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [] },
    money: 0, flags: [], vars: {}, pokedex: { seen: [], caught: [] }, badges: [], repelStepsLeft: 0, playTimeMs: 0, ...patch,
  });

// FASE 22 tanda 3: los puzles de braille de braille_puzzles.c.
const LAP: LapPuzzleConfig = {
  mapId: 'IslandCave', doneFlag: 'DONE', startedFlag: 'STARTED', failedFlag: 'FAILED', vars: ['V1', 'V2', 'V3'],
  path: [[1, 1], [2, 1], [3, 1]], finish: [1, 1], script: 'Open',
};

describe('la vuelta de Regice (ShouldDoBrailleRegicePuzzle)', () => {
  it('se completa al pisar todas las casillas y volver al braille', () => {
    let p = player({ flags: ['STARTED'] });
    for (const [x, y] of [[1, 1], [2, 1], [3, 1]] as const) {
      const step = lapPuzzleStep(p, LAP, 'IslandCave', x, y);
      expect(step.done).toBe(false);
      p = step.player;
    }
    expect(lapPuzzleStep(p, LAP, 'IslandCave', 1, 1).done).toBe(true);
  });
  it('falla al pisar una casilla fuera del camino', () => {
    const step = lapPuzzleStep(player({ flags: ['STARTED'] }), LAP, 'IslandCave', 5, 5);
    expect(step.player.hasFlag('FAILED')).toBe(true);
    expect(step.player.hasFlag('STARTED')).toBe(false);
  });
  it('no cuenta sin haber leído el braille', () => {
    const step = lapPuzzleStep(player(), LAP, 'IslandCave', 1, 1);
    expect(step.player.getVar('V1')).toBe(0);
  });
});

describe('braille y la Cámara Sellada', () => {
  const DATA = {
    labels: {
      Test_Braille: { kind: 'script', commands: [{ op: 'braillemsgbox', args: ['Text_B'] }, { op: 'end', args: [] }] },
      Text_B: { kind: 'text', text: 'AB', braille: [1, 5] },
      Test_Order: { kind: 'script', commands: [{ op: 'specialvar', args: ['VAR_RESULT', 'CheckRelicanthWailord'] }, { op: 'end', args: [] }] },
    },
  } as unknown as ScriptData;
  const config = { ...TEST_BASE_CONFIG, specials: { ...TEST_BASE_CONFIG.specials, partyOrder: { CheckRelicanthWailord: { first: 'wailord', last: 'relicanth' } } } } as GameConfig;
  it('braillemsgbox muestra los códigos y espera', () => {
    const engine = new ScriptEngine(DATA, config);
    const step = engine.next(engine.start('Test_Braille', null), { player: player(), speciesName: (s: string) => s });
    expect(step.effect).toEqual({ kind: 'braille', codes: [1, 5], wait: true });
  });
  it('CheckRelicanthWailord: Wailord el primero y Relicanth el último', () => {
    const engine = new ScriptEngine(DATA, config);
    const mon = (speciesId: string) => ({ speciesId }) as PlayerState['data']['party'][number];
    const ok = player({ party: [mon('wailord'), mon('zubat'), mon('relicanth')] });
    const bad = player({ party: [mon('relicanth'), mon('wailord')] });
    expect(engine.next(engine.start('Test_Order', null), { player: ok, speciesName: (s: string) => s }).run.temps['VAR_RESULT']).toBe(1);
    expect(engine.next(engine.start('Test_Order', null), { player: bad, speciesName: (s: string) => s }).run.temps['VAR_RESULT']).toBe(0);
  });
});
