import { describe, expect, it } from 'vitest';
import { TUTOR_LINES, readMoveTutors } from '../../src/heartgold/moveTutors';
import type { HeartGoldSource } from '../../src/heartgold/source';

const TABLE = `static const TutorMove sTutorMoves[] = {
    { MOVE_DIVE,     40, MOVE_TUTOR_NPC_FRONTIER_TOP_LEFT  },
    { MOVE_MUD_SLAP, 32, MOVE_TUTOR_NPC_FRONTIER_TOP_RIGHT },
    { MOVE_ICY_WIND, 48, MOVE_TUTOR_NPC_FRONTIER_TOP_LEFT  },
};`;

describe('los que enseñan movimientos', () => {
  it('lo de cada uno con su precio, y todos juntos con los de los ancianos', () => {
    const source = { exists: () => true, text: () => TABLE, constants: () => new Map([['MOVE_TUTOR_NPC_FRONTIER_TOP_LEFT', 0], ['MOVE_TUTOR_NPC_FRONTIER_TOP_RIGHT', 1]]) } as unknown as HeartGoldSource;
    const { moveTutors, tutorMoves } = readMoveTutors(source);
    expect(moveTutors).toEqual({ 0: [{ move: 'dive', cost: 40 }, { move: 'icy_wind', cost: 48 }], 1: [{ move: 'mud_slap', cost: 32 }] });
    expect(tutorMoves).toEqual(['blast_burn', 'dive', 'draco_meteor', 'frenzy_plant', 'hydro_cannon', 'icy_wind', 'mud_slap']);
  });

  it('sin la tabla, los del juego del que se parte', () => {
    expect(readMoveTutors({ exists: () => false } as unknown as HeartGoldSource)).toEqual({});
  });

  it('cada frase existe para los tres', () => {
    expect([TUTOR_LINES.length, TUTOR_LINES[0], TUTOR_LINES[8], TUTOR_LINES[16]]).toEqual([24, 4, 16, 28]);
  });
});
