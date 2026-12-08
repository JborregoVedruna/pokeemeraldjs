import type { SourceContext } from './SourceContext';
import { constToId } from './names';

/** sBreedingSpecialMoveItemTable (daycare.c): la cría aprende el movimiento si un padre lleva el objeto. */
export const breedingSpecialMoves = (source: SourceContext): { offspring: string; item: string; move: string; moveConstant: string }[] => {
  const body = /sBreedingSpecialMoveItemTable\[\]\s*=\s*\{([\s\S]*?)\n\};/.exec(source.read('src/daycare.c'))?.[1] ?? '';
  return [...body.matchAll(/\{\s*(SPECIES_\w+)\s*,\s*(ITEM_\w+)\s*,\s*(MOVE_\w+)\s*\}/g)].map((m) => ({
    offspring: constToId(m[1] ?? '', 'SPECIES_'),
    item: constToId(m[2] ?? '', 'ITEM_'),
    move: constToId(m[3] ?? '', 'MOVE_'),
    moveConstant: m[3] ?? '',
  }));
};
