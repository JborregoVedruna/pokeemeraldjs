import type { BaseStats, BattleCatalog, EvolutionCondition, EvolutionLine } from '@pokejs/core';
import { text as tr } from '@pokejs/core';

/** Lo de la Pokédex al estilo HGSS que no dibuja nada (así se puede probar sin Phaser). */

// ---------------------------------------------------------------- barras de estadísticas

const rgb5 = (r: number, g: number, b: number): number => [r, g, b].reduce((n, v) => (n << 8) | (v << 3) | (v >> 2), 0);
/** Colores de las barras, de peor a mejor (sStatBarPalette). */
export const STAT_BAR_COLORS = {
  worst: { fill: rgb5(25, 4, 2), shadow: rgb5(27, 15, 13) },
  bad: { fill: rgb5(25, 17, 2), shadow: rgb5(27, 22, 13) },
  average: { fill: rgb5(25, 22, 2), shadow: rgb5(27, 26, 13) },
  good: { fill: rgb5(22, 25, 2), shadow: rgb5(26, 27, 13) },
  veryGood: { fill: rgb5(11, 25, 2), shadow: rgb5(19, 27, 13) },
  best: { fill: rgb5(2, 25, 25), shadow: rgb5(13, 27, 27) },
} as const;
export type StatBarColor = keyof typeof STAT_BAR_COLORS;

/** CreateStatBars: el ancho y el color de cada barra (PS, Ataque, Defensa, At. Esp., Def. Esp. y Velocidad). */
export const statBars = (stats: BaseStats): readonly { readonly width: number; readonly color: StatBarColor }[] =>
  [stats.hp, stats.attack, stats.defense, stats.spAttack, stats.spDefense, stats.speed].map((value) => {
    const third = Math.floor(value / 3);
    const raw = value <= 100 ? third - (third >= 33 ? 1 : 0) : 33 + Math.floor((value - 100) / 14);
    const width = Math.max(3, Math.min(39, raw));
    const color = width <= 5 ? 'worst' : width <= 15 ? 'bad' : width <= 25 ? 'average' : width <= 31 ? 'good' : width <= 37 ? 'veryGood' : 'best';
    return { width, color };
  });

// ---------------------------------------------------------------- estadísticas

/** Un texto de pokedex_plus_hgss.c. */
export const hgssText = (key: string, vars: Readonly<Record<string, string | number>> = {}): string => tr(`pokedex_plus_hgss.sText_${key}`, vars);

/** El texto de la proporción de hembras (PrintStatsScreen_NameGender). */
export const genderText = (ratio: number): string => {
  const key = ({ 0: '0', 31: '12_5', 63: '25', 127: '50', 191: '75', 223: '87_5', 254: '100' } as Readonly<Record<number, string>>)[ratio];
  return key ? hgssText(`Stats_Gender_${key}`) : tr('gText_ThreeDashes');
};

/** Lo difícil que es capturarlo. */
export const catchText = (rate: number): string =>
  hgssText(`Stats_CatchRate_${rate <= 10 ? 'Legend' : rate <= 70 ? 'VeryHard' : rate <= 100 ? 'Difficult' : rate <= 150 ? 'Medium' : rate <= 200 ? 'Relaxed' : 'Easy'}`);

/** La amistad con la que empieza: una cara, o el número si no es de las habituales. */
export const friendshipText = (value: number): string => {
  const face = ({ 35: 'BigAnger', 70: 'Neutral', 90: 'Happy', 100: 'Happy', 140: 'BigSmile' } as Readonly<Record<number, string>>)[value];
  return face ? hgssText(`Stats_Friendship_${face}`) : String(value);
};

/** Lo que tarda en salir del huevo, y dónde empieza a escribirse. */
export const hatchText = (cycles: number, groups: readonly string[]): { readonly text: string; readonly x: number } => {
  if (groups.includes('no_eggs_discovered')) return { text: tr('gText_ThreeDashes'), x: 78 };
  const [key, x] = cycles <= 10 ? (['VeryFast', 76] as const) : cycles <= 20 ? (['Fast', 85] as const) : cycles <= 30 ? (['Normal', 76] as const) : (['Slow', 67] as const);
  return { text: hgssText(`Stats_EggCycles_${key}`), x };
};

/** Los grupos huevo ("MONSTER/DRAGON"). */
export const eggGroupsText = (groups: readonly string[]): string => {
  const [first, second] = groups.map((g) => hgssText(`Stats_eggGroup_${g.toUpperCase()}`));
  return second ? hgssText('Stats_eggGroup_Groups', { STR_VAR_1: first ?? '', STR_VAR_2: second }) : first ?? hgssText('Stats_eggGroup_UNKNOWN');
};

// ---------------------------------------------------------------- evoluciones

/** De dónde salen los nombres de lo que pide una evolución. */
export interface EvolutionNames {
  readonly catalog: Pick<BattleCatalog, 'species' | 'moves' | 'items'>;
  /** El nombre de una zona o de un mapa ("MAPSEC_NEW_MAUVILLE", "MAP_PETALBURG_WOODS"). */
  readonly place: (id: string) => string;
}

/** Un trozo de PrintEvolutionTargetSpeciesAndMethod: el `n`-ésimo texto de uno de sus casos. */
const evo = (key: string, n = 0): string => tr(`pokedex_plus_hgss.evo.${key}.${n}`);

