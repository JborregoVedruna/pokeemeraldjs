import type { RandomSource } from '../services/RandomSource';
import { CLASSIC_BERRY_RULES, type BerryGeneration, type BerryRules } from './BerryRules';

/** Etapas de un árbol de bayas (include/constants/berry.h). El tronco y los capullos solo salen con seis etapas (`sixStages`). */
export const BerryStage = {
  NoBerry: 0,
  Planted: 1,
  Sprouted: 2,
  Taller: 3,
  Flowering: 4,
  Berries: 5,
  Trunk: 6,
  Budding: 7,
} as const;
export type BerryStage = (typeof BerryStage)[keyof typeof BerryStage];

/** Datos de una baya (gBerries de berry.c). */
export interface BerryInfo {
  /** Objeto de la baya (oran_berry…). */
  readonly item: string;
  readonly name: string;
  readonly minYield: number;
  readonly maxYield: number;
  /** Horas desde que se planta hasta que da bayas. */
  readonly growthHours: number;
  /** Lo mismo en cada generación (GROWTH_DURATION y YIELD_RATE: mínimo y máximo), para los juegos que la cambien. */
  readonly growthByGeneration?: Readonly<Partial<Record<BerryGeneration, number>>>;
  readonly yieldByGeneration?: Readonly<Partial<Record<BerryGeneration, readonly [number, number]>>>;
  /** Cuánto se seca la tierra cada hora y lo que dan (en décimas de baya) regarla, quitar malas hierbas y echar plagas. */
  readonly drainRate?: number;
  readonly waterBonus?: number;
  readonly weedsBonus?: number;
  readonly pestsBonus?: number;
  /** Su color, que decide qué plaga atrae; `colorXy`, el de X e Y si es otro. */
  readonly color?: string;
  readonly colorXy?: string;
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
  /** Lo que sale al plantar una baya junto a otra (sBerryMutations): las dos y el resultado. */
  readonly mutations?: readonly (readonly [string, string, string])[];
  /** El Pokémon que atrae cada color de baya (GetBerryPestSpecies). */
  readonly pests?: Readonly<Record<string, string>>;
}

/** Estado guardado de un árbol (struct BerryTree). Sin plantar nada (etapa 0) solo lleva el abono de la tierra. */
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
  // ---- solo con las funciones opcionales de las bayas
  /** El abono de la tierra (growth_mulch…). */
  readonly mulch?: string;
  /** Humedad de la tierra, de 0 a 100 (sin nada, 100). */
  readonly moisture?: number;
  /** Minutos que lleva la cuenta de la humedad, las malas hierbas y las plagas (de 0 a 119). */
  readonly clock?: number;
  readonly weeds?: boolean;
  readonly pests?: boolean;
  /** Décimas de baya ganadas al cuidarlo que aún no suman una. */
  readonly bonus?: number;
  /** La otra baya que dará, si ha mutado. */
  readonly mutation?: string;
}

export type BerryTrees = Readonly<Record<string, BerryTreeState>>;

const NUM_WATER_STAGES = 4;
/** BERRY_WEEDS_CHANCE y BERRY_PESTS_CHANCE: cada dos horas (%). */
const WEEDS_CHANCE = 15;
const PESTS_CHANCE = 15;
const FULL_MOISTURE = 100;
/** Horas que se miran como mucho de una vez: más allá la tierra está seca y ya ha pasado de todo. */
const MAX_HOURS = 24 * 30;

/** Cuántas etapas tiene el árbol hasta dar fruto: 6 con las reglas nuevas, 4 con las de Esmeralda. */
const stagesOf = (rules: BerryRules): number => (rules.sixStages ? 6 : 4);

/** Una baya con las horas, la cosecha y el color que tocan según las reglas del juego. */
export const berryFor = (berry: BerryInfo, rules: BerryRules): BerryInfo => {
  const [minYield, maxYield] = berry.yieldByGeneration?.[rules.yieldRate] ?? [berry.minYield, berry.maxYield];
  return {
    ...berry, minYield, maxYield,
    growthHours: berry.growthByGeneration?.[rules.growthRate] ?? berry.growthHours,
    ...(rules.colors === 'gen6xy' && berry.colorXy ? { color: berry.colorXy } : {}),
  };
};

