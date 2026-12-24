import { describe, expect, it } from 'vitest';
import { battleBackdrop, battleEnvironment } from '../src/domain/battle/BattleEnvironment';

describe('Entorno del combate (BattleSetup_GetEnvironmentId y GetBattleEnvironmentOverride)', () => {
  it('por la casilla y el tipo de mapa', () => {
    expect(battleEnvironment({ behavior: 'tall_grass', surfing: false })).toBe('grass');
    expect(battleEnvironment({ behavior: 'sand', surfing: false })).toBe('sand');
    expect(battleEnvironment({ behavior: 'normal', mapType: 'indoor', surfing: false })).toBe('building');
    expect(battleEnvironment({ behavior: 'cave', mapType: 'underground', surfing: false })).toBe('cave');
    expect(battleEnvironment({ behavior: 'deep_water', mapType: 'route', surfing: true })).toBe('water');
    expect(battleEnvironment({ behavior: 'normal', mapType: 'route', surfing: false })).toBe('plain');
  });

  const own = { scenes: { gym: 'gym', base: 'secreto' }, legendaries: ['kyogre'] };

  it('los fondos propios los dice el juego: sin decirlo, una escena es un edificio', () => {
    expect(battleBackdrop({ behavior: 'normal', battleScene: 'base', surfing: false, own })).toBe('secreto');
    expect(battleBackdrop({ behavior: 'normal', battleScene: 'otra', surfing: false, own })).toBe('building');
    expect(battleBackdrop({ behavior: 'normal', battleScene: 'gym', surfing: false })).toBe('building');
    expect(battleBackdrop({ behavior: 'normal', surfing: false, legendary: 'kyogre' })).toBe('plain');
  });

  it('líderes, campeón, escenas de mapa y legendarios', () => {
    expect(battleBackdrop({ behavior: 'normal', mapType: 'indoor', battleScene: 'gym', surfing: false, trainerClass: 'LEADER', own })).toBe('leader');
    expect(battleBackdrop({ behavior: 'normal', mapType: 'indoor', battleScene: 'gym', surfing: false, trainerClass: 'YOUNGSTER', own })).toBe('gym');
    expect(battleBackdrop({ behavior: 'normal', surfing: false, trainerClass: 'CHAMPION' })).toBe('champion');
    expect(battleBackdrop({ behavior: 'normal', surfing: false, legendary: 'kyogre', own })).toBe('kyogre');
  });

  it('el sitio sigue siendo el de la casilla aunque el fondo sea otro', () => {
    const there = { behavior: 'normal', mapType: 'underground', battleScene: 'base', surfing: false, trainerClass: 'LEADER', own: { ...own, maps: { Torre: 'link' } } } as const;
    expect(battleEnvironment(there)).toBe('cave');
    expect(battleBackdrop(there)).toBe('leader');
    expect(battleBackdrop({ ...there, mapId: 'Torre' })).toBe('link');
  });
});
