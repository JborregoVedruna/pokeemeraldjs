import type { TileBehavior } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { bridgeOffset, footprint, groundEffects, groundState, reflectionOf, waterWobble, wheelTrack, type GroundStep } from '../src/overworld/groundEffects';

const run = (steps: readonly GroundStep[]): string[] => {
  const state = groundState();
  return steps.map((s) => groundEffects(state, s).join('+'));
};
const at = (moment: GroundStep['moment'], previous: TileBehavior, current: TileBehavior, more: Partial<GroundStep> = {}): GroundStep => ({ moment, previous, current, ...more });

describe('efectos del suelo', () => {
  it('huellas al dejar la arena, y el montón de arena mientras se sigue en la honda', () => {
    expect(run([at('begin', 'normal', 'sand'), at('begin', 'sand', 'sand'), at('begin', 'sand', 'normal')])).toEqual(['', 'sand', 'sand']);
    expect(run([at('begin', 'sand', 'deep_sand'), at('finish', 'deep_sand', 'deep_sand'), at('begin', 'deep_sand', 'deep_sand'), at('begin', 'deep_sand', 'normal'), at('finish', 'normal', 'normal')])).toEqual(['sand', 'sand_pile', 'deep_sand', 'deep_sand', '']);
  });

  it('agua poco profunda y troncos: chapotea hasta que se sale; charcos y estanques: ondas', () => {
    expect(run([at('begin', 'normal', 'shallow_water'), at('finish', 'shallow_water', 'shallow_water'), at('begin', 'shallow_water', 'shallow_water')])).toEqual(['', 'flowing_water', '']);
    expect(run([at('finish', 'puddle', 'puddle'), at('begin', 'puddle', 'puddle'), at('finish', 'pond_water', 'pond_water')])).toEqual(['puddle+ripple', 'puddle', 'ripple']);
  });

  it('al caer de un salto, según el suelo; al empezarlo no se mueve la hierba', () => {
    const land = (b: TileBehavior): string => run([at('begin', b, b, { jumping: true }), at('finish', b, b, { jumping: true })])[1] ?? '';
    expect((['normal', 'tall_grass', 'long_grass', 'deep_water', 'shallow_water'] as const).map(land)).toEqual(['land_ground', 'land_tall_grass', 'land_long_grass', 'land_deep_water', 'flowing_water+land_shallow_water']);
    // En un charco, el chapoteo de caer sustituye al de pisar.
    expect(land('puddle')).toBe('ripple+land_shallow_water');
    expect(run([at('begin', 'normal', 'tall_grass', { jumping: true })])).toEqual(['']);
  });

  it('el reflejo sale una vez y sigue mientras haya agua cerca', () => {
    expect(run([at('spawn', 'normal', 'normal', { reflection: 'water' }), at('begin', 'normal', 'normal', { reflection: 'water' }), at('begin', 'normal', 'normal', { reflection: null }), at('begin', 'normal', 'normal', { reflection: 'ice' })])).toEqual(['water_reflection', '', '', 'ice_reflection']);
    expect((['pond_water', 'ice', 'deep_water', 'reflection_under_bridge'] as const).map(reflectionOf)).toEqual(['water', 'ice', null, 'water']);
    expect(bridgeOffset('bridge_pond_high')).toBe(44);
  });

  it('lo que no pisa el suelo (TRACKS_NONE) no deja nada', () => {
    expect(run([at('begin', 'sand', 'tall_grass', { tracks: 'none' }), at('begin', 'sand', 'long_grass', { tracks: 'none' })])).toEqual(['', 'long_grass']);
  });

  it('marcas de rueda, pisadas y temblor del reflejo', () => {
    expect(wheelTrack('up', 'right')).toEqual({ frame: 0, flipX: false });
    expect(wheelTrack('left', 'left')).toEqual({ frame: 1, flipX: false });
    expect(footprint('right')).toEqual({ frame: 1, flipX: true, flipY: false });
    const widths = Array.from({ length: 48 }, (_, f) => Math.round(256 / waterWobble(f)));
    expect([Math.max(...widths), Math.min(...widths), widths[47]]).toEqual([260, 252, 256]);
  });
});
