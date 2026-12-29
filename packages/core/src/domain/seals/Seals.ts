import type { PokemonData } from '../pokemon/PokemonInstance';

/** Un sello pegado en una cápsula: cuál es y a cuántos puntos del centro va. */
export interface PlacedSeal {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

/** La cápsula que lleva la Poké Ball de un Pokémon: cuál de las del jugador es y sus sellos. */
export interface BallCapsule {
  readonly id: number;
  readonly seals: readonly PlacedSeal[];
}

/** Lo que se ve de un sello al abrirse la bola: una lámina con sus dibujos, lo que mide cada uno, dónde tiene el centro y cuántos son. */
export interface SealEffect {
  readonly image: string;
  readonly cell: readonly [number, number];
  readonly origin: readonly [number, number];
  readonly frames: number;
}

/** Cómo se ven los sellos al abrirse la bola (`seals.json`). */
export interface SealEffects {
  /** El primero y el último de los que son letras: salen todos a la vez. */
  readonly letters: readonly [number, number];
  /** Cuántos fotogramas tardan en salir los demás, según lo lejos que estén del centro. */
  readonly delays: readonly number[];
  /** Lo que se ve de cada uno, por su número. */
  readonly effects: Readonly<Record<number, SealEffect>>;
}

/** Los sellos de un juego. */
export interface SealsConfig {
  /** Cuántas cápsulas hay, cuántos sellos caben en cada una y cuántos se pueden tener de cada clase. */
  readonly capsules: number;
  readonly perCapsule: number;
  readonly most: number;
  /** Lo que mide la cápsula por dentro, en puntos desde el centro. */
  readonly radius: number;
  /** Los que se regalan al azar son desde el 1 hasta este. */
  readonly gifts: number;
}

/** La caja de sellos del jugador (SealCase): cuántos tiene de cada uno, contando los pegados, y sus cápsulas. */
export interface SealCase {
  readonly owned: Readonly<Record<number, number>>;
  readonly capsules: readonly (readonly PlacedSeal[])[];
}

/** La caja vacía. */
export const EMPTY_SEAL_CASE: SealCase = { owned: {}, capsules: [] };

/** SealCase_CountSealOccurrenceAnywhere: cuántos hay de uno, sueltos o pegados. */
export const sealCount = (box: SealCase, id: number): number => box.owned[id] ?? 0;

/** SealCase_CountUniqueSeals: cuántas clases distintas tiene. */
export const uniqueSeals = (box: SealCase): number => Object.values(box.owned).filter((count) => count > 0).length;

/** GiveOrTakeSeal: da `amount` de una clase. Si no caben, no da ninguno. */
export const giveSeals = (box: SealCase, id: number, amount: number, most: number): SealCase =>
  sealCount(box, id) + amount > most ? box : { ...box, owned: { ...box.owned, [id]: sealCount(box, id) + amount } };

/** ScrCmd_GiveRandomSeal: hasta tres al azar. Cuantos menos se tienen de una clase, más fácil es que toque. Devuelve la caja y los que han tocado. */
export const giveRandomSeals = (box: SealCase, { most, gifts }: Pick<SealsConfig, 'most' | 'gifts'>, random: (max: number) => number): { readonly box: SealCase; readonly ids: readonly number[] } => {
  // Un hueco por cada sello que todavía cabe, de todas las clases; se sacan tres huecos distintos.
  const room = Array.from({ length: gifts }, (_, i) => most - sealCount(box, i + 1));
  const total = room.reduce((sum, n) => sum + n, 0);
  const drawn = new Set<number>();
  while (drawn.size < Math.min(3, total)) drawn.add(random(total));
  const ids = [...drawn].map((hole) => {
    // De qué clase es ese hueco.
    let id = 0;
    for (let left = hole; left >= (room[id] ?? Infinity); id++) left -= room[id] ?? 0;
    return id + 1;
  });
  return { box: ids.reduce((all, id) => giveSeals(all, id, 1, most), box), ids };
};

/** Los sellos de una cápsula. */
export const capsuleSeals = (box: SealCase, capsule: number): readonly PlacedSeal[] => box.capsules[capsule] ?? [];

/** Los que se pueden usar en una cápsula, por su número: los que hay menos los pegados en las demás. */
export const sealsFor = (box: SealCase, capsule: number): Readonly<Record<number, number>> => {
  const free: Record<number, number> = { ...box.owned };
  box.capsules.forEach((seals, i) => { if (i !== capsule) for (const { id } of seals) free[id] = (free[id] ?? 0) - 1; });
  return free;
};

/** Cambia los sellos de una cápsula. */
export const withCapsule = (box: SealCase, capsule: number, seals: readonly PlacedSeal[]): SealCase => ({
  ...box, capsules: Array.from({ length: Math.max(box.capsules.length, capsule + 1) }, (_, i) => (i === capsule ? seals : capsuleSeals(box, i))),
});

/** Quita la cápsula de la bola de un Pokémon (Pokemon_RemoveCapsule). */
export const withoutCapsule = (mon: PokemonData): PokemonData => {
  if (!mon.capsule) return mon;
  const { capsule: _capsule, ...rest } = mon;
  return rest;
};

/** Pone la cápsula en la bola de uno del equipo. Cada cápsula la lleva un solo Pokémon: si la tenía otro, se la quita. */
export const wearCapsule = (party: readonly PokemonData[], slot: number, capsule: BallCapsule): readonly PokemonData[] =>
  party.map((mon, i) => (i === slot ? { ...mon, capsule } : mon.capsule?.id === capsule.id ? withoutCapsule(mon) : mon));

/** BallSealEffect_GetSealEmitDelay: cuánto tarda en salir un sello. Las letras, siempre lo mismo; los demás, más cuanto más lejos del centro. */
export const sealDelay = ({ letters, delays }: Pick<SealEffects, 'letters' | 'delays'>, { id, x, y }: PlacedSeal): number => {
  if (id >= letters[0] && id <= letters[1]) return delays[1] ?? 0;
  const far = Math.floor(Math.hypot(x, y));
  // De veinte en veinte puntos, y todo el borde en el mismo grupo.
  return delays[far >= 56 ? delays.length - 1 : Math.min(delays.length - 1, Math.floor((far + 1) / 20))] ?? 0;
};
