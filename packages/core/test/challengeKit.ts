import type { ChallengeData, ChallengeSet, ChallengeTrainer } from '../src';

/** Las especies de los equipos de prueba, con un objeto distinto cada uno. */
const TEAMS: readonly (readonly [species: string, item?: string])[] = [['bulbasaur', 'leftovers'], ['charmander', 'choice_band'], ['squirtle', 'focus_sash'], ['pikachu', 'light_ball'], ['geodude', 'hard_stone'], ['gastly', 'spell_tag'], ['magikarp', 'mystic_water'], ['snorlax', 'quick_claw'], ['poochyena', 'black_glasses'], ['zigzagoon', 'silk_scarf'], ['ditto'], ['raichu', 'magnet'], ['torchic', 'charcoal'], ['slugma', 'heat_rock']];
const set = ([species, item]: readonly [string, string?]): ChallengeSet => ({ species, moves: ['tackle', 'rest'], evs: { hp: 255 }, nature: 'hardy', ...(item ? { item } : {}) });
const SETS = [null, ...TEAMS.map(set)];
const ALL = SETS.map((_, i) => i).slice(1);

/** Los rivales: 315, para que estén también los aliados (300-304) y los jefes (305-314). */
const trainer = (i: number): ChallengeTrainer => ({ trainerClass: `CLASS ${i % 4}`, classNumber: i % 4, name: `N${i}`, gender: 'male', sprite: `t${i}.png`, object: 1000 + i, lines: [`Hi ${i}`, `Win ${i}`, i === 5 ? '' : `Lose ${i}`], sets: ALL });

/** Unos retos en miniatura, con las mismas tablas que los de verdad. */
export const CHALLENGE_DATA: ChallengeData = {
  trainers: Array.from({ length: 315 }, (_, i) => trainer(i)), sets: SETS, hallSets: SETS, regular: 300,
  rounds: [{ trainers: [0, 50], last: [50, 60] }, { trainers: [100, 150], last: [150, 160] }],
  spareItems: ['potion', 'oran_berry'], music: 'seq_x', brainMusic: 'seq_y', allyBack: ['a.png', 'b.png'], typeNames: [['normal', 'NORMAL'], ['fire', 'FIRE'], ['water', 'WATER']],
  castleItems: [{ item: 'potion', price: 5, rank: 1 }, { item: 'leftovers', price: 90, rank: 2 }], castleBerries: [{ item: 'oran_berry', price: 2, rank: 1 }],
  factory: {
    swaps: [2, 4], rentals50: [{ trainers: 100, sets: [1, 10], iv: 0, better: true }, { trainers: 120, sets: [5, 14], iv: 4, better: false }],
    rentals100: [{ trainers: 100, sets: [1, 14], iv: 8, better: true }], rivals100: [{ trainers: 100, sets: [1, 14], iv: 12, better: false }],
  },
  hall: {
    cells: ['normal', 'fire', 'water'], ivs: [8, 10, 12], ranks: Array.from({ length: 10 }, () => [1, 14] as const), matron: [[1, 3], [3, 6], [6, 9], [9, 12], [12, 14]],
    cellClasses: [[1, 1, 1, 1], [2, 2, 2, 2], [3, 3, 3, 3]], rankClasses: Array.from({ length: 10 }, () => [0, 1, 2, 3, 0, 1, 2, 3]), classes: Array.from({ length: 40 }, (_, i) => i % 4),
    types: TEAMS.map(([species]) => [['charmander', 'torchic', 'slugma'].includes(species) ? 'fire' : ['squirtle', 'magikarp'].includes(species) ? 'water' : 'normal']),
    prizes: [[10, 1], [30, 3]],
  },
  arcade: {
    thresholds: [18, 12, 6, 3], odds: [[100, 0, 0, 0], [0, 100, 0, 0], [0, 0, 100, 0], [0, 0, 0, 100], [25, 25, 25, 25]], streaks: [127, 127, 127, 127, 127, 127, 0], rounds: Array.from({ length: 32 }, () => 127), delays: [16, 12, 8, 6, 4],
    berries: [['oran_berry'], ['sitrus_berry'], ['lum_berry']], items: [['potion'], ['leftovers'], ['focus_sash']],
  },
};