/** Lo que pide una condición. `sweets`: cada objeto da una forma distinta, y no se dice cuál. */
const conditionText = (c: EvolutionCondition, names: EvolutionNames, sweets: boolean): string => {
  const { species, moves, items } = names.catalog;
  const speciesName = (id: string): string => species.get(id)?.name ?? id;
  const moveName = (id: string): string => moves.get(id)?.name ?? id;
  const itemName = (id: string): string => items.get(id)?.name ?? id;
  switch (c.kind) {
    case 'gender': return evo(`if_gender.mon_${c.gender}`);
    case 'min_friendship': return evo('if_min_friendship');
    case 'attack_vs_defense': return evo(`if_atk_${c.op}_def`);
    case 'time': return evo(`if_${c.not ? 'not_' : ''}time.time_${c.time}`);
    case 'hold_item': return evo('if_hold_item') + (sweets ? evo('if_hold_item', 1) : itemName(c.itemId));
    case 'personality': {
      const [modulo, scale] = c.part === 'upper_mod10' ? ([10, 10] as const) : ([100, 1] as const);
      const chance = c.op === 'gt' ? modulo - 1 - c.value : c.op === 'eq' ? 1 : c.value;
      return evo(c.part === 'upper_mod10' ? `if_pid_upper_modulo_10_${c.op}` : `if_pid_modulo_100_${c.op}`) + chance * scale;
    }
    case 'min_beauty': return evo('if_min_beauty');
    case 'species_in_party': return speciesName(c.speciesId) + evo('if_species_in_party');
    case 'in_map_section': return evo('if_in_mapsec') + names.place(c.mapSection);
    case 'in_map': return evo('if_in_map') + names.place(c.mapId);
    case 'knows_move': return evo('if_knows_move') + moveName(c.moveId);
    case 'knows_move_type': return tr(`gTypesInfo_${c.type.toUpperCase()}`) + evo('if_knows_move_type');
    case 'type_in_party': return tr(`gTypesInfo_${c.type.toUpperCase()}`) + evo('if_type_in_party');
    case 'map_weather': return evo('if_weather') + c.weather;
    case 'region': return evo('if_region', c.not ? 1 : 0) + evo(`if_region.${c.region.toLowerCase()}`);
    case 'nature': return evo(`if_${c.mood}_nature`);
    case 'recoil_damage': return evo('if_recoil_damage_ge') + c.value + evo('if_recoil_damage_ge', 1);
    case 'missing_hp': return c.value + evo('if_current_damage_ge');
    case 'critical_hits': return c.count + evo('if_critical_hits_ge');
    case 'used_move': return evo('if_used_move_x_times') + moveName(c.moveId) + evo('if_used_move_x_times', 1) + c.count + evo('if_used_move_x_times', 2);
    case 'defeat_with_item': return evo('if_defeat_x_with_items') + c.count + evo('if_defeat_x_with_items', 1) + speciesName(c.speciesId) + evo('if_defeat_x_with_items', 2) + itemName(c.itemId);
    case 'overworld_steps': return evo('if_min_overworld_steps') + c.count + evo('if_min_overworld_steps', 1);
    case 'bag_item_count': return c.count + evo('if_bag_item_count') + itemName(c.itemId) + evo('if_bag_item_count', 1);
    case 'other': {
      const partner = /IF_TRADE_PARTNER_SPECIES,\s*SPECIES_(\w+)/.exec(c.raw)?.[1]?.toLowerCase();
      return partner ? evo('if_trade_partner_species') + speciesName(partner) : evo('evo_none');
    }
  }
};

/** Cómo evoluciona (PrintEvolutionTargetSpeciesAndMethod), con su punto final. */
export const evolutionText = ({ from, evolution }: Pick<EvolutionLine, 'from' | 'evolution'>, names: EvolutionNames): string => {
  const { method, conditions = [] } = evolution;
  const level = (n: number): string => evo('evo_level') + (n > 1 ? n : '');
  const how = ((): string => {
    switch (method.kind) {
      case 'level': return level(method.level);
      case 'battle_level': return level(method.level) + evo('evo_level_battle_only', 1);
      case 'item': return tr('pokedex_plus_hgss.evo.evo_item.0', { STR_VAR_2: names.catalog.items.get(method.itemId)?.name ?? method.itemId });
      case 'trade': return evo('evo_trade');
      case 'battle_end': return evo('evo_battle_end');
      case 'split': return evo('evo_split_from_evo') + (names.catalog.species.get(method.from)?.name ?? method.from);
      case 'spin': return evo('evo_spin') + evo('evo_spin', Math.max(1, ['cw_short', 'cw_long', 'ccw_short', 'ccw_long', 'either'].indexOf(method.spin) + 1));
      default: return evo('evo_none');
    }
  })();
  const itemOf = (e: typeof evolution): string => e.conditions?.flatMap((c) => (c.kind === 'hold_item' ? [c.itemId] : []))[0] ?? '';
  const sweets = new Set(from.evolutions.map(itemOf)).size > 3;
  return `${[how, ...conditions.map((c) => conditionText(c, names, sweets))].join(', ')}.`;
};
