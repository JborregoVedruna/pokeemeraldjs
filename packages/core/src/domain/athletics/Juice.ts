/**
 * El zumo que mejora por un tiempo cómo rinde un Pokémon en las pruebas (`src/apricorn_box.c`). Se hace echando frutos en una batidora y andando;
 * cada fruto sube un sabor y baja otro, y cada sabor va con una característica.
 */

/** Los sabores van en este orden, que es también el de las características que suben. */
export const JUICE_STATS = ['power', 'stamina', 'skill', 'jump', 'speed'] as const;
/** Los frutos que caben en la batidora y las raciones que salen. */
export const JUICE_QUEUE = 5;
export const JUICE_SERVINGS = 3;
/** Los pasos que tarda en mezclarse, que son también los que suben un punto la suavidad. */
export const JUICE_STEPS = 100;
/** Lo más que puede tener un sabor, todos juntos y la suavidad. */
const MOST_FLAVOR = 63;
const MOST_TOTAL = 100;
const MOST_MILDNESS = 255;
/** Lo que pierde de suavidad si un sabor que no era de los principales se mete por medio, y lo que gana cada día. */
const CLASH = 10;
const DAILY = 10;
/** Lo más que cambia una característica. */
const MOST_EFFECT = 127;

/** Un zumo: sus cinco sabores y lo suave que es. */
export interface Juice {
  readonly flavors: readonly number[];
  readonly mildness: number;
}

/** Lo que hace un fruto con cada sabor. `spill`: qué sabores pueden perder lo que sobra: los que no han subido, todos o ninguno. */
export interface JuiceFruit {
  readonly item: string;
  readonly flavors: readonly number[];
  readonly spill: 'others' | 'any' | 'none';
}

/** La batidora del jugador. */
export interface JuiceBlender {
  /** Los frutos echados que aún se mezclan, por su número en la lista del juego. */
  readonly queue: readonly number[];
  readonly juice: Juice | null;
  readonly servings: number;
  /** Los pasos desde el último fruto y desde la última vez que subió la suavidad. */
  readonly mixSteps: number;
  readonly ageSteps: number;
}

/** El zumo sin nada y la batidora vacía. */
export const NO_JUICE: Juice = { flavors: [0, 0, 0, 0, 0], mildness: 0 };
export const EMPTY_BLENDER: JuiceBlender = { queue: [], juice: null, servings: 0, mixSteps: 0, ageSteps: 0 };

/** Lo que suman los sabores, sin pasar de cien. */
export const juiceTotal = (juice: Juice): number => Math.min(MOST_TOTAL, juice.flavors.reduce((sum, one) => sum + one, 0));

/** Los sabores de más a menos; si empatan, el primero de la lista. */
export const rankFlavors = (flavors: readonly number[]): number[] =>
  flavors.map((_, i) => i).sort((a, b) => (flavors[b] ?? 0) - (flavors[a] ?? 0) || a - b);

/** El sabor que manda: 0 si no hay ninguno, o su puesto en la lista contando desde 1. */
export const mainFlavor = (juice: Juice): number => (juiceTotal(juice) === 0 ? 0 : (rankFlavors(juice.flavors)[0] ?? 0) + 1);

/** Lo suave que está, en tres escalones: por cómo va la mezcla (1 a 3), o 0 si no se mezcla nada. */
export const mixLevel = (blender: JuiceBlender): number => {
  if (blender.queue.length === 0) return 0;
  return blender.mixSteps < 50 ? 1 : blender.mixSteps < 80 ? 2 : 3;
};

/** Echa un fruto; `null` si no cabe. */
export const addFruit = (blender: JuiceBlender, fruit: number): JuiceBlender | null =>
  blender.queue.length >= JUICE_QUEUE ? null : { ...blender, queue: [...blender.queue, fruit], mixSteps: 0, ageSteps: blender.servings === 0 ? 0 : blender.ageSteps };

