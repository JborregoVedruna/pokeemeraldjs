import type { RandomSource } from '../services/RandomSource';

/** Un árbol que da frutos cada día, siempre los mismos (struct ApricornTree). */
export interface FruitTree {
  /** El objeto que da. */
  readonly item: string;
  readonly min: number;
  readonly max: number;
}

/** GetApricornCountByApricornTreeId: cuántos tiene hoy; 0 si no existe o ya se han cogido (`picked`: los árboles de los que se ha cogido hoy). */
export const fruitsOn = (trees: readonly FruitTree[], picked: readonly number[], id: number, random: RandomSource): number => {
  const tree = trees[id];
  if (!tree || picked.includes(id)) return 0;
  // Como en expansion, el máximo no llega a salir nunca: el azar va de 0 a max − min − 1.
  return tree.max > tree.min ? tree.min + random.nextInt(tree.max - tree.min) : tree.min;
};
