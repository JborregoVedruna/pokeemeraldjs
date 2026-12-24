import type { MoveId } from '../pokemon/Move';
import { pokedexSpeciesId, type Evolution, type Species } from '../pokemon/Species';

type SpeciesMap = ReadonlyMap<string, Species>;

/** Un movimiento de los que enseña la ficha de estadísticas y cómo se aprende. */
export interface DexMove {
  readonly moveId: MoveId;
  readonly from: 'egg' | 'level' | 'machine' | 'tutor';
  /** Solo los que se aprenden subiendo de nivel. */
  readonly level?: number;
}

export interface DexMoveOptions {
  /** Los evolucionados enseñan los movimientos huevo de su primera etapa (HGSS_SHOW_EGG_MOVES_FOR_EVOS). */
  readonly eggMovesForEvolutions: boolean;
  /** Las MT por su número y no por orden alfabético (HGSS_SORT_TMS_BY_NUM). */
  readonly machinesByNumber: boolean;
  /** El número de la máquina que enseña un movimiento (undefined: es de tutor). */
  readonly machineOf: (moveId: string) => number | undefined;
}

/** Las especies de las que sale directamente (GetSpeciesPreEvolution, con todas si hay varias). */
export const directPreEvolutions = (species: Species, all: SpeciesMap): Species[] => [...all.values()].filter((s) => s.evolutions.some((e) => e.into === species.id));

/** La primera etapa de su familia (la que sale del huevo). */
const firstStage = (species: Species, all: SpeciesMap): Species => {
  let stage = species;
  for (let i = 0; i < 5; i++) {
    const before = directPreEvolutions(stage, all)[0];
    if (!before) return stage;
    stage = before;
  }
  return stage;
};

/** CalculateMoves: los movimientos huevo, los de nivel y los que se enseñan. Las Megas y Gigamax tienen los de su especie. */
export const dexMoves = (species: Species, all: SpeciesMap, options: DexMoveOptions): DexMove[] => {
  const own = species.formKind === 'mega' || species.formKind === 'gigantamax' ? all.get(pokedexSpeciesId(species)) ?? species : species;
  const eggs = (options.eggMovesForEvolutions ? firstStage(own, all) : own).eggMoves ?? [];
  const taught = [...(own.teachableMoves ?? [])].sort();
  const machines = taught.filter((id) => options.machineOf(id) !== undefined);
  if (options.machinesByNumber) machines.sort((a, b) => (options.machineOf(a) ?? 0) - (options.machineOf(b) ?? 0));
  return [
    ...eggs.map((moveId): DexMove => ({ moveId, from: 'egg' })),
    ...own.levelUpMoves.map(({ moveId, level }): DexMove => ({ moveId, from: 'level', level })),
    ...machines.map((moveId): DexMove => ({ moveId, from: 'machine' })),
    ...taught.filter((id) => options.machineOf(id) === undefined).map((moveId): DexMove => ({ moveId, from: 'tutor' })),
  ];
};

/** De quién sale una especie. */
export interface PreEvolution {
  readonly from: Species;
  readonly into: Species;
  /** El objeto con el que megaevoluciona, si es una Mega. */
  readonly megaItem?: string;
}

/** PrintPreEvolutions: de dónde sale, de la primera etapa a la última (o la especie de la que es Mega). */
export const preEvolutions = (species: Species, all: SpeciesMap): PreEvolution[] => {
  const base = species.baseSpecies ? all.get(species.baseSpecies) : undefined;
  const mega = base?.formChanges?.find((c) => c.method === 'battle_mega_evolution_item' && c.into === species.id);
  if (base && mega) return [{ from: base, into: species, megaItem: mega.args?.[0] ?? '' }];
  const direct = directPreEvolutions(species, all);
  // Con dos orígenes distintos (Gholdengo) salen los dos; si no, la cadena.
  if (direct.length > 1) return direct.slice(0, 2).map((from) => ({ from, into: species }));
  const [before] = direct;
  if (!before) return [];
  const [first] = directPreEvolutions(before, all);
  return [...(first ? [{ from: first, into: before }] : []), { from: before, into: species }];
};

/** Una evolución de la familia: `depth`, cuántas etapas hay hasta ella. */
export interface EvolutionLine {
  readonly from: Species;
  readonly into: Species;
  readonly evolution: Evolution;
  readonly depth: number;
}

/** Cuántas evoluciones de una misma especie caben en la pantalla. */
const MAX_EVOLUTIONS = 10;

/** Si no caben todas y cada una pide un objeto (Milcery y sus dulces), solo las del primer objeto. */
const shownEvolutions = ({ evolutions }: Species): readonly Evolution[] => {
  const itemOf = (e: Evolution): string | undefined => e.conditions?.flatMap((c) => (c.kind === 'hold_item' ? [c.itemId] : []))[0];
  const first = evolutions[0] && itemOf(evolutions[0]);
  return (evolutions.length > MAX_EVOLUTIONS && first ? evolutions.filter((e) => itemOf(e) === first) : evolutions).slice(0, MAX_EVOLUTIONS);
};

/** PrintEvolutionTargetSpeciesAndMethod: todas las evoluciones que le quedan, cada una seguida de las suyas. */
export const evolutionLines = (species: Species, all: SpeciesMap, depth = 0): EvolutionLine[] =>
  species.formKind === 'mega' || depth > 5
    ? []
    : shownEvolutions(species).flatMap((evolution) => {
        const into = all.get(evolution.into);
        return into ? [{ from: species, into, evolution, depth }, ...evolutionLines(into, all, depth + 1)] : [];
      });

/** Las demás formas de su especie, en el orden del original (la suya no). */
export const otherForms = (species: Species, all: SpeciesMap): Species[] => {
  const base = all.get(pokedexSpeciesId(species)) ?? species;
  return [base.id, ...(base.forms ?? [])].filter((id) => id !== species.id).flatMap((id) => all.get(id) ?? []);
};
