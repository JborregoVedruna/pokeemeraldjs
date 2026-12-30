import { describe, expect, it } from 'vitest';
import { joinOpenings, moreOrder, type AiSituation, type BattleOpening, type CustomAi, type DomainEvent } from '../src';
import { CAT, calm, mon, play } from './battlePlay';

/** La IA propia de cada juego (setdynamicaifunc, setdynamicswitchaifunc y setdynamicmonchoiceaifunc). */
const seen: AiSituation[] = [];
const customAi: Record<string, CustomAi> = {
  // Solo le gusta Salpicadura; no debe ver nunca un turno pensado como si fuera el jugador.
  likes_splash: { score: (situation, move, _target, score) => { seen.push(situation); return move.id === 'splash' ? score + 50 : 0; } },
  hates_splash: { score: (_situation, move, _target, score) => (move.id === 'splash' ? -20 : score) },
  leaves: { switchTo: (_situation, bench) => bench[bench.length - 1] ?? null },
  stays: { switchTo: () => null, choose: () => null },
  picks_last: { choose: (_situation, bench, free) => (free ? bench[bench.length - 1]! : null) },
  picks_nobody: { choose: () => 99 },
};
const catalog = { ...CAT, customAi };
const against = (opening: BattleOpening | undefined, foes: ReturnType<typeof mon>[], me = mon('snorlax', calm), turns = 1) =>
  play([me], foes, { kind: 'trainer', catalog, turns, ...(opening ? { setup: { opening } } : {}) });
/** Los movimientos que ha usado el rival. */
const used = (events: readonly DomainEvent[]): string[] => events.flatMap((e) => (e.type === 'battle.move_used' && e.user.side === 'opponent' ? [String(e.moveId)] : []));

describe('cómo se pide', () => {
  const order = (op: string, arg: string) => moreOrder(op, [arg], { value: () => 0, named: (_, a) => a });
  it('una orden para cada decisión; NULL la quita', () => {
    expect(order('setdynamicaifunc', 'jefe')).toEqual({ kind: 'battle_opening', opening: { ai: { score: 'jefe' } } });
    expect(order('setdynamicswitchaifunc', 'jefe')).toEqual({ kind: 'battle_opening', opening: { ai: { switchTo: 'jefe' } } });
    expect(order('setdynamicmonchoiceaifunc', 'NULL')).toEqual({ kind: 'battle_opening', opening: { ai: { choose: '' } } });
  });

  it('se juntan, y vale la última de cada una', () => {
    expect(joinOpenings({ ai: { score: 'a', choose: 'b' } }, { ai: { score: 'c' } }, { ai: { choose: '' } })).toEqual({ ai: { score: 'c' } });
    expect(joinOpenings({ ai: { score: 'a' } }, { ai: { score: '' } })).toBeUndefined();
  });
});

describe('lo que decide', () => {
  const two = [mon('snorlax', ['body_slam', 'splash'])];
  it('cambia los puntos de los movimientos, con lo que ve la IA delante', () => {
    expect(used(against({ ai: { score: 'hates_splash' } }, two).events)).toEqual(['body_slam']);
    expect(used(against({ ai: { score: 'likes_splash' } }, two).events)).toEqual(['splash']);
    const [situation] = seen;
    expect([situation!.me, situation!.foes]).toEqual([{ side: 'opponent', slot: 0 }, [{ side: 'player', slot: 0 }]]);
  });

  it('no se usa para adivinar lo que hará el jugador', () => {
    seen.length = 0;
    const foe = { id: 'T', trainerClass: '', name: '', party: [], items: [], aiFlags: ['check_bad_move', 'predict_move'] } as never;
    play([mon('snorlax', ['body_slam', 'splash'])], two, { kind: 'trainer', catalog, setup: { opponentTrainer: foe, opening: { ai: { score: 'likes_splash' } } } });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((s) => s.me.side === 'opponent')).toBe(true);
  });

  it('se retira por quien diga, o deja decidir a la IA', () => {
    const team = [mon('snorlax', ['body_slam']), mon('pidgey', calm), mon('onix', calm)];
    const out = (opening?: BattleOpening) => against(opening, team).theirs.pokemonUid;
    expect(out({ ai: { switchTo: 'leaves' } })).toBe(team[2]!.uid);
    expect([out(), out({ ai: { switchTo: 'stays' } }), out({ ai: { switchTo: 'no_existe' } })]).toEqual([team[0]!.uid, team[0]!.uid, team[0]!.uid]);
  });

  it('elige a quién saca al caer el anterior; si no puede salir, la IA', () => {
    const team = [mon('pidgey', calm, { level: 3 }), mon('onix', ['earthquake']), mon('pidgey', calm)];
    const next = (opening?: BattleOpening) => against(opening, team, mon('snorlax', ['body_slam'])).theirs.pokemonUid;
    expect(next({ ai: { choose: 'picks_last' } })).toBe(team[2]!.uid);
    expect([next(), next({ ai: { choose: 'stays' } }), next({ ai: { choose: 'picks_nobody' } })]).toEqual([team[1]!.uid, team[1]!.uid, team[1]!.uid]);
  });
});
