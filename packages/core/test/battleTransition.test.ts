import { describe, expect, it } from 'vitest';
import { chooseTransition, transitionPlace, type BattleTransitionConfig } from '../src';

const pairs = { normal: ['slice', 'white_bars_fade'], cave: ['clockwise_wipe', 'grid_squares'], flash: ['blur', 'grid_squares'], water: ['wave', 'ripple'] } as const;
const config: BattleTransitionConfig = {
  wild: pairs, trainer: { ...pairs, normal: ['pokeballs_trail', 'angled_wipes'] }, classes: { 'TEAM AQUA': 'aqua' }, species: { groudon: 'groudon' },
  groups: { dome: { random: ['a', 'b', 'c'] }, hill: { pair: ['pokeballs_trail', 'big_pokeball'] } },
};
const pick = (input: Partial<Parameters<typeof chooseTransition>[1]>): string => chooseTransition(config, { place: 'normal', playerLevel: 20, enemyLevel: 10, ...input }, () => 2);

describe('transición de entrada al combate', () => {
  it('quien tiene su propia presentación entra siempre con ella', () => {
    const trainer = { trainerClass: 'X', showcase: 'tower' };
    expect([pick({ trainer }), pick({ trainer, enemyLevel: 90, place: 'cave' })]).toEqual(['showcase', 'showcase']);
  });

  it('depende del sitio y de quién tiene más nivel', () => {
    expect(pick({})).toBe('slice');
    expect(pick({ enemyLevel: 20 })).toBe('white_bars_fade');
    expect(pick({ place: 'water' })).toBe('wave');
    expect(transitionPlace({ dark: true, water: true, mapType: 'underground' })).toBe('flash');
    expect(transitionPlace({ dark: false, water: false, mapType: 'underwater' })).toBe('water');
    expect(transitionPlace({ dark: false, water: false, mapType: 'underground' })).toBe('cave');
  });

  it('los entrenadores con retrato, los equipos, los legendarios y las instalaciones tienen la suya', () => {
    expect(pick({ trainer: { trainerClass: 'YOUNGSTER' } })).toBe('pokeballs_trail');
    expect(pick({ trainer: { trainerClass: 'TEAM AQUA' } })).toBe('aqua');
    expect(pick({ trainer: { trainerClass: 'ELITE FOUR', mugshot: { color: 'purple', x: 0, y: 0, scale: 512 } } })).toBe('mugshot');
    expect(pick({ legendary: 'groudon' })).toBe('groudon');
    expect(pick({ legendary: 'latios' })).toBe('slice');
    expect(pick({ group: 'dome', trainer: { trainerClass: 'TEAM AQUA' } })).toBe('c');
    expect(pick({ group: 'hill', enemyLevel: 50 })).toBe('big_pokeball');
  });
});
