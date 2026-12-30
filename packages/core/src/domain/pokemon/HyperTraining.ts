import type { PokemonData } from './PokemonInstance';
import { MAX_IV, type IndividualValues, type StatName } from './Stats';

/** Los IV que cuentan para las estadísticas: los suyos o, en lo que tenga entrenado al extremo, el máximo (MON_DATA_HYPER_TRAINED_*). */
export const trainedIvs = (mon: Pick<PokemonData, 'ivs' | 'hyperTrained'>): IndividualValues =>
  (mon.hyperTrained ?? []).reduce<IndividualValues>((ivs, stat) => ({ ...ivs, [stat]: MAX_IV }), mon.ivs);

/** CanHyperTrain: si le falta algo para llegar al máximo y aún no lo tiene entrenado. */
export const canHyperTrain = (mon: Pick<PokemonData, 'ivs' | 'hyperTrained'>, stat: StatName): boolean =>
  !(mon.hyperTrained ?? []).includes(stat) && mon.ivs[stat] < MAX_IV;

/** HyperTrain: esa característica cuenta desde ahora como si tuviera el IV máximo; los IV de verdad, que son los que heredan sus crías, no cambian. */
export const hyperTrain = <T extends Pick<PokemonData, 'hyperTrained'>>(mon: T, stat: StatName): T => ({ ...mon, hyperTrained: [...new Set([...(mon.hyperTrained ?? []), stat])] });
