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
