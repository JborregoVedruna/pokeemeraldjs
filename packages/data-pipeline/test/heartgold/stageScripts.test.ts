import { afterAll, describe, expect, it } from 'vitest';
import { effectNumber } from '../../src/heartgold/mapStage';
import { parseBlocks } from '../../src/heartgold/scriptSource';
import { translateBank } from '../../src/heartgold/translate';
import { cleanUp } from './nitro';
import { contextOf, lineOf } from './translate.kit';

afterAll(cleanUp);

/** Lo que sale de una orden en el guion de un mapa, sin lo de guardar y devolver VAR_0x8004: cada función, con su número. */
const inMap = (code: string, line: string, people = new Map<string, number>()): string => {
  const { labels } = translateBank({ code, number: '0842', blocks: parseBlocks(`scr_seq_${code}_000:\n\t${line}\n`) }, contextOf({ people }));
  return lineOf(labels, `Script_${code}_000`).replace(/copyvar VAR_0x8012 VAR_0x8004; copyvar VAR_0x8004 (\d+); special (\w+)/g, '$2 $1').replace(/; copyvar VAR_0x8004 VAR_0x8012/g, '').replace(/(; )?end$/, '');
};
const show = (name: string): string => `ShowMapEffect ${effectNumber(name)}`;

describe('la llegada de Ho-Oh y la de Lugia', () => {
  // Cada orden y lo que hace en la azotea de la torre y en la cueva.
  it.each([
    ['LegendCutsceneClearBellRiseFromBag', show('bell_rise'), show('bell_rise')],
    ['LegendCutsceneClearBellShimmer 1', show('bell_shimmer'), show('bell_shimmer')],
    ['LegendCutsceneClearBellShimmer 0', `${show('bell_shimmer')}; ${show('bells_tower')}`, `${show('bell_shimmer')}; ${show('bells_cave')}`],
    ['LegendCutsceneClearBellAnimEnd', 'HideMapEffect 255', 'HideMapEffect 255'],
    ['LegendCutsceneWavesOrLeavesEffectBegin', show('leaves'), show('waves')],
    ['LegendCutsceneWavesOrLeavesEffectEnd', `HideMapEffect ${effectNumber('leaves')}`, `HideMapEffect ${effectNumber('leaves')}`],
    ['LegendCutsceneMoveCameraTo 1', 'PanCameraTo 1', 'PanCameraTo 6'],
    ['LegendCutscenePanCameraTo 1', 'PanCameraTo 4', 'PanCameraTo 9'],
    ['LegendCutsceneLugiaEyeGlimmerEffect', `${show('eye')}; waitstate`, `${show('eye')}; waitstate`],
    ['LegendCutsceneLugiaArrivesEffectBegin', 'PanCameraTo 10', 'PanCameraTo 10'],
    ['LegendCutsceneLugiaArrivesEffectCameraPan', 'PanCameraTo 11; waitstate', 'PanCameraTo 11; waitstate'],
    ['LegendCutsceneLugiaArrivesEffectEnd', 'PanCameraTo 255', 'PanCameraTo 255'],
    ['LegendCutsceneBirdFinalApproach',
      `PanCameraTo 12; DescendObject 0; waitstate; delay 110; playmoncry SPECIES_HO_OH 0; ${show('arrival_tower')}; waitstate; delay 30; PanCameraTo 11; waitstate; PanCameraTo 255`,
      `DescendObject 1; waitstate; delay 110; playmoncry SPECIES_LUGIA 0; ${show('arrival_cave')}; waitstate; delay 30`],
    ['Cinematic 0', 'PanCameraTo 255; PlayFilm 2; waitstate', 'PanCameraTo 255; PlayFilm 2; waitstate'],
    ['Cinematic 1', 'PanCameraTo 255; PlayFilm 3; waitstate', 'PanCameraTo 255; PlayFilm 3; waitstate'],
  ])('%s', (theirs, tower, cave) => {
    expect([inMap('D17R0110', theirs), inMap('D40R0107', theirs)]).toEqual([tower, cave]);
  });
});

