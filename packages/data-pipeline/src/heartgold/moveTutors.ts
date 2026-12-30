import type { GameConfig } from '@pokejs/core';
import { moveId } from './ids';
import type { HeartGoldSource } from './source';

/** Dónde está la tabla de los que enseñan movimientos por Puntos de Batalla, y los números de cada uno. */
const FILES = { table: 'src/field/scrcmd_move_tutor.c', people: 'include/constants/scrcmd.h' } as const;
/** Los de los ancianos de Endrino, que el guion enseña por su cuenta (lo dice el propio scrcmd_move_tutor.c). */
const ELDERS = ['blast_burn', 'hydro_cannon', 'frenzy_plant', 'draco_meteor'] as const;

/** Los que enseñan movimientos (sTutorMoves): lo de cada uno con su precio, por su número, y todos los movimientos juntos. Sin la tabla, nada. */
export const readMoveTutors = (source: HeartGoldSource): Pick<GameConfig, 'moveTutors' | 'tutorMoves'> => {
  if (!source.exists(FILES.table)) return {};
  const numbers = source.constants(FILES.people);
  const table = /sTutorMoves\[\] = \{([\s\S]*?)\n\};/.exec(source.text(FILES.table))?.[1] ?? '';
  const moveTutors: Record<string, { move: string; cost: number }[]> = {};
  // Una fila por movimiento: cuál, cuánto cuesta y quién lo enseña.
  for (const [, move = '', cost, npc = ''] of table.matchAll(/\{\s*(MOVE_\w+),\s*(\d+),\s*(\w+)\s*\}/g)) {
    (moveTutors[String(numbers.get(npc) ?? npc)] ??= []).push({ move: moveId(move), cost: Number(cost) });
  }
  const taught = Object.values(moveTutors).flatMap((list) => list.map(({ move }) => move));
  return { moveTutors, tutorMoves: [...new Set([...taught, ...ELDERS])].sort() };
};

/** Los números de los que enseñan, para los guiones (MOVE_TUTOR_NPC_*). */
export const TUTOR_NUMBERS = { MOVE_TUTOR_NPC_FRONTIER_TOP_LEFT: 0, MOVE_TUTOR_NPC_FRONTIER_TOP_RIGHT: 1, MOVE_TUTOR_NPC_FRONTIER_BOTTOM_RIGHT: 2, MOVE_TUTOR_NPC_HEADBUTT: 3 } as const;
/**
 * Los textos que dicen por su número (`NonNPCMsgVar`): el guion es el mismo para los tres y suma 0, 12 o 24, según quién hable, al número de cada frase.
 */
export const TUTOR_BANK = '0002';
export const TUTOR_LINES: readonly number[] = [0, 12, 24].flatMap((first) => [4, 7, 8, 9, 10, 11, 13, 14].map((line) => first + line));