/** GetStageDurationByBerryType: minutos de cada una de las etapas. */
export const stageMinutes = (berry: BerryInfo, rules: BerryRules = CLASSIC_BERRY_RULES): number => Math.floor((berry.growthHours * 60) / stagesOf(rules));

/** GetMulchAffectedGrowthRate: lo que dura una etapa con el abono que tenga la tierra. */
const nextStageMinutes = (berry: BerryInfo, mulch: string | undefined, stage: number, rules: BerryRules): number => {
  const minutes = stageMinutes(berry, rules);
  if (!rules.mulch || stage === BerryStage.Berries) return minutes;
  return mulch === 'growth_mulch' ? Math.floor(minutes / 4) * 3 : mulch === 'damp_mulch' ? Math.floor(minutes / 2) * 3 : minutes;
};

/** Cuánto aguantan las bayas en el árbol. */
const berriesMinutes = (berry: BerryInfo, mulch: string | undefined, rules: BerryRules): number =>
  stageMinutes(berry, rules) * (rules.mulch && mulch === 'stable_mulch' ? 6 : 4);

/** En cuántas etapas se ha regado el árbol (un bit por etapa). */
export const wateredStages = (tree: BerryTreeState): number =>
  [0, 1, 2, 3].filter((bit) => (tree.watered & (1 << bit)) !== 0).length;

/** CalcBerryYield: cuanto más se riega, más bayas (entre el mínimo y el máximo). */
export const calcYield = (berry: BerryInfo, tree: BerryTreeState, random: RandomSource, rules: BerryRules = CLASSIC_BERRY_RULES): number => {
  const mulch = rules.mulch && (tree.mulch === 'rich_mulch' || tree.mulch === 'amaze_mulch') ? 2 : 0;
  const min = tree.berryYield + mulch + (rules.moisture && rules.alwaysWaterable ? 0 : berry.minYield);
  const max = berry.maxYield;
  if (min >= max) return max;
  // Con la humedad de la tierra, lo que se gana regando ya se ha ido sumando.
  if (rules.moisture) return min;
  const water = wateredStages(tree);
  if (water === 0) return min;
  const randMin = (max - min) * (water - 1);
  const randMax = (max - min) * water;
  const rand = randMin + random.nextInt(randMax - randMin + 1);
  const extra = rand % NUM_WATER_STAGES >= NUM_WATER_STAGES / 2 ? Math.floor(rand / NUM_WATER_STAGES) + 1 : Math.floor(rand / NUM_WATER_STAGES);
  return extra + min;
};

/** Las etapas en orden. */
const orderOf = (rules: BerryRules): readonly number[] =>
  rules.sixStages
    ? [BerryStage.Planted, BerryStage.Sprouted, BerryStage.Taller, BerryStage.Trunk, BerryStage.Budding, BerryStage.Flowering, BerryStage.Berries]
    : [BerryStage.Planted, BerryStage.Sprouted, BerryStage.Taller, BerryStage.Flowering, BerryStage.Berries];

/** PlantBerryTree: planta una baya en la etapa indicada. `soil`: lo que ya tuviera la tierra (el abono). */
export const plantTree = (berry: BerryInfo, stage: number, allowGrowth: boolean, random: RandomSource, rules: BerryRules = CLASSIC_BERRY_RULES, soil?: Pick<BerryTreeState, 'mulch'>): BerryTreeState => {
  const mulch = soil?.mulch;
  const base: BerryTreeState = {
    item: berry.item,
    stage,
    minutesUntilNextStage: nextStageMinutes(berry, mulch, stage, rules),
    berryYield: 0,
    watered: 0,
    regrowthCount: 0,
    stopGrowth: !allowGrowth,
    ...(mulch ? { mulch } : {}),
  };
  if (rules.moisture && rules.alwaysWaterable) {
    // Empieza con toda la cosecha, menos lo que habría perdido por crecer sin agua (GetBerryTreeAge).
    const age = Math.floor((berry.growthHours * Math.max(0, orderOf(rules).indexOf(stage))) / stagesOf(rules));
    const lost = Math.floor((age * berry.maxYield) / 5);
    return { ...base, berryYield: Math.max(berry.minYield, berry.maxYield - lost), ...(stage === BerryStage.Berries ? { minutesUntilNextStage: berriesMinutes(berry, mulch, rules) } : {}) };
  }
  if (stage !== BerryStage.Berries) return base;
  return { ...base, berryYield: calcYield(berry, base, random, rules), minutesUntilNextStage: berriesMinutes(berry, mulch, rules) };
};

