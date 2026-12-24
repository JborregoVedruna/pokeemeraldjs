import { NATURES, type Nature } from '../pokemon/Nature';

/** Un Pokécubo (struct Pokeblock de global.h): color y los cinco sabores (picante, seco, dulce, amargo, ácido) y la suavidad. */
export interface Pokeblock {
  readonly color: number;
  readonly spicy: number;
  readonly dry: number;
  readonly sweet: number;
  readonly bitter: number;
  readonly sour: number;
  readonly feel: number;
}

/**
 * gPokeblockFlavorCompatibilityTable (pokeblock.c): por naturaleza, +1 el sabor que le gusta y -1 el que no
 * (picante, seco, dulce, amargo, ácido).
 */
const FLAVOR_COMPATIBILITY: readonly number[] = [
  0, 0, 0, 0, 0, 1, 0, 0, 0, -1, 1, 0, -1, 0, 0, 1, -1, 0, 0, 0, 1, 0, 0, -1, 0,
  -1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, -1, 0, 1, 0, -1, 0, 0, 1, 0, 0, 0, -1, 1,
  -1, 0, 1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, 0, 0, 0, -1, 1, 0, 0, 0, 0, 1, -1, 0,
  -1, 1, 0, 0, 0, 0, 1, 0, 0, -1, 0, 1, -1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, -1, 0,
  -1, 0, 0, 1, 0, 0, 0, 0, 1, -1, 0, 0, -1, 1, 0, 0, -1, 0, 1, 0, 0, 0, 0, 0, 0,
];

/** Los cinco sabores de un Pokécubo, en el orden del original. */
const flavors = (block: Pokeblock): readonly number[] => [block.spicy, block.dry, block.sweet, block.bitter, block.sour];

/** PokeblockGetGain: lo que le gusta el Pokécubo a una naturaleza (>0 le gusta, <0 no). */
export const pokeblockGain = (nature: Nature, block: Pokeblock): number => {
  const n = NATURES.indexOf(nature);
  return flavors(block).reduce((sum, value, flavor) => (value > 0 ? sum + value * (FLAVOR_COMPATIBILITY[n * 5 + flavor] ?? 0) : sum), 0);
};

/** Un comedero de la Zona Safari con un Pokécubo (struct PokeblockFeeder de safari_zone.c). */
export interface PokeblockFeeder {
  readonly mapId: string;
  readonly x: number;
  readonly y: number;
  /** Pasos que le quedan (100 al ponerlo). */
  readonly steps: number;
  readonly pokeblock: Pokeblock;
}

/** NUM_POKEBLOCK_FEEDERS y los pasos que dura un Pokécubo en el comedero. */
export const MAX_POKEBLOCK_FEEDERS = 10;
export const FEEDER_STEPS = 100;

/**
 * SafariZoneActivatePokeblockFeeder: pone el Pokécubo en la casilla de delante, en el primer hueco libre
 * (si los 10 están ocupados no se pone).
 */
export const placeOnFeeder = (feeders: readonly PokeblockFeeder[], mapId: string, x: number, y: number, pokeblock: Pokeblock): PokeblockFeeder[] =>
  feeders.length >= MAX_POKEBLOCK_FEEDERS ? [...feeders] : [...feeders, { mapId, x, y, steps: FEEDER_STEPS, pokeblock }];

/** DecrementFeederStepCounters: un paso menos en cada comedero; el que llega a 0 se vacía. */
export const stepFeeders = (feeders: readonly PokeblockFeeder[]): PokeblockFeeder[] =>
  feeders.map((f) => ({ ...f, steps: f.steps - 1 })).filter((f) => f.steps > 0);

/** GetPokeblockFeederInFront: el comedero de esa casilla del mapa, o -1. */
export const feederAt = (feeders: readonly PokeblockFeeder[], mapId: string, x: number, y: number): number =>
  feeders.findIndex((f) => f.mapId === mapId && f.x === x && f.y === y);

/**
 * GetPokeblockFeederWithinRange: el primer comedero del mapa a 5 casillas o menos (distancia Manhattan). Con el
 * fallo del original: la posición del jugador se va restando de un comedero a otro en vez de empezar de nuevo.
 */
export const feederWithinRange = (feeders: readonly PokeblockFeeder[], mapId: string, px: number, py: number): number => {
  let x = px;
  let y = py;
  for (let i = 0; i < feeders.length; i++) {
    const f = feeders[i]!;
    if (f.mapId !== mapId) continue;
    x = Math.abs(x - f.x);
    y = Math.abs(y - f.y);
    if (x + y <= 5) return i;
  }
  return -1;
};

/**
 * PickWildMonNature en la Zona Safari: con un comedero cerca, el 80 % de las veces la naturaleza es la primera
 * (en orden aleatorio) a la que le gusta el Pokécubo. null: la que toque normalmente.
 */
