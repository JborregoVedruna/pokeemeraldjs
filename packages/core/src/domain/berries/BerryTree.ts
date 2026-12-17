import type { RandomSource } from '../services/RandomSource';

/** Etapas de un árbol de bayas (include/constants/berry.h, sin las 6 etapas de XY). */
export const BerryStage = {
  NoBerry: 0,
  Planted: 1,
  Sprouted: 2,
  Taller: 3,
  Flowering: 4,
  Berries: 5,
} as const;
export type BerryStage = (typeof BerryStage)[keyof typeof BerryStage];

/** Datos de una baya (gBerries de berry.c con OW_BERRY_GROWTH_RATE/YIELD_RATE = GEN_3). */
export interface BerryInfo {
  /** Objeto de la baya (oran_berry…). */
  readonly item: string;
  readonly name: string;
  readonly minYield: number;
  readonly maxYield: number;
  /** Horas desde que se planta hasta que da bayas. */
  readonly growthHours: number;
  /** Hoja de sprites del árbol (assets/berry_trees/<baya>.png). */
  readonly sprite: string;
  /** BERRY_ID_* (1 = Cheri) y sus sabores y suavidad (gBerries: licuadora y Pokécubos). */
  readonly id?: number;
  readonly flavors?: { readonly spicy: number; readonly dry: number; readonly sweet: number; readonly bitter: number; readonly sour: number; readonly smoothness: number };
}

/** Árbol plantado al empezar la partida (EventScript_ResetAllBerries). */
export interface InitialBerryTree {
  readonly tree: number;
  readonly item: string;
  readonly stage: number;
}

export interface BerryData {
  readonly berries: readonly BerryInfo[];
  readonly initialTrees: readonly InitialBerryTree[];
}

/** Estado guardado de un árbol (struct BerryTree). */
export interface BerryTreeState {
  readonly item: string;
  readonly stage: number;
  readonly minutesUntilNextStage: number;
  readonly berryYield: number;
  /** Bit por etapa regada (plantada, brote, crecida, en flor). */
  readonly watered: number;
  readonly regrowthCount: number;
  /** Los árboles iniciales no crecen hasta que el jugador los ve. */
  readonly stopGrowth: boolean;
}

export type BerryTrees = Readonly<Record<string, BerryTreeState>>;

const NUM_WATER_STAGES = 4;

/** GetStageDurationByBerryType: minutos de cada una de las 4 etapas. */
export const stageMinutes = (berry: BerryInfo): number => Math.floor((berry.growthHours * 60) / 4);

export const wateredStages = (tree: BerryTreeState): number =>
  [0, 1, 2, 3].filter((bit) => (tree.watered & (1 << bit)) !== 0).length;

/** CalcBerryYield: cuanto más se riega, más bayas (entre el mínimo y el máximo). */
export const calcYield = (berry: BerryInfo, tree: BerryTreeState, random: RandomSource): number => {
  const min = tree.berryYield + berry.minYield;
  const max = berry.maxYield;
  if (min >= max) return max;
  const water = wateredStages(tree);
  if (water === 0) return min;
  const randMin = (max - min) * (water - 1);
  const randMax = (max - min) * water;
  const rand = randMin + random.nextInt(randMax - randMin + 1);
  const extra = rand % NUM_WATER_STAGES >= NUM_WATER_STAGES / 2 ? Math.floor(rand / NUM_WATER_STAGES) + 1 : Math.floor(rand / NUM_WATER_STAGES);
  return extra + min;
};

const blank = (): null => null;

/** PlantBerryTree: planta una baya en la etapa indicada. */
export const plantTree = (berry: BerryInfo, stage: number, allowGrowth: boolean, random: RandomSource): BerryTreeState => {
  const base: BerryTreeState = {
    item: berry.item,
    stage,
    minutesUntilNextStage: stageMinutes(berry),
    berryYield: 0,
    watered: 0,
    regrowthCount: 0,
    stopGrowth: !allowGrowth,
  };
  if (stage !== BerryStage.Berries) return base;
  return { ...base, berryYield: calcYield(berry, base, random), minutesUntilNextStage: stageMinutes(berry) * 4 };
};

/** ObjectEventInteractionWaterBerryTree: marca la etapa actual como regada. */
export const waterTree = (tree: BerryTreeState): BerryTreeState | null => {
  const bit = tree.stage === BerryStage.Planted ? 0 : tree.stage === BerryStage.Sprouted ? 1 : tree.stage === BerryStage.Taller ? 2 : tree.stage === BerryStage.Flowering ? 3 : -1;
  return bit < 0 ? null : { ...tree, watered: tree.watered | (1 << bit) };
};

/** BerryTreeGrow: pasa a la siguiente etapa (null = el árbol se seca y desaparece). */
const grow = (berry: BerryInfo, tree: BerryTreeState, random: RandomSource): BerryTreeState | null => {
  switch (tree.stage) {
    case BerryStage.Flowering:
      return { ...tree, berryYield: calcYield(berry, tree, random), stage: BerryStage.Berries };
    case BerryStage.Planted:
    case BerryStage.Sprouted:
    case BerryStage.Taller:
      return { ...tree, stage: tree.stage + 1 };
    case BerryStage.Berries: {
      // Las bayas caen y el árbol vuelve a brotar; a las 10 veces se agota.
      const regrowthCount = tree.regrowthCount + 1;
      if (regrowthCount >= 10) return blank();
      return { ...tree, watered: 0, berryYield: 0, stage: BerryStage.Sprouted, regrowthCount };
    }
    default:
      return tree;
  }
};

/**
 * BerryTreeTimeUpdate: hace crecer un árbol `minutes` minutos. Si pasa tanto
 * tiempo como 71 etapas sin que nadie lo mire, el árbol desaparece.
 */
export const advanceTree = (berry: BerryInfo, tree: BerryTreeState, minutes: number, random: RandomSource): BerryTreeState | null => {
  if (tree.stage === BerryStage.NoBerry || tree.stopGrowth || minutes <= 0) return tree;
  const stage = stageMinutes(berry);
  if (minutes >= stage * 71) return null;
  let current: BerryTreeState | null = tree;
  let time = minutes;
  while (time > 0 && current) {
    if (current.minutesUntilNextStage > time) return { ...current, minutesUntilNextStage: current.minutesUntilNextStage - time };
    time -= current.minutesUntilNextStage;
    const grown: BerryTreeState | null = grow(berry, { ...current, minutesUntilNextStage: stage }, random);
    if (grown && grown.stage === BerryStage.Berries) current = { ...grown, minutesUntilNextStage: stage * 4 };
    else current = grown;
  }
  return current;
};

/** Plural de la baya como lo escribe CopyItemNameHandlePlural ("ORAN BERRY" -> "ORAN BERRIES"). */
export const berryItemName = (name: string, count: number): string => (count === 1 ? name : name.replace(/BERRY$/i, (m) => (m === 'BERRY' ? 'BERRIES' : 'Berries')));
