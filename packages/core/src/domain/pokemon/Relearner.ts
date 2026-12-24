import { feature, featureOn } from '../config/Features';
import type { GameConfig } from '../config/GameConfig';
import type { Item, ItemId } from '../items/Item';
import type { MoveId } from './Move';
import type { PlayerState } from '../player/PlayerState';
import type { PokemonData } from './PokemonInstance';
import type { Species, SpeciesId } from './Species';

/** Los tipos de movimientos que se pueden recordar, por orden (MOVE_RELEARNER_*). */
export const RELEARN_KINDS = ['level', 'egg', 'machine', 'tutor'] as const;
export type RelearnKind = (typeof RELEARN_KINDS)[number];
/** El texto de cada uno, para "¿Qué … enseñar a X?". */
export const RELEARN_TEXTS: Readonly<Record<RelearnKind | 'any', string>> = {
  level: 'MoveRelearner_Text_LevelUpMoveLWR', egg: 'MoveRelearner_Text_EggMoveLWR', machine: 'MoveRelearner_Text_TMMoveLWR', tutor: 'MoveRelearner_Text_TutorMoveLWR',
  any: 'MoveRelearner_Text_MoveLWR',
};

/** Los que se pueden recordar en la ficha en este juego (sRelearnTypes[].isActive). */
export const activeRelearnKinds = (config: GameConfig, player: PlayerState): readonly RelearnKind[] => {
  const all = feature(config, 'relearner.all');
  return RELEARN_KINDS.filter((kind) => kind === 'level' || all
    || (kind === 'egg' && featureOn(config, 'relearner.eggFlag', player))
    || (kind === 'machine' && feature(config, 'relearner.machines'))
    || (kind === 'tutor' && featureOn(config, 'relearner.tutorFlag', player)));
};
/** ¿Hay en este juego algo más que recordar que los de subir de nivel? (GameHasDifferentRelearners) */
export const hasRelearnKinds = (config: GameConfig): boolean =>
  feature(config, 'relearner.all') || feature(config, 'relearner.machines') || feature(config, 'relearner.eggFlag') !== null || feature(config, 'relearner.tutorFlag') !== null;

export interface RelearnContext {
  readonly config: GameConfig;
  readonly player: PlayerState;
  readonly species: ReadonlyMap<SpeciesId, Species>;
  readonly items: ReadonlyMap<ItemId, Item>;
  /** Lo abre un personaje: entonces valen todas las MT, sin mirar la mochila. */
  readonly script: boolean;
}

/** La especie de la que evoluciona (GetSpeciesPreEvolution). */
export const preEvolutionOf = (species: ReadonlyMap<SpeciesId, Species>, id: SpeciesId): Species | undefined =>
  [...species.values()].find((s) => s.evolutions.some((e) => e.into === id));

/** La línea evolutiva hacia atrás, empezando por la propia especie. */
const lineage = (species: ReadonlyMap<SpeciesId, Species>, id: SpeciesId): Species[] => {
  const out: Species[] = [];
  for (let s = species.get(id); s && !out.includes(s); s = preEvolutionOf(species, s.id)) out.push(s);
  return out;
};

/** Los movimientos de ese tipo que puede recordar y no sabe, sin repetir (GetRelearner*Moves). */
export const relearnableMoves = (kind: RelearnKind, mon: PokemonData, { config, player, species, items, script }: RelearnContext): MoveId[] => {
  if (mon.isEgg) return [];
  const own = species.get(mon.speciesId);
  const line = lineage(species, mon.speciesId);
  const list = ((): readonly MoveId[] => {
    switch (kind) {
      case 'level': {
        const level = feature(config, 'relearner.anyLevel') ? Infinity : mon.level;
        return (feature(config, 'relearner.preEvolution') ? line : line.slice(0, 1)).flatMap((s) => s.levelUpMoves.filter((m) => m.level <= level).map((m) => m.moveId));
      }
      case 'egg':
        return line[line.length - 1]?.eggMoves ?? [];
      case 'machine': {
        const any = script || feature(config, 'relearner.allMachines');
        const machines = [...items.values()].filter((i) => i.effect.kind === 'teach_move' && (any || player.inventory.quantityOf(i.id) > 0));
        // Por su número: primero las MT y luego las MO.
        const order = (i: Item): number => (String(i.id).startsWith('hm_') ? 1000 : 0) + (i.number ?? 0);
        return machines.sort((a, b) => order(a) - order(b)).flatMap((i) => (i.effect.kind === 'teach_move' && own?.teachableMoves?.includes(i.effect.moveId as MoveId) ? [i.effect.moveId as MoveId] : []));
      }
      case 'tutor':
        return (config.tutorMoves ?? []).filter((m) => own?.teachableMoves?.includes(m as MoveId)) as MoveId[];
    }
  })();
  return [...new Set(list)].filter((id) => !mon.moves.some((m) => m.moveId === id));
};
