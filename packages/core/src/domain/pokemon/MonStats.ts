import { calculateStats } from '../mechanics/StatCalculator';
import { trainedIvs } from './HyperTraining';
import { statNature, type PokemonData } from './PokemonInstance';
import type { Species } from './Species';
import { STAT_NAMES, type StatBlock } from './Stats';

const MAX_FRIENDSHIP = 255;

/** CalculateMonStats: las estadísticas de un Pokémon de esa especie (con `stats.friendshipBoost`, hasta un 10 % más por amistad). */
export const monStats = (species: Species, mon: Pick<PokemonData, 'ivs' | 'hyperTrained' | 'evs' | 'level' | 'nature' | 'mintNature' | 'friendship'>): StatBlock => {
  const stats = calculateStats(species.baseStats, trainedIvs(mon), mon.evs, mon.level, statNature(mon), species.id === 'shedinja' || !!species.singleHp);
  if (!species.friendshipBoost) return stats;
  return Object.fromEntries(STAT_NAMES.map((s) => [s, s === 'hp' ? stats.hp : stats[s] + Math.floor((stats[s] * 10 * mon.friendship) / (MAX_FRIENDSHIP * 100))])) as unknown as StatBlock;
};
