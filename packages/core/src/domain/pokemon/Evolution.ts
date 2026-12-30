import type { PokemonData } from './PokemonInstance';
import type { Evolution, EvolutionCondition, Species, SpeciesId } from './Species';
import type { TimeOfDay } from '../world/TimeOfDay';

/** Cuándo se comprueba la evolución (enum EvolutionMode de pokemon.h). */
export type EvolutionTrigger =
  | { readonly kind: 'level_up'; readonly inBattle?: boolean }
  | { readonly kind: 'item'; readonly itemId: string }
  | { readonly kind: 'trade' }
  | { readonly kind: 'battle_end' }
  | { readonly kind: 'spin'; readonly spin: string }
  | { readonly kind: 'script'; readonly trigger: string };

/** Lo que las condiciones necesitan saber del mundo. */
export interface EvolutionContext {
  readonly timeOfDay: TimeOfDay;
  readonly region: string;
  readonly mapSection: string | null;
  readonly mapId: string | null;
  readonly party: readonly PokemonData[];
  readonly bagCount: (itemId: string) => number;
  /** Tipo de un movimiento (IF_KNOWS_MOVE_TYPE). */
  readonly moveType: (moveId: string) => string | undefined;
  /** Efecto del objeto equipado (HOLD_EFFECT_*): "prevent_evolve" = Piedra Eterna. */
  readonly holdEffect: (itemId: string) => string | undefined;
  /** P_KADABRA_EVERSTONE: a quién no le hace nada la Piedra Eterna. */
  readonly ignoresEverstone?: (speciesId: string) => boolean;
  readonly speciesTypes?: (speciesId: string) => readonly string[];
  /** WEATHER_* del mapa, en minúsculas. */
  readonly weather?: string;
  /** Pasos desde que cambió el primero del equipo (gFollowerSteps). */
  readonly leaderSteps?: number;
  /** Críticos de ese Pokémon en el combate que acaba de terminar. */
  readonly criticalHits?: (uid: string) => number;
}

/** Compara dos números como pide la condición de la evolución. */
const compare = (a: number, op: 'lt' | 'eq' | 'gt', b: number): boolean => (op === 'lt' ? a < b : op === 'eq' ? a === b : a > b);

/** IF_WEATHER: los tiempos del mapa que valen por lluvia y por niebla. */
const MAP_WEATHER: Readonly<Record<string, readonly string[]>> = { rain: ['rain', 'rain_thunderstorm', 'downpour'], fog: ['fog_diagonal', 'fog_horizontal'] };
/** IF_AMPED_NATURE; las otras son las de IF_LOW_KEY_NATURE. */
const AMPED_NATURES: ReadonlySet<string> = new Set(['hardy', 'brave', 'adamant', 'naughty', 'docile', 'impish', 'lax', 'hasty', 'jolly', 'naive', 'rash', 'sassy', 'quirky']);

/** DoesMonMeetAdditionalConditions de pokemon.c. */
export const meetsCondition = (mon: PokemonData, c: EvolutionCondition, ctx: EvolutionContext): boolean => {
  switch (c.kind) {
    case 'min_friendship':
      return mon.friendship >= c.value;
    case 'hold_item':
      return mon.heldItemId === c.itemId;
    case 'knows_move':
      return mon.moves.some((m) => m.moveId === c.moveId);
    case 'knows_move_type':
      return mon.moves.some((m) => ctx.moveType(m.moveId) === c.type);
    case 'time':
      return (ctx.timeOfDay === c.time) !== !!c.not;
    case 'region':
      return (ctx.region === c.region) !== !!c.not;
    case 'gender':
      return mon.gender === c.gender;
    case 'personality': {
      const p = mon.personality >>> 0;
      const value = c.part === 'upper_mod10' ? (p >>> 16) % 10 : p % 100;
      return compare(value, c.op, c.value);
    }
    case 'attack_vs_defense':
      return compare(mon.stats.attack, c.op, mon.stats.defense);
    case 'min_beauty':
      return (mon.condition?.beauty ?? 0) >= c.value;
    case 'in_map_section':
      return ctx.mapSection === c.mapSection;
    case 'in_map':
      return ctx.mapId === c.mapId;
    case 'species_in_party':
      return ctx.party.some((p) => p.speciesId === c.speciesId);
    case 'bag_item_count':
      return ctx.bagCount(c.itemId) >= c.count;
    case 'type_in_party':
      return ctx.party.some((p) => ctx.speciesTypes?.(String(p.speciesId)).includes(c.type));
    case 'map_weather':
      return (MAP_WEATHER[c.weather] ?? []).includes(ctx.weather ?? '');
    case 'nature':
      return AMPED_NATURES.has(mon.nature) === (c.mood === 'amped');
    case 'missing_hp':
      return mon.currentHp > 0 && mon.stats.hp - mon.currentHp >= c.value;
    case 'overworld_steps':
      return ctx.leaderSteps !== undefined && ctx.party.find((p) => !p.isEgg && p.currentHp > 0)?.uid === mon.uid && ctx.leaderSteps >= c.count;
    case 'critical_hits':
      return (ctx.criticalHits?.(String(mon.uid)) ?? 0) >= c.count;
    case 'recoil_damage':
      return (mon.evolutionTracker ?? 0) >= c.value;
    case 'used_move':
    case 'defeat_with_item':
      return (mon.evolutionTracker ?? 0) >= c.count;
    case 'other':
      return false;
  }
};