/** Un zumo al que se le mezcla un fruto. */
export const mixFruit = (juice: Juice, fruit: JuiceFruit): Juice => {
  const before = rankFlavors(juice.flavors);
  // Los dos sabores que mandaban antes de echarlo.
  const leaders = before.slice(0, 2).filter((i) => (juice.flavors[i] ?? 0) > 0);
  const raised = fruit.flavors.flatMap((change, i) => (change > 0 ? [i] : []));
  const flavors = juice.flavors.map((amount, i) => Math.max(0, Math.min(MOST_FLAVOR, amount + (fruit.flavors[i] ?? 0))));
  // Si mandaban dos y sube otro, el zumo pierde suavidad.
  const clash = leaders.length === 2 && raised.some((i) => !leaders.includes(i));
  // Lo que pasa de cien se quita del sabor más fuerte que lo pueda perder.
  const extra = flavors.reduce((sum, one) => sum + one, 0) - MOST_TOTAL;
  if (extra > 0 && fruit.spill !== 'none') {
    const loser = rankFlavors(flavors).find((i) => fruit.spill === 'any' || !raised.includes(i));
    if (loser !== undefined) flavors[loser] = Math.max(0, (flavors[loser] ?? 0) - extra);
  }
  return { flavors, mildness: Math.max(0, juice.mildness - (clash ? CLASH : 0)) };
};

/** Un zumo más suave. */
const milder = (juice: Juice, amount: number): Juice => ({ ...juice, mildness: Math.min(MOST_MILDNESS, juice.mildness + amount) });

/** Un paso con la batidora encima: madura y, a los cien, los frutos se mezclan todos. */
export const stepBlender = (blender: JuiceBlender, fruits: readonly JuiceFruit[]): JuiceBlender => {
  const { queue, servings } = blender;
  if (queue.length === 0 && servings === 0) return blender;
  // Cada cien pasos sube un punto la suavidad, también la del que todavía se mezcla.
  const ageSteps = blender.ageSteps + 1;
  let juice = blender.juice ?? NO_JUICE;
  if (ageSteps >= JUICE_STEPS) juice = milder(juice, 1);
  const aged = { ...blender, juice, ageSteps: ageSteps % JUICE_STEPS };
  if (queue.length === 0) return aged;
  const mixSteps = blender.mixSteps + 1;
  if (mixSteps < JUICE_STEPS) return { ...aged, mixSteps };
  // Ya está: todos los frutos se mezclan en el orden en que se echaron, y quedan tres raciones.
  for (const one of queue) {
    const fruit = fruits[one];
    if (fruit) juice = mixFruit(juice, fruit);
  }
  return { ...aged, queue: [], juice, servings: JUICE_SERVINGS, mixSteps: 0 };
};

/** Pasan los días: el zumo hecho se suaviza. */
export const ageBlender = (blender: JuiceBlender, days: number): JuiceBlender =>
  blender.servings === 0 || !blender.juice ? blender : { ...blender, juice: milder(blender.juice, days * DAILY) };

/** Se gasta una ración; con la última se queda vacía, salvo los frutos que se estén mezclando. */
export const useServing = (blender: JuiceBlender): JuiceBlender => {
  if (blender.servings <= 1) return { ...EMPTY_BLENDER, queue: blender.queue };
  return { ...blender, servings: blender.servings - 1 };
};

/** Lo que cambia cada característica (en el orden de `JUICE_STATS`) al bebérselo: suben las dos de los sabores que mandan y baja la del más flojo (ApricornBox_FeedAprijuice). */
export const juiceEffect = (juice: Juice): number[] => {
  const order = rankFlavors(juice.flavors);
  const [first = 0, second = 1] = order;
  const [most, next] = [juice.flavors[first] ?? 0, juice.flavors[second] ?? 0];
  const effect = [0, 0, 0, 0, 0];
  effect[first] = Math.floor(1.5 * most) + (most > 0 ? 10 : 0);
  effect[second] = Math.floor(1.5 * next);
  // Cuanto más suave, menos baja.
  const harm = juice.mildness >= MOST_MILDNESS ? 0.1 : juice.mildness >= 200 ? 0.2 : 1 - 0.1 * Math.floor(juice.mildness / 25);
  const last = order[order.length - 1] ?? 4;
  effect[last] = (effect[last] ?? 0) - Math.floor((most + next) * harm + 1e-6);
  return effect.map((one) => Math.max(-MOST_EFFECT, Math.min(MOST_EFFECT, one)));
};

/** Lo que pide por un zumo ya hecho quien lo vende: más cuanto más sabor tiene y más conocido es (GetApricornJuiceOffer). */
export const juicePrice = (juice: Juice, fans: number): number => Math.max(100, Math.min(5000, Math.floor(fans / 10) + 2 * juiceTotal(juice)));
