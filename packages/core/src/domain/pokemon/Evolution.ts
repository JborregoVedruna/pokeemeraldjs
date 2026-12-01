import type { PokemonData } from './PokemonInstance';
import type { Evolution, EvolutionCondition, Species, SpeciesId } from './Species';
import type { TimeOfDay } from '../world/TimeOfDay';

/** Cuándo se comprueba la evolución (enum EvolutionMode de pokemon.h). */
export type EvolutionTrigger =
  | { readonly kind: 'level_up' }
  | { readonly kind: 'item'; readonly itemId: string }
  | { readonly kind: 'trade' }
  | { readonly kind: 'battle_end' };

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
}

const compare = (a: number, op: 'lt' | 'eq' | 'gt', b: number): boolean => (op === 'lt' ? a < b : op === 'eq' ? a === b : a > b);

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
      // La belleza llega con los concursos (FASE 20); hasta entonces es 0.
      return 0 >= c.value;
    case 'in_map_section':
      return ctx.mapSection === c.mapSection;
    case 'in_map':
      return ctx.mapId === c.mapId;
    case 'species_in_party':
      return ctx.party.some((p) => p.speciesId === c.speciesId);
    case 'bag_item_count':
      return ctx.bagCount(c.itemId) >= c.count;
    case 'other':
      return false;
  }
};

const conditionsMet = (mon: PokemonData, evo: Evolution, ctx: EvolutionContext): boolean =>
  (evo.conditions ?? []).every((c) => meetsCondition(mon, c, ctx));

/**
 * Especie en la que evoluciona ahora (GetEvolutionTargetSpecies), o null.
 * Un objeto equipado que lo impide (Piedra Eterna) bloquea todo salvo las piedras.
 */
export const evolutionTarget = (mon: PokemonData, species: Species, trigger: EvolutionTrigger, ctx: EvolutionContext): SpeciesId | null => {
  if (trigger.kind !== 'item' && mon.heldItemId && ctx.holdEffect(mon.heldItemId) === 'prevent_evolve') return null;
  for (const evo of species.evolutions) {
    const m = evo.method;
    const matches =
      (trigger.kind === 'level_up' && m.kind === 'level' && mon.level >= m.level) ||
      (trigger.kind === 'item' && m.kind === 'item' && m.itemId === trigger.itemId) ||
      (trigger.kind === 'trade' && m.kind === 'trade') ||
      (trigger.kind === 'battle_end' && m.kind === 'battle_end');
    if (matches && conditionsMet(mon, evo, ctx)) return evo.into;
  }
  return null;
};

/** Especie extra que aparece al evolucionar en `into` (EVO_SPLIT_FROM_EVO: Nincada → Shedinja). */
export const splitEvolution = (mon: PokemonData, species: Species, into: SpeciesId, ctx: EvolutionContext): Evolution | null =>
  species.evolutions.find((e) => e.method.kind === 'split' && e.method.from === into && conditionsMet(mon, e, ctx)) ?? null;