/** ¿Cumple todas las condiciones de esa evolución? (DoesMonMeetAdditionalConditions). */
const conditionsMet = (mon: PokemonData, evo: Evolution, ctx: EvolutionContext): boolean =>
  (evo.conditions ?? []).every((c) => meetsCondition(mon, c, ctx));

/**
 * Especie en la que evoluciona ahora (GetEvolutionTargetSpecies), o null.
 * Un objeto equipado que lo impide (Piedra Eterna) bloquea todo salvo las piedras.
 */
export const evolutionTarget = (mon: PokemonData, species: Species, trigger: EvolutionTrigger, ctx: EvolutionContext): SpeciesId | null => {
  if (trigger.kind !== 'item' && mon.heldItemId && !ctx.ignoresEverstone?.(String(mon.speciesId)) && ctx.holdEffect(mon.heldItemId) === 'prevent_evolve') return null;
  for (const evo of species.evolutions) {
    const m = evo.method;
    const matches =
      (trigger.kind === 'level_up' && m.kind === 'level' && mon.level >= m.level) ||
      (trigger.kind === 'level_up' && trigger.inBattle === true && m.kind === 'battle_level' && mon.level >= m.level) ||
      (trigger.kind === 'item' && m.kind === 'item' && m.itemId === trigger.itemId) ||
      (trigger.kind === 'trade' && m.kind === 'trade') ||
      (trigger.kind === 'spin' && m.kind === 'spin' && m.spin === trigger.spin) ||
      (trigger.kind === 'script' && m.kind === 'script' && m.trigger === trigger.trigger) ||
      (trigger.kind === 'battle_end' && m.kind === 'battle_end');
    if (matches && conditionsMet(mon, evo, ctx)) return evo.into;
  }
  return null;
};

/** Lo que gasta la evolución en `into`: el objeto que lleva (IF_HOLD_ITEM) y los de la mochila (IF_BAG_ITEM_COUNT). */
export const evolutionCost = (mon: PokemonData, species: Species, into: SpeciesId, ctx: EvolutionContext): { readonly held: boolean; readonly bag: { readonly itemId: string; readonly count: number } | null } => {
  const evo = species.evolutions.find((e) => e.method.kind !== 'split' && e.into === into && conditionsMet(mon, e, ctx));
  const bag = evo?.conditions?.find((c) => c.kind === 'bag_item_count');
  return { held: evo?.conditions?.some((c) => c.kind === 'hold_item') ?? false, bag: bag?.kind === 'bag_item_count' ? { itemId: bag.itemId, count: bag.count } : null };
};

/** Especie extra que aparece al evolucionar en `into` (EVO_SPLIT_FROM_EVO: Nincada → Shedinja). */
export const splitEvolution = (mon: PokemonData, species: Species, into: SpeciesId, ctx: EvolutionContext): Evolution | null =>
  species.evolutions.find((e) => e.method.kind === 'split' && e.method.from === into && conditionsMet(mon, e, ctx)) ?? null;