/** AddTreeBonus: suma décimas de baya a la cosecha, sin pasar del máximo. */
export const addBonus = (berry: BerryInfo, tree: BerryTreeState, tenths: number): BerryTreeState => {
  const total = tenths + (tree.bonus ?? 0);
  return { ...tree, bonus: total % 10, berryYield: Math.min(berry.maxYield, tree.berryYield + Math.floor(total / 10)) };
};

/** Lo que gana un árbol al quitarle las malas hierbas (GetWeedingBonusByBerryType) o echar a la plaga (GetPestsBonusByBerryType). */
export const weedBonus = (berry: BerryInfo): number => (berry.weedsBonus ? berry.weedsBonus * 5 : 1);
/** Las bayas de más por quitarle los bichos al árbol. */
export const pestBonus = (berry: BerryInfo): number => (berry.pestsBonus ? berry.pestsBonus * 5 : 2);

/** CanWaterBerryPlot */
export const canWater = (tree: BerryTreeState | undefined, rules: BerryRules): boolean =>
  !rules.moisture || rules.alwaysWaterable || (!!tree && (tree.moisture ?? FULL_MOISTURE) === 0);

const WATER_BIT: Readonly<Record<number, number>> = {
  [BerryStage.Planted]: 0, [BerryStage.Sprouted]: 1, [BerryStage.Taller]: 2, [BerryStage.Trunk]: 2, [BerryStage.Budding]: 2, [BerryStage.Flowering]: 3,
};

/** ObjectEventInteractionWaterBerryTree: marca la etapa actual como regada o, con la humedad, moja la tierra. */
export const waterTree = (tree: BerryTreeState, rules: BerryRules = CLASSIC_BERRY_RULES, berry?: BerryInfo): BerryTreeState | null => {
  if (rules.moisture) {
    const wet = { ...tree, moisture: FULL_MOISTURE };
    return rules.alwaysWaterable || !berry ? wet : addBonus(berry, wet, berry.waterBonus ?? 0);
  }
  const bit = WATER_BIT[tree.stage];
  return bit === undefined ? null : { ...tree, watered: tree.watered | (1 << bit) };
};

/** BerryTreeGrow: pasa a la siguiente etapa (null = el árbol se seca y desaparece). */
const grow = (berry: BerryInfo, tree: BerryTreeState, random: RandomSource, rules: BerryRules): BerryTreeState | null => {
  if (tree.stage === BerryStage.Berries) {
    // Las bayas caen y el árbol vuelve a brotar; a las 10 veces (15 con Abono Fijador) se agota.
    const regrowthCount = tree.regrowthCount + 1;
    if (regrowthCount >= (rules.mulch && tree.mulch === 'gooey_mulch' ? 15 : 10)) return null;
    const { bonus: _bonus, moisture: _moisture, ...rest } = tree;
    return { ...rest, watered: 0, berryYield: 0, stage: BerryStage.Sprouted, regrowthCount };
  }
  const order = orderOf(rules);
  const at = order.indexOf(tree.stage);
  // Un árbol de seis etapas en un juego que ya no las tiene: sigue por la flor.
  const next = at < 0 ? BerryStage.Flowering : order[at + 1] ?? tree.stage;
  return { ...tree, stage: next, ...(next === BerryStage.Berries ? { berryYield: calcYield(berry, tree, random, rules) } : {}) };
};

/** Lo que se seca la tierra cada hora. */
const drainOf = (berry: BerryInfo, mulch: string | undefined, rules: BerryRules): number => {
  const base = rules.drainRate === 'gen4' ? berry.drainRate ?? 0 : rules.drainRate === 'gen6xy' ? 4 : 25;
  if (!rules.mulch) return base;
  if (mulch === 'growth_mulch') return base * 2;
  if (mulch === 'damp_mulch') return Math.floor(base / 2);
  return mulch === 'boost_mulch' || mulch === 'amaze_mulch' ? 25 : base;
};

