import { feature } from '../config/Features';
import type { GameConfig } from '../config/GameConfig';
import type { Item, ItemId } from '../items/Item';
import type { Species, SpeciesId } from '../pokemon/Species';
import type { RandomSource } from '../services/RandomSource';
import type { Trainer, TrainerPokemonTemplate } from './Trainer';

/** De qué grupo se saca el equipo de un entrenador (Party Size, Pool Rules… de trainers.party). */
export interface TrainerPool {
  /** Cuántos salen. */
  readonly size: number;
  readonly rules?: 'basic' | 'doubles' | 'weather_singles' | 'weather_doubles' | 'support_doubles';
  /** Cómo se eligen: por sus papeles o por su orden. */
  readonly pick?: 'default' | 'lowest';
  /** Quitar antes los que no llevan ninguna etiqueta del primero que salga. */
  readonly prune?: 'random_tag';
}
/** Papeles de cada uno del grupo (Tags). */
export type PoolTag = 'lead' | 'ace' | 'weather_setter' | 'weather_abuser' | 'support' | 'tag6' | 'tag7' | 'tag8';

/** Los que no cuentan para no repetir objeto (poolItemClauseExclusions). */
const COMMON_ITEMS: ReadonlySet<string> = new Set(['oran_berry', 'sitrus_berry']);
/** Cuántos de cada papel y cuáles no pueden faltar (gPoolRulesetsList). */
const RULES: Readonly<Record<NonNullable<TrainerPool['rules']>, { readonly max: Partial<Record<PoolTag, number>>; readonly required?: readonly PoolTag[] }>> = {
  basic: { max: { lead: 1, ace: 1 } },
  doubles: { max: { lead: 2, ace: 2 } },
  weather_singles: { max: { lead: 1, ace: 1, weather_setter: 1 }, required: ['weather_setter', 'weather_abuser'] },
  weather_doubles: { max: { lead: 2, ace: 2, weather_setter: 1 }, required: ['weather_setter', 'weather_abuser'] },
  support_doubles: { max: { lead: 2, ace: 2, support: 1 }, required: ['support'] },
};

export interface PoolContext {
  readonly config: GameConfig;
  readonly playerId: number;
  readonly species: ReadonlyMap<SpeciesId, Species>;
  readonly items: ReadonlyMap<ItemId, Item>;
  readonly double: boolean;
  readonly random: Pick<RandomSource, 'nextInt'>;
}

/** Un azar que con la misma semilla da siempre lo mismo (mulberry32). */
const seeded = (seed: number): Pick<RandomSource, 'nextInt'> => {
  let state = seed >>> 0;
  return {
    nextInt: (n) => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
    },
  };
};
/** Un número fijo a partir de un texto, para que cada entrenador saque siempre el mismo equipo. */
const hash = (text: string): number => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/** DoTrainerPartyPool: los que salen esta vez; si las reglas dejan el grupo sin bastantes, los primeros de la lista. */
export const pickParty = (trainer: Trainer, ctx: PoolContext): readonly TrainerPokemonTemplate[] => {
  const { config } = ctx;
  const pool: TrainerPool = trainer.pool ?? { size: trainer.party.length };
  const same = feature(config, 'pools.sameEachTime');
  const random = same ? seeded((feature(config, 'pools.fixedSeed') ? feature(config, 'pools.seed') : ctx.playerId) ^ hash(String(trainer.id))) : ctx.random;
  // RandomizePoolIndices: se barajan.
  let left = [...trainer.party];
  for (let i = left.length - 1; i > 0; i--) {
    const j = random.nextInt(i + 1);
    [left[i], left[j]] = [left[j]!, left[i]!];
  }
  if (pool.prune === 'random_tag') {
    const tags = left[0]?.tags ?? [];
    left = left.filter((m) => m.tags?.some((t) => tags.includes(t)));
  }
  const rules = RULES[pool.rules ?? 'basic'];
  const max: Partial<Record<PoolTag, number>> = { ...(trainer.pool ? rules.max : {}) };
  const required = new Set(trainer.pool ? rules.required ?? [] : []);
  const has = (m: TrainerPokemonTemplate, tag: PoolTag): boolean => m.tags?.includes(tag) === true;
  /** De esos, el primero con un papel que aún falta o, si no lo hay, el primero. */
  const best = (list: readonly TrainerPokemonTemplate[]): TrainerPokemonTemplate | undefined => list.find((m) => m.tags?.some((t) => required.has(t))) ?? list[0];
  const dex = (m: TrainerPokemonTemplate): number | undefined => ctx.species.get(m.speciesId)?.nationalDex;
  const holds = (m: TrainerPokemonTemplate): string | undefined => (m.heldItemId ? ctx.items.get(m.heldItemId)?.holdEffect : undefined);
  const exhausted = (m: TrainerPokemonTemplate): boolean => m.tags?.some((t) => max[t] === 0) === true;
  /** ¿No puede ir en el mismo equipo que ese? (las cláusulas de `pools.*`) */
  const clashes = (m: TrainerPokemonTemplate, with_: TrainerPokemonTemplate): boolean => {
    if (feature(config, 'pools.speciesClause') && (m.speciesId === with_.speciesId || (!feature(config, 'pools.formsAreDifferent') && dex(m) === dex(with_)))) return true;
    const common = feature(config, 'pools.itemExceptions') && COMMON_ITEMS.has(String(with_.heldItemId));
    if (feature(config, 'pools.itemClause') && with_.heldItemId && m.heldItemId === with_.heldItemId && !common) return true;
    const both = (effect: string): boolean => holds(m) === effect && holds(with_) === effect;
    return (feature(config, 'pools.megaStoneClause') && both('mega_stone')) || (feature(config, 'pools.zCrystalClause') && both('z_crystal'));
  };
  const out: TrainerPokemonTemplate[] = [];
  for (let i = 0; i < pool.size; i++) {
    const first = i === 0 || (i === 1 && ctx.double);
    const last = i === pool.size - 1 || (i === pool.size - 2 && ctx.double);
    const chosen = pool.pick === 'lowest' ? trainer.party.find((m) => left.includes(m))
      : (first ? best(left.filter((m) => has(m, 'lead'))) : undefined)
        ?? (last ? best(left.filter((m) => has(m, 'ace'))) : undefined)
        ?? best(left.filter((m) => !has(m, 'lead') && !has(m, 'ace')));
    if (!chosen) return trainer.party.slice(0, pool.size);
    out.push(chosen);
    for (const t of chosen.tags ?? []) {
      required.delete(t);
      const n = max[t];
      if (n) max[t] = n - 1;
    }
    left = left.filter((m) => m !== chosen && !exhausted(m) && !clashes(m, chosen));
  }
  return out;
};

/** GetTrainerDifficultyLevel: el equipo para ese nivel de dificultad (0 fácil, 1 normal, 2 difícil), si lo tiene; si no, el normal. */
export const trainerAt = (trainer: Trainer, difficulty: number, enabled: boolean): Trainer => {
  const other = enabled ? trainer.difficulties?.[difficulty === 0 ? 'easy' : difficulty === 2 ? 'hard' : 'normal'] : undefined;
  return other ? { ...trainer, ...other } : trainer;
};
