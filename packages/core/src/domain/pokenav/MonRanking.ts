import type { ConditionStat } from '../pokeblock/Pokeblock';
import type { PlayerState } from '../player/PlayerState';
import type { PokemonData } from '../pokemon/PokemonInstance';
import type { StorageLoc } from '../storage/PokemonStorage';

/** Un Pokémon de las listas del POKéNAV: dónde está y en qué puesto queda. */
export interface RankedMon {
  readonly mon: PokemonData;
  readonly loc: StorageLoc;
  /** Los empatados comparten puesto (ConvertConditionsToListRanks): 1, 2, 2, 4… */
  readonly rank: number;
}

/** El equipo y después las cajas, sin huevos, de mayor a menor; a igualdad, en ese mismo orden (InsertMonListItem). */
const ranked = (player: PlayerState, value: (mon: PokemonData) => number): RankedMon[] => {
  const party = player.data.party.map((mon, index) => ({ mon, loc: { area: 'party', index } as StorageLoc }));
  const boxes = player.data.boxes.flatMap((slots, box) => slots.map((mon, index) => ({ mon, loc: { area: 'box', box, index } as StorageLoc })));
  const list = [...party, ...boxes].filter((e): e is { mon: PokemonData; loc: StorageLoc } => !!e.mon && !e.mon.isEgg).sort((a, b) => value(b.mon) - value(a.mon));
  let rank = 1;
  return list.map((entry, i) => {
    const previous = list[i - 1];
    if (previous && value(previous.mon) !== value(entry.mon)) rank = i + 1;
    return { ...entry, rank };
  });
};

/** CONDICIÓN > BUSCAR. */
export const conditionRanking = (player: PlayerState, stat: ConditionStat): readonly RankedMon[] => ranked(player, (m) => m.condition?.[stat] ?? 0);
/** CINTAS: los que tienen alguna, de más a menos. */
export const ribbonRanking = (player: PlayerState): readonly RankedMon[] => ranked(player, (m) => m.ribbons?.length ?? 0).filter((e) => (e.mon.ribbons?.length ?? 0) > 0);
