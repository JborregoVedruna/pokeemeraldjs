import { describe, expect, it } from 'vitest';
import { ScriptEngine, type GameConfig, type PlayerState, type ScriptArg, type ScriptData, type ScriptEffect } from '../src';
import { TEST_BASE_CONFIG } from './emeraldConfig';
import { makePlayer } from './helpers';

const DATA = {
  labels: { T_Yes: { kind: 'text', text: 'YES {PLAYER}' }, T_No: { kind: 'text', text: 'NO' }, Sub: { kind: 'script', commands: [{ op: 'menuitem', args: ['T_No', 7] }, { op: 'return', args: [] }] } },
  constants: { MOVE_TACKLE: 33, ITEM_TM_REST: 10044 },
} as unknown as ScriptData;

/** Corre unas órdenes hasta lo primero que pidan. */
const run = (...lines: readonly (readonly [string, ...ScriptArg[]])[]): { effect: ScriptEffect | null; player: PlayerState; strVars: readonly string[] } => {
  const labels = { ...DATA.labels, Main: { kind: 'script', commands: lines.map(([op, ...args]) => ({ op, args })) } };
  const engine = new ScriptEngine({ ...DATA, labels } as ScriptData, TEST_BASE_CONFIG as GameConfig);
  const step = engine.next(engine.start('Main'), { player: makePlayer({ x: 1, y: 1 }, 'down', [], { name: 'GOLD' }), speciesName: (s) => s, moveName: (id) => (id === 'tackle' ? 'Tackle' : '?'), tmMoveName: (id) => (id === 'tm_rest' ? 'Rest' : null) });
  return { effect: step.effect, player: step.player, strVars: step.run.strVars };
};

describe('las órdenes de los retos y de los menús que se montan', () => {
  it('`challenge` pasa sus números, y la variable donde dejar lo que salga', () => {
    expect(run(['setvar', 'VAR_TEMP_1', 4], ['challenge', 'can_enter', 'VAR_RESULT', 'VAR_TEMP_1', 2]).effect).toEqual({ kind: 'challenge', name: 'can_enter', resultVar: 'VAR_RESULT', args: [4, 2] });
    expect(run(['challenge', 'leave', 0]).effect).toEqual({ kind: 'challenge', name: 'leave', resultVar: null, args: [] });
  });

  it('`particles`: el emisor puede venir en una variable', () => {
    expect(run(['setvar', 'VAR_TEMP_1', 9], ['particles', 'play', 3, 'VAR_TEMP_1', 1]).effect).toEqual({ kind: 'particles', action: 'play', group: '3', emitter: '9', mirrored: true });
    expect(run(['particles', 'wait']).effect).toMatchObject({ kind: 'particles', action: 'wait', mirrored: false });
    expect(run(['particles', 'clear', 3]).effect).toMatchObject({ action: 'clear', group: '3' });
  });

  it('un menú opción a opción, también desde otro guion, con lo que vale cada una', () => {
    expect(run(['menuclear'], ['menuitem', 'T_Yes', 3], ['call', 'Sub'], ['menushow', 1]).effect).toEqual({ kind: 'multichoice', options: ['YES GOLD', 'NO'], cancellable: true, initial: 0, values: [3, 7] });
    expect(run(['menuitem', 'T_No', 1], ['menuclear'], ['menuitem', 'Nada', 3], ['menushow', 0]).effect).toMatchObject({ options: [''], cancellable: false });
    // Sin opciones no se enseña nada.
    expect(run(['setvar', 'VAR_RESULT', 5], ['menushow', 1], ['copyvar', 'VAR_X', 'VAR_RESULT'], ['end']).player.getVar('VAR_X')).toBe(0);
  });

  it('el nombre de un movimiento que va en una variable, o el que enseña una máquina', () => {
    const named = (n: number): string | undefined => run(['setvar', 'VAR_0x8004', n], ['buffermovename', 'STR_VAR_1', 'VAR_0x8004'], ['challenge', 'x', 0]).strVars[0];
    expect([named(33), named(10044), named(5)]).toEqual(['Tackle', 'Rest', '']);
    expect(run(['buffermovename', 'STR_VAR_1', 'MOVE_ROCK_SMASH'], ['challenge', 'x', 0]).strVars[0]).toBe('Rock Smash');
  });
});