export const safariFeederNature = (block: Pokeblock | null, roll: { nextInt(n: number): number }, random: { nextInt(n: number): number } = roll): Nature | null => {
  if (roll.nextInt(100) >= 80 || !block) return null;
  const order = [...NATURES];
  // El barajado raro del original (pret), que se respeta por el reparto de naturalezas que da: cada pareja se
  // intercambia la mitad de las veces.
  for (let i = 0; i < order.length - 1; i++) {
    for (let j = i + 1; j < order.length; j++) if (random.nextInt(2) === 1) [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order.find((nature) => pokeblockGain(nature, block) > 0) ?? null;
};

/** POKEBLOCKS_COUNT: huecos del estuche. */
export const POKEBLOCKS_COUNT = 40;
/** POKEBLOCK_MAX_FEEL: la suavidad que se muestra (y la que cuenta) no pasa de 99. */
export const POKEBLOCK_MAX_FEEL = 99;

/** GetHighestPokeblocksFlavorLevel: el nivel del Pokécubo (su sabor más fuerte), el "Lv" de la lista. */
export const pokeblockLevel = (block: Pokeblock): number => Math.max(...flavors(block));

/** GetPokeblocksFeel: la suavidad, como mucho 99. */
export const pokeblockFeel = (block: Pokeblock): number => Math.min(POKEBLOCK_MAX_FEEL, block.feel);

/** AddPokeblock: en el primer hueco libre; null si el estuche está lleno. */
export const addPokeblock = (blocks: readonly Pokeblock[], block: Pokeblock): Pokeblock[] | null =>
  blocks.length >= POKEBLOCKS_COUNT ? null : [...blocks, block];

/** TryClearPokeblock + CompactPokeblockSlots: quita uno y los demás suben. */
export const removePokeblock = (blocks: readonly Pokeblock[], index: number): Pokeblock[] => blocks.filter((_b, i) => i !== index);

/**
 * SwapPokeblockMenuItems: mueve el Pokécubo `from` al hueco `to` (la línea de intercambio va encima de `to`;
 * si `to` está después, queda justo antes de él).
 */
export const movePokeblock = (blocks: readonly Pokeblock[], from: number, to: number): Pokeblock[] => {
  if (from === to || from < 0 || from >= blocks.length) return [...blocks];
  const next = [...blocks];
  const [moved] = next.splice(from, 1);
  next.splice(to > from ? to - 1 : to, 0, moved!);
  return next;
};

/**
 * PokeblockAction_UseInBattle: cómo reacciona el salvaje de la Zona Safari al Pokécubo según su naturaleza
 * (0 curioso si le da igual, 1 encantado si le gusta, 2 lo ignora si no le gusta).
 */
export const safariPokeblockReaction = (nature: Nature, block: Pokeblock): number => {
  const gain = pokeblockGain(nature, block);
  return gain === 0 ? 0 : gain > 0 ? 1 : 2;
};

/** MAX_CONDITION y MAX_SHEEN. */
export const MAX_CONDITION = 255;
export const MAX_SHEEN = 255;

export interface Condition {
  readonly cool: number;
  readonly beauty: number;
  readonly cute: number;
  readonly smart: number;
  readonly tough: number;
  readonly sheen: number;
}
export type ConditionStat = 'cool' | 'tough' | 'smart' | 'cute' | 'beauty';
/** Orden de las condiciones en use_pokeblock.c (CONDITION_COOL, TOUGH, SMART, CUTE, BEAUTY) y su sabor. */
export const CONDITION_ORDER: readonly ConditionStat[] = ['cool', 'tough', 'smart', 'cute', 'beauty'];
const CONDITION_FLAVOR: Readonly<Record<ConditionStat, number>> = { cool: 0, tough: 4, smart: 3, cute: 2, beauty: 1 };

export const EMPTY_CONDITION: Condition = { cool: 0, beauty: 0, cute: 0, smart: 0, tough: 0, sheen: 0 };

/** GetMonFlavorRelation: +1 si a la naturaleza le gusta el sabor, -1 si no, 0 si le da igual. */
export const flavorRelation = (nature: Nature, flavor: number): number => FLAVOR_COMPATIBILITY[NATURES.indexOf(nature) * 5 + flavor] ?? 0;

/**
 * AddPokeblockToConditions + CalculatePokeblockEffectiveness: cada sabor sube su condición (picante → carisma,
 * seco → belleza, dulce → dulzura, amargo → ingenio, ácido → dureza); si el Pokécubo le gusta (o no le gusta) a la
 * naturaleza, el sabor que prefiere (o detesta) da un 10 % más (o menos). El brillo sube la suavidad. Con el brillo
 * al máximo no se lo come (null).
 */
export const feedPokeblock = (condition: Condition, nature: Nature, block: Pokeblock): { readonly condition: Condition; readonly enhancements: Readonly<Record<ConditionStat, number>> } | null => {
  if (condition.sheen >= MAX_SHEEN) return null;
  const gain = pokeblockGain(nature, block);
  const direction = gain > 0 ? 1 : gain < 0 ? -1 : 0;
  const values = flavors(block);
  const next: Record<string, number> = { ...condition };
  const enhancements = {} as Record<ConditionStat, number>;
  for (const stat of CONDITION_ORDER) {
    const flavor = CONDITION_FLAVOR[stat];
    let boost = values[flavor] ?? 0;
    if (direction !== 0) {
      let extra = Math.trunc(boost / 10);
      if (boost % 10 >= 5) extra++;
      if (flavorRelation(nature, flavor) === direction) boost += extra * direction;
    }
    const after = Math.max(0, Math.min(MAX_CONDITION, condition[stat] + boost));
    enhancements[stat] = after - condition[stat];
    next[stat] = after;
  }
  next['sheen'] = Math.min(MAX_SHEEN, condition.sheen + block.feel);
  return { condition: next as unknown as Condition, enhancements };
};
