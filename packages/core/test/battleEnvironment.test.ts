import { describe, expect, it } from 'vitest';
import { battleEnvironment } from '../src/domain/battle/BattleEnvironment';

describe('Entorno del combate (BattleSetup_GetEnvironmentId y GetBattleEnvironmentOverride)', () => {
  it('por la casilla y el tipo de mapa', () => {
    expect(battleEnvironment({ behavior: 'tall_grass', surfing: false })).toBe('grass');
    expect(battleEnvironment({ behavior: 'sand', surfing: false })).toBe('sand');
    expect(battleEnvironment({ behavior: 'normal', mapType: 'indoor', surfing: false })).toBe('building');
    expect(battleEnvironment({ behavior: 'cave', mapType: 'underground', surfing: false })).toBe('cave');
    expect(battleEnvironment({ behavior: 'deep_water', mapType: 'route', surfing: true })).toBe('water');
    expect(battleEnvironment({ behavior: 'normal', mapType: 'route', surfing: false })).toBe('plain');
  });

  it('líderes, campeón, escenas de mapa y legendarios', () => {
    expect(battleEnvironment({ behavior: 'normal', mapType: 'indoor', battleScene: 'gym', surfing: false, trainerClass: 'LEADER' })).toBe('leader');
    expect(battleEnvironment({ behavior: 'normal', mapType: 'indoor', battleScene: 'gym', surfing: false, trainerClass: 'YOUNGSTER' })).toBe('gym');
    expect(battleEnvironment({ behavior: 'normal', surfing: false, trainerClass: 'CHAMPION' })).toBe('champion');
    expect(battleEnvironment({ behavior: 'normal', surfing: false, legendary: 'kyogre' })).toBe('kyogre');
  });
});
