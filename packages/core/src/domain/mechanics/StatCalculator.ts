import type { Nature } from '../pokemon/Nature';
import { natureEffect } from '../pokemon/Nature';
import type { BaseStats, EffortValues, IndividualValues, NonHpStat, StatBlock } from '../pokemon/Stats';
import { STAT_NAMES } from '../pokemon/Stats';

/**
 * Fórmula de stats a partir de la 3.ª generación:
 *   PS    = ⌊(2·B + IV + ⌊EV/4⌋)·N/100⌋ + N + 10
 *   Resto = ⌊(⌊(2·B + IV + ⌊EV/4⌋)·N/100⌋ + 5) · naturaleza⌋
 * La naturaleza se aplica en enteros (×110/100 o ×90/100).
 */
export const calculateStats = (
  base: BaseStats,
  ivs: IndividualValues,
  evs: EffortValues,
  level: number,
  nature: Nature,
  /** Especies con PS fijos a 1 (Shedinja). */
  fixedHp = false,
): StatBlock => {
  const { increased, decreased } = natureEffect(nature);
  const core = (stat: keyof StatBlock): number =>
    Math.floor(((2 * base[stat] + ivs[stat] + Math.floor(evs[stat] / 4)) * level) / 100);
  const other = (stat: NonHpStat): number => {
    const value = core(stat) + 5;
    if (stat === increased) return Math.floor((value * 110) / 100);
    if (stat === decreased) return Math.floor((value * 90) / 100);
    return value;
  };
  const result = {} as Record<keyof StatBlock, number>;
  for (const stat of STAT_NAMES) {
    result[stat] = stat === 'hp' ? (fixedHp ? 1 : core('hp') + level + 10) : other(stat);
  }
  return result;
};
