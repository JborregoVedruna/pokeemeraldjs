import { describe, expect, it } from 'vitest';
import { ALWAYS, FEATURES, feature, featureNumber, featureOn, parseFeatures, type PlayerState } from '../src';

const player = { hasFlag: (f: string) => f === 'PUESTA', getVar: () => 7 } as unknown as PlayerState;

describe('funciones opcionales', () => {
  it('sin decir nada, el valor del catálogo', () => {
    expect(feature({}, 'followers.enabled')).toBe(false);
    expect(feature(null, 'followers.bobbing')).toBe(true);
    expect(feature({ features: { 'followers.bobbing': false } }, 'followers.bobbing')).toBe(false);
  });

  it('las que van con una flag o una variable del juego', () => {
    expect(featureOn({}, 'followers.disabledFlag', player)).toBe(false);
    expect(featureOn({ features: { 'followers.disabledFlag': 'PUESTA' } }, 'followers.disabledFlag', player)).toBe(true);
    expect(featureOn({ features: { 'followers.disabledFlag': 'QUITADA' } }, 'followers.disabledFlag', player)).toBe(false);
    expect(featureOn({ features: { 'followers.disabledFlag': ALWAYS } }, 'followers.disabledFlag', player)).toBe(true);
    expect(featureNumber({}, 'followers.allowedMetLevel', player)).toBe(0);
    expect(featureNumber({ features: { 'followers.allowedMetLevel': 'VAR_X' } }, 'followers.allowedMetLevel', player)).toBe(7);
    expect(featureNumber({ features: { 'followers.allowedMetLevel': 5 } }, 'followers.allowedMetLevel', player)).toBe(5);
  });

  it('escritas a mano, para probarlas', () => {
    expect(parseFeatures('followers.enabled, followers.bobbing=false,followers.disabledFlag,followers.allowedMetLevel=3,nada,followers.enabled=quizá')).toEqual({
      features: { 'followers.enabled': true, 'followers.bobbing': false, 'followers.disabledFlag': ALWAYS, 'followers.allowedMetLevel': 3 },
      unknown: ['nada', 'followers.enabled=quizá'],
    });
  });

  it('las que van con una flag o una variable, apagadas por defecto', () => {
    // (El tope de EV de expansion trae ya un número, que solo cuenta si se elige que salga de una variable.)
    for (const [id, spec] of Object.entries(FEATURES) as [string, { kind: string; default: unknown }][]) if (id !== 'caps.evVariable' && (spec.kind === 'flag' || spec.kind === 'var')) expect(spec.default).toBeNull();
  });
});
