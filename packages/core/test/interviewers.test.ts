import { describe, expect, it } from 'vitest';
import { EMPTY_INTERVIEWERS, afterInterview, beforeInterview, interviewNumber, lastBattleTrivia } from '../src';

// FASE 16: Gabby y Ty (tv.c, gabbyAndTyData).

const summary = { battleId: 'b', mon1: 'treecko', mon2: 'wingull', lastMove: 'pound', damaged: true, fainted: false, healed: true, threwBall: false };

describe('reporteros de la televisión', () => {
  it('antes de la entrevista guardan el combate y cuentan; después, lo que se emite y en antena', () => {
    const before = beforeInterview(EMPTY_INTERVIEWERS, summary);
    expect(before.battleNum).toBe(1);
    expect(before.mon1).toBe('treecko');
    expect(lastBattleTrivia(before)).toBe(1); // aún no se emite: lo copia afterInterview
    const after = afterInterview(before, 'MAPSEC_ROUTE_111');
    expect(after.onAir).toBe(true);
    expect(lastBattleTrivia(after)).toBe(3); // usó curas
  });

  it('GabbyAndTyGetBattleNum: 1..5 y luego 6, 7, 8 en bucle', () => {
    expect(interviewNumber({ ...EMPTY_INTERVIEWERS, battleNum: 5 })).toBe(5);
    expect(interviewNumber({ ...EMPTY_INTERVIEWERS, battleNum: 6 })).toBe(6);
    expect(interviewNumber({ ...EMPTY_INTERVIEWERS, battleNum: 8 })).toBe(8);
    expect(interviewNumber({ ...EMPTY_INTERVIEWERS, battleNum: 9 })).toBe(6);
  });
});
