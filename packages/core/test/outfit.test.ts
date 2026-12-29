import { describe, expect, it } from 'vitest';
import { outfitWorn, playerLookState, type Outfit, type PlayerState } from '../src';

const SPRITES = { male: { normal: 'x' }, female: { normal: 'y' } };
const OUTFITS: readonly Outfit[] = [{ flag: 'A', state: 3, sprites: SPRITES, blocks: ['FLY'] }, { flag: 'B', state: 6, sprites: SPRITES }];
/** Un jugador que solo tiene banderas y una forma de moverse. */
const player = (movementMode: string, ...flags: string[]): PlayerState => ({ data: { movementMode }, hasFlag: (f: string) => flags.includes(f) }) as never;

describe('los trajes', () => {
  it('lleva puesto el de la primera bandera que tenga', () => {
    expect([outfitWorn(OUTFITS, player('walk', 'B')), outfitWorn(OUTFITS, player('walk', 'B', 'A'))].map((o) => o?.state)).toEqual([6, 3]);
    expect([outfitWorn(OUTFITS, player('walk')), outfitWorn(undefined, player('walk', 'A')), outfitWorn(OUTFITS, null)]).toEqual([null, null, null]);
  });

  it('el número que miran los guiones', () => {
    expect(['walk', 'mach_bike', 'acro_bike', 'surf', 'underwater'].map((mode) => playerLookState(OUTFITS, player(mode)))).toEqual([0, 1, 1, 2, 2]);
    expect([playerLookState(OUTFITS, player('walk', 'A')), playerLookState(undefined, player('walk', 'A'))]).toEqual([3, 0]);
  });
});
