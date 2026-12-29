import { describe, expect, it } from 'vitest';
import { MapId, PlayerState, ScriptEngine, formatScriptText, type ScriptData, type ScriptEffect, type ScriptEnvironment, type ScriptRun } from '../src';
import { TEST_BASE_CONFIG } from './emeraldConfig';

const DATA = {
  labels: {
    Where: { kind: 'script', commands: [{ op: 'getobjectxy', args: [3, 'VAR_A', 'VAR_B'] }, { op: 'getobjectfacing', args: [3, 'VAR_C'] }, { op: 'end', args: [] }] },
    Menu: {
      kind: 'script', commands: [
        { op: 'buffernumberstring', args: ['STR_VAR_1', 7] }, { op: 'buffernumberstring', args: ['STR_VAR_12', 40] },
        { op: 'multichoice', args: [0, 0, 'MULTI_SLOTS', 0] }, { op: 'end', args: [] },
      ],
    },
  },
  mapScripts: {}, multichoices: { MULTI_SLOTS: ['{STR_VAR_1} and {STR_VAR_12}', 'NO', '{STR_VAR_9}'] },
} as unknown as ScriptData;

const player = PlayerState.fromJSON({
  name: 'Ana', gender: 'male', trainerId: 1, location: { mapId: MapId('Test'), position: { x: 5, y: 6 }, facing: 'left' },
  movementMode: 'walk', party: [], boxes: [], inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [] },
  money: 0, flags: [], vars: {}, pokedex: { seen: [], caught: [] }, badges: [], repelStepsLeft: 0, playTimeMs: 0,
});
/** Ejecuta un guion entero y dice lo que ha pedido y cómo queda el jugador. */
const play = (label: string, env: Partial<ScriptEnvironment> = {}): { readonly effects: ScriptEffect[]; readonly vars: readonly number[] } => {
  const engine = new ScriptEngine(DATA, TEST_BASE_CONFIG);
  let run: ScriptRun = engine.start(label, null);
  let current = player;
  const effects: ScriptEffect[] = [];
  while (!run.done && effects.length < 10) {
    const step = engine.next(run, { player: current, speciesName: (s) => s, ...env });
    [run, current] = [step.run, step.player];
    if (!step.effect) break;
    effects.push(step.effect);
  }
  return { effects, vars: ['VAR_A', 'VAR_B', 'VAR_C'].map((v) => current.getVar(v)) };
};

describe('preguntas del guion sobre el mapa', () => {
  it('dónde está alguien y hacia dónde mira', () => {
    expect(play('Where', { positionOf: () => ({ x: 9, y: 2 }), facingOf: () => 'up' }).vars).toEqual([9, 2, 2]);
  });

  it('si no está en el mapa, lo del jugador', () => {
    expect(play('Where', { positionOf: () => null, facingOf: () => null }).vars).toEqual([5, 6, 3]);
    expect(play('Where').vars).toEqual([5, 6, 3]);
  });
});

describe('los huecos de texto', () => {
  it('puede haber los que hagan falta, también en las opciones de un menú; los vacíos no se ven', () => {
    expect(play('Menu').effects[0]).toMatchObject({ kind: 'multichoice', options: ['7 and 40', 'NO', ''] });
    const strVars = Array.from({ length: 14 }, (_, i) => `t${i + 1}`);
    expect(formatScriptText('{STR_VAR_3} {STR_VAR_14} {STR_VAR_20}.', { playerName: 'A', rivalName: 'B', strVars })).toEqual(['t3 t14 .']);
  });
});
