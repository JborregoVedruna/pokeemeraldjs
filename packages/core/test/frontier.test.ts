import { describe, expect, it } from 'vitest';
import { battlePointsFor, brainStatus, EMPTY_FRONTIER, eligibleMons, incrementStreak, partySizeFor, streakKey, symbolCount, type GameConfig } from '../src';

type FrontierConfig = NonNullable<GameConfig['frontier']>;

const config: FrontierConfig = {
  battleOutcomeData: 5,
  facilities: ['tower', 'dome', 'palace', 'arena', 'factory', 'pike', 'pyramid'],
  modes: { singles: 0, doubles: 1, multis: 2, linkMultis: 3 },
  brainStatus: { notReady: 0, silver: 1, gold: 2, streak: 3, streakLong: 4 },
  maxStreak: 9999,
  stagesPerChallenge: 7,
  pikeRooms: 14,
  partySizes: { singles: 3, doubles: 4, multis: 2 },
  symbolFlags: [['FLAG_SYS_TOWER_SILVER', 'FLAG_SYS_TOWER_GOLD']],
  bpAwards: [[[1, 2, 3, 4], [2, 3, 4, 5]], [], [], [[1, 1, 1, 2]]],
  brains: [{ trainerId: 'TRAINER_ANABEL', gfx: 'anabel', female: true, battledBit: [1, 2], streakAppearances: [35, 70, 35, 1], lost: [], won: [] }],
};

describe('Frente Batalla: lo común', () => {
  it('las rachas van por modo solo en la Torre, el Domo, el Palacio y la Fábrica', () => {
    expect(streakKey(config, 0, 1, 0)).toBe('tower:1:0');
    expect(streakKey(config, 3, 1, 1)).toBe('arena:0:1');
    const s = incrementStreak(incrementStreak(EMPTY_FRONTIER, config, 0, 0), config, 0, 0);
    expect(s.streaks['tower:0:0']).toBe(2);
    expect(s.records['tower:0:0']).toBe(2);
  });

  it('los PB por desafío (racha entre 7, menos uno) y +10 contra el Ás', () => {
    expect(battlePointsFor(config, 0, 0, 7, false)).toBe(1);
    expect(battlePointsFor(config, 0, 0, 21, false)).toBe(3);
    expect(battlePointsFor(config, 0, 1, 14, true)).toBe(13);
    // Más allá de la tabla, el último.
    expect(battlePointsFor(config, 3, 0, 700, false)).toBe(2);
  });

  it('el Ás sale en la racha de su símbolo (con el ajuste) y, con los dos, en las de plata, oro y cada tanto', () => {
    expect(brainStatus(config, 0, 0, 34, 0)).toBe(1);
    expect(brainStatus(config, 0, 0, 69, 1)).toBe(2);
    expect(brainStatus(config, 0, 0, 69, 0)).toBe(0);
    expect(brainStatus(config, 0, 0, 34, 2)).toBe(3);
    expect(brainStatus(config, 0, 0, 104, 2)).toBe(4);
    expect(brainStatus(config, 0, 1, 34, 0)).toBe(0);
  });

  it('símbolos, tamaño del equipo y quién puede entrar', () => {
    expect(symbolCount(config, 0, (f) => f === 'FLAG_SYS_TOWER_SILVER')).toBe(1);
    expect(partySizeFor(config, 0, 1)).toBe(4);
    expect(partySizeFor(config, 2, 1)).toBe(3);
    expect(partySizeFor(config, 0, 2)).toBe(2);
    const mon = (speciesId: string, level: number, heldItemId?: string, isEgg = false) => ({ speciesId, level, isEgg, ...(heldItemId ? { heldItemId } : {}) }) as never;
    const party = [mon('mewtwo', 50), mon('pikachu', 60), mon('pikachu', 40), mon('eevee', 30, 'leftovers'), mon('onix', 20, 'leftovers'), mon('togepi', 1, undefined, true)];
    expect(eligibleMons(party, 0, 50, (id) => id === 'mewtwo', false)).toEqual([2, 3]);
    expect(eligibleMons(party, 1, 50, () => false, true)).toEqual([0, 1]);
  });
});