/** La primera parte de BerryTreeTimeUpdate: la tierra se seca cada hora y cada dos pueden salir malas hierbas o plagas. */
const tend = (berry: BerryInfo, tree: BerryTreeState, minutes: number, random: RandomSource, rules: BerryRules): BerryTreeState => {
  if ((!rules.moisture && !rules.weeds && !rules.pests) || tree.stage === BerryStage.Berries) return tree;
  const start = tree.clock ?? 0;
  const hours = Math.min(MAX_HOURS, Math.floor((start + minutes) / 60) - Math.floor(start / 60));
  let { moisture = FULL_MOISTURE, berryYield, weeds = false, pests = false } = tree;
  const drain = drainOf(berry, tree.mulch, rules);
  for (let h = 1; h <= hours; h++) {
    if (rules.moisture) {
      // La tierra seca hace perder cosecha si se puede regar siempre.
      if (rules.alwaysWaterable && moisture === 0) berryYield = Math.max(berry.minYield, berryYield - Math.floor(berry.maxYield / 5));
      moisture = Math.max(0, moisture - drain);
      // 24 horas justas en X e Y: 4 cada hora dejarían un resto.
      if (rules.drainRate === 'gen6xy' && moisture <= 4) moisture = 0;
    }
    if ((Math.floor(start / 60) + h) % 2 !== 0) continue;
    if (rules.weeds && !weeds) weeds = random.nextInt(100) < WEEDS_CHANCE;
    if (rules.pests && !pests && tree.stage !== BerryStage.Planted) pests = random.nextInt(100) < PESTS_CHANCE;
  }
  return { ...tree, berryYield, clock: (start + minutes) % 120, ...(rules.moisture ? { moisture } : {}), ...(weeds ? { weeds } : {}), ...(pests ? { pests } : {}) };
};

/**
 * BerryTreeTimeUpdate: hace crecer un árbol `minutes` minutos. Si pasa tanto tiempo como 71 etapas sin que nadie lo mire, el
 * árbol desaparece (salvo que las plantas no se sequen nunca: `immortal`).
 */
export const advanceTree = (berry: BerryInfo, tree: BerryTreeState, minutes: number, random: RandomSource, rules: BerryRules = CLASSIC_BERRY_RULES): BerryTreeState | null => {
  if (tree.stage === BerryStage.NoBerry || tree.stopGrowth || minutes <= 0) return tree;
  if (rules.immortal && tree.stage === BerryStage.Berries) return tree;
  if (!rules.immortal && minutes >= stageMinutes(berry, rules) * 71) return null;
  let current: BerryTreeState | null = tend(berry, tree, minutes, random, rules);
  let time = minutes;
  while (time > 0 && current) {
    if (current.minutesUntilNextStage > time) return { ...current, minutesUntilNextStage: current.minutesUntilNextStage - time };
    time -= current.minutesUntilNextStage;
    const minutesUntilNextStage = nextStageMinutes(berry, current.mulch, current.stage, rules);
    const grown: BerryTreeState | null = grow(berry, { ...current, minutesUntilNextStage }, random, rules);
    if (grown?.stage !== BerryStage.Berries) current = grown;
    else {
      current = { ...grown, minutesUntilNextStage: berriesMinutes(berry, grown.mulch, rules) };
      if (rules.immortal) return current;
    }
  }
  return current;
};

/** TryForMutation: lo que da de más una baya según las que tenga plantadas al lado. */
export const tryMutation = (item: string, neighbours: readonly string[], mutations: BerryData['mutations'], mulch: string | undefined, random: RandomSource, rules: BerryRules): string | null => {
  if (!rules.mutations) return null;
  const chance = rules.mutationChance * (rules.mulch && (mulch === 'surprise_mulch' || mulch === 'amaze_mulch') ? 2 : 1);
  for (const other of neighbours) {
    if (random.nextInt(100) >= chance) continue;
    return mutations?.find(([a, b]) => (a === item && b === other) || (a === other && b === item))?.[2] ?? null;
  }
  return null;
};

/** Plural de la baya como lo escribe CopyItemNameHandlePlural ("ORAN BERRY" -> "ORAN BERRIES"). */
export const berryItemName = (name: string, count: number): string => (count === 1 ? name : name.replace(/BERRY$/i, (m) => (m === 'BERRY' ? 'BERRIES' : 'Berries')));