describe('lo demás que se ve encima del mapa', () => {
  it('las trampas de la guarida', () => {
    expect(['0', '1', '2'].map((n) => inMap('T20', `PlayTrapEffect ${n}`))).toEqual(['trap_electric', 'trap_poison', 'trap_rock'].map((n) => `${show(n)}; waitstate`));
  });

  it('la luz del faro va sobre Ampharos y acaba en blanco', () => {
    const light = effectNumber('lighthouse');
    const line = (object: number): string => `setvar VAR_0x8005 ${object}; ShowMapEffect ${light}; delay 90; fadescreen FADE_TO_WHITE; HideMapEffect ${light}; delay 60; fadescreen FADE_FROM_WHITE`;
    expect(inMap('D27R0107', 'LighthouseLightUp', new Map([['obj_D27R0107_tsure_poke_static_ampharos', 4]]))).toBe(line(4));
    expect(inMap('T20', 'LighthouseLightUp')).toBe(line(0));
  });

  it('el ala se abre, llama al tercer guion mientras se mueve y se cierra', () => {
    expect(inMap('D40R0104', 'ShowLegendaryWing 1')).toBe(`${show('wing_silver_open')}; waitstate; ${show('wing_silver')}; call Script_D40R0104_002; ${show('wing_silver_close')}; waitstate`);
    expect(inMap('D17R0101', 'ShowLegendaryWing 0')).toContain(show('wing_rainbow'));
  });

  it('y ese guion vuelve en vez de acabar; los demás acaban como siempre', () => {
    const text = 'scr_seq_D17R0101_000:\n\tShowLegendaryWing 0\n\tEnd\nscr_seq_D17R0101_002:\n\tLockAll\n_0010:\n\tReleaseAll\n\tEnd\nscr_seq_D17R0101_003:\n\tLockAll\n\tEnd\n';
    const { labels } = translateBank({ code: 'D17R0101', number: '0842', blocks: parseBlocks(text) }, contextOf());
    const last = (name: string): string | undefined => lineOf(labels, name).split('; ').at(-1);
    expect(['Script_D17R0101_000', 'Script_D17R0101_At0010', 'Script_D17R0101_003'].map(last)).toEqual(['end', 'return', 'end']);
  });
});

describe('los mecanismos de los gimnasios', () => {
  it('al entrar, cada uno vuelve a su sitio', () => {
    expect(inMap('T22GYM0101', 'VioletGymInit')).toBe('setvar VAR_MACHINE_LIFT 0');
    expect(inMap('T23GYM0102', 'AzaleaGymInit')).toBe('setvar VAR_MACHINE_WEBS 0; setvar VAR_MACHINE_SPIDER_1 0; setvar VAR_MACHINE_SPIDER_2 1; setvar VAR_MACHINE_SPIDER_3 2; setvar VAR_MACHINE_SPIDER_4 7');
    expect(inMap('T30GYM0101', 'BlackthornGymInit')).toBe('setvar VAR_MACHINE_PLATFORM_1 0; setvar VAR_MACHINE_PLATFORM_2 0; setvar VAR_MACHINE_PLATFORM_3 0');
    expect(inMap('T24GYM0101', 'CianwoodGymInit')).toBe('setvar VAR_MACHINE_WINCH 0; setvar VAR_MACHINE_FALLS 0');
    expect(inMap('T06GYM0101', 'VermilionGymInit')).toMatch(/^setvar VAR_MACHINE_GATE_1 0; call_if_set FLAG_BADGE11_GET \{setvar VAR_MACHINE_GATE_1 1; return\}; setvar VAR_MACHINE_GATE_2 0; call_if_set FLAG_BADGE11_GET \{setvar VAR_MACHINE_GATE_2 1; return\}; .*random 15; copyvar VAR_MACHINE_CAN_1/);
  });

  it('lo que llevan encima al jugador, los interruptores y la manivela', () => {
    expect(inMap('T22GYM0101', 'VioletGymElevator')).toBe('lockall; special RideMachine; releaseall');
    expect(inMap('T23GYM0102', 'AzaleaGymSpinarak 3')).toBe('lockall; special RideMachine; releaseall');
    const winch = inMap('T24GYM0101', 'CianwoodGymTurnWinch VAR_TEMP_x4000');
    expect(winch).toBe('setvar VAR_0x8005 1; MoveMachine 0; PanCameraTo 13; waitstate; setvar VAR_0x8005 1; MoveMachine 1; delay 30; PanCameraTo 255; setvar VAR_TEMP_0 1');
  });

  /** Las marcas de un guion con una sola orden. */
  const labelsOf = (line: string) => translateBank({ code: 'X', number: '0842', blocks: parseBlocks(`scr_seq_X_000:\n\t${line}\n`) }, contextOf()).labels;

  it('cada interruptor de Azalea cambia solo su parte', () => {
    const target = (line: string): number[] => [...lineOf(labelsOf(line), 'Script_X_000').matchAll(/call_if_eq VAR_MACHINE_WEBS \d \{setvar VAR_0x8005 (\d); return\}/g)].map(([, n]) => Number(n));
    expect(target('AzaleaGymSwitch 0')).toEqual([1, 0, 3, 2]);
    expect(target('AzaleaGymSwitch 1')).toEqual([2, 3, 0, 1]);
  });

  it('las verjas de Carmín apartan a quienes cierran el paso, y al cerrarlas vuelven', () => {
    const open = labelsOf('VermilionGymLockAction 1, 0');
    expect(lineOf(open, 'Script_X_000')).toMatch(/^applymovement obj_X_stop Movement_X_Gate_left; applymovement obj_X_stop_2 Movement_X_Gate_left; applymovement obj_X_stop_3 Movement_X_Gate_right; waitmovement 0; setvar VAR_0x8005 1; .*special MoveMachine/);
    expect(open['Movement_X_Gate_left']).toEqual({ kind: 'movement', steps: ['walk_fast_left', 'walk_fast_left'] });
    expect(lineOf(labelsOf('VermilionGymLockAction 0, 1'), 'Script_X_000')).toMatch(/^applymovement obj_X_stop_4 Movement_X_Gate_right; .* setvar VAR_0x8005 0;/);
  });
});
