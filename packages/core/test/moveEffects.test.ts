import { describe, expect, it } from 'vitest';
import {
  DefaultDamageCalculator,
  TurnBasedBattleEngine,
  type BattleAction,
  type BattleState,
  type DomainEvent,
  type PokemonData,
  type RandomSource,
} from '../src';
import { CATALOG, MidRandom, makePokemon } from './helpers';

/**
 * Efectos de los movimientos (FASE 15, tanda 3). MidRandom: los efectos secundarios de baja probabilidad no salen,
 * los de 2-5 golpes dan 3, la confusión dura 4 turnos sin autogolpe y Protección seguida falla.
 */
const PLAYER = { side: 'player', slot: 0 } as const;
const OPPONENT = { side: 'opponent', slot: 0 } as const;

const engine = (random: RandomSource = new MidRandom()) => new TurnBasedBattleEngine(CATALOG, new DefaultDamageCalculator(), random);
const start = (e: TurnBasedBattleEngine, player: PokemonData[], wild: PokemonData[]) =>
  e.start({ kind: 'wild', format: 'single', playerParty: player, opponentParty: wild, opponentTrainer: null, initialWeather: { weather: 'none', turnsLeft: null } }).state;
const fight = (moveSlot = 0): BattleAction => ({ kind: 'fight', actor: PLAYER, moveSlot, target: OPPONENT });
const submit = (e: TurnBasedBattleEngine, state: BattleState, action: BattleAction = fight()) => {
  const r = e.submitActions(state, [action]);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const messages = (events: readonly DomainEvent[]) => events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : []));
const params = (events: readonly DomainEvent[], key: string) => events.flatMap((e) => (e.type === 'battle.message' && e.key === key ? [e.params] : []));
const me = (s: BattleState) => s.sides.player.party[0]!;
const foe = (s: BattleState) => s.sides.opponent.party[0]!;
const vol = (s: BattleState, side: 'player' | 'opponent') => s.sides[side].active[0]?.vol ?? {};

describe('Efectos de movimientos', () => {
  it('Doble Patada golpea dos veces y Ataque Furia de 2 a 5 (3 con MidRandom)', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('pikachu', 30, ['double_kick', 'fury_attack'])], [makePokemon('snorlax', 50, ['splash'])]));
    expect(params(t.events, 'STRINGID_HITXTIMES')[0]?.['buff1']).toBe('2');
    const t2 = submit(e, t.state, fight(1));
    expect(params(t2.events, 'STRINGID_HITXTIMES')[0]?.['buff1']).toBe('3');
  });

  it('Vuelo: el primer turno sube (y esquiva), el segundo ataca sin poder elegir otra cosa', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('pikachu', 30, ['fly', 'tackle'])], [makePokemon('zigzagoon', 10, ['tackle'])]));
    expect(messages(t.events)).toContain('STRINGID_PKMNFLEWHIGH');
    expect(t.events.some((x) => x.type === 'battle.semi_invulnerable' && x.hidden)).toBe(true);
    expect(messages(t.events)).toContain('STRINGID_PKMNAVOIDEDATTACK');
    expect(me(t.state).currentHp).toBe(me(t.state).stats.hp);
    expect(e.legalActions(t.state, PLAYER)).toEqual([fight(0)]);
    const hpBefore = foe(t.state).currentHp;
    const t2 = submit(e, t.state, fight(0));
    expect(foe(t2.state).currentHp).toBeLessThan(hpBefore);
    expect(t2.events.some((x) => x.type === 'battle.semi_invulnerable' && !x.hidden)).toBe(true);
  });

  it('Sustituto: cuesta 1/4 de los PS y recibe los golpes en su lugar', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('snorlax', 40, ['substitute'])], [makePokemon('zigzagoon', 10, ['tackle'])]));
    const max = me(t.state).stats.hp;
    expect(me(t.state).currentHp).toBe(max - Math.floor(max / 4));
    expect(messages(t.events)).toContain('STRINGID_SUBSTITUTEDAMAGED');
    expect(t.events.some((x) => x.type === 'battle.substitute' && x.active)).toBe(true);
  });

  it('Atadura: daña 1/8 al final de cada turno y no deja huir', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('snorlax', 40, ['splash'])], [makePokemon('zigzagoon', 30, ['wrap'])]));
    expect(messages(t.events)).toContain('STRINGID_PKMNWRAPPEDBY');
    expect(messages(t.events)).toContain('STRINGID_PKMNHURTBY');
    expect(e.legalActions(t.state, PLAYER).some((a) => a.kind === 'run')).toBe(false);
  });

  it('Reflejo reduce a la mitad el daño físico', () => {
    const a = engine();
    const b = engine();
    const plain = submit(a, start(a, [makePokemon('snorlax', 40, ['splash'])], [makePokemon('geodude', 30, ['tackle'])]));
    const walled = submit(b, start(b, [makePokemon('snorlax', 40, ['reflect'])], [makePokemon('geodude', 30, ['tackle'])]));
    // El primer turno Reflejo ya está puesto si el jugador es más rápido; si no, se mira el segundo.
    const second = submit(b, walled.state, fight(0));
    const lost = (s: BattleState, before: number) => before - me(s).currentHp;
    const plainLoss = me(plain.state).stats.hp - me(plain.state).currentHp;
    expect(lost(second.state, me(walled.state).currentHp)).toBeLessThan(plainLoss);
    expect(walled.state.sides.player.conditions.reflectTurns).toBeGreaterThan(0);
  });

  it('Rayo Confuso confunde (2-5 turnos) y Protección seguida falla', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('pikachu', 30, ['confuse_ray', 'protect'])], [makePokemon('zigzagoon', 10, ['tackle'])]));
    expect(messages(t.events)).toContain('STRINGID_PKMNWASCONFUSED');
    expect(vol(t.state, 'opponent')['confusion']).toBeGreaterThanOrEqual(1);
    const p1 = submit(e, t.state, fight(1));
    expect(messages(p1.events)).not.toContain('STRINGID_BUTITFAILED');
    const p2 = submit(e, p1.state, fight(1));
    expect(messages(p2.events)).toContain('STRINGID_BUTITFAILED');
  });

  it('Drenadoras: quita 1/8 al final del turno y lo cura al que la plantó', () => {
    const e = engine();
    const base = makePokemon('pikachu', 30, ['leech_seed']);
    const hurt = { ...base, currentHp: base.stats.hp - 30 };
    const t = submit(e, start(e, [hurt], [makePokemon('snorlax', 40, ['splash'])]));
    const snorlax = foe(t.state);
    expect(snorlax.currentHp).toBe(snorlax.stats.hp - Math.floor(snorlax.stats.hp / 8));
    expect(me(t.state).currentHp).toBeGreaterThan(hurt.currentHp);
    expect(messages(t.events)).toContain('STRINGID_PKMNSAPPEDBYLEECHSEED');
  });

  it('Mofa impide elegir movimientos de estado', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('pikachu', 30, ['tackle', 'growl'])], [makePokemon('zigzagoon', 40, ['taunt'])]));
    expect(messages(t.events)).toContain('STRINGID_PKMNFELLFORTAUNT');
    const slots = e.legalActions(t.state, PLAYER).flatMap((a) => (a.kind === 'fight' ? [a.moveSlot] : []));
    expect(slots).toEqual([0]);
  });

  it('Hiper Rayo obliga a recargar el turno siguiente', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('snorlax', 50, ['hyper_beam', 'tackle'])], [makePokemon('snorlax', 60, ['splash'])]));
    expect(e.legalActions(t.state, PLAYER)).toEqual([fight(0)]);
    const t2 = submit(e, t.state, fight(0));
    expect(messages(t2.events)).toContain('must_recharge');
  });

  it('Golpe (Thrash): 2-3 turnos sin elegir y luego confusión por cansancio', () => {
    const e = engine();
    let state = start(e, [makePokemon('snorlax', 50, ['thrash', 'tackle'])], [makePokemon('snorlax', 80, ['splash'])]);
    const all: string[] = [];
    for (let i = 0; i < 3; i++) {
      const t = submit(e, state, e.legalActions(state, PLAYER)[0]!);
      all.push(...messages(t.events));
      state = t.state;
    }
    expect(all).toContain('STRINGID_PKMNFATIGUECONFUSION');
  });

  it('Descanso: recupera todos los PS y duerme dos turnos', () => {
    const e = engine();
    const base = makePokemon('snorlax', 40, ['rest']);
    const t = submit(e, start(e, [{ ...base, currentHp: 10 }], [makePokemon('zigzagoon', 5, ['splash'])]));
    expect(me(t.state).currentHp).toBe(me(t.state).stats.hp);
    expect(me(t.state).status.kind).toBe('sleep');
    expect(messages(t.events)).toContain('STRINGID_PKMNSLEPTHEALTHY');
  });

  it('Contraataque devuelve el doble del daño físico recibido', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('snorlax', 50, ['counter'])], [makePokemon('snorlax', 50, ['tackle'])]));
    const taken = me(t.state).stats.hp - me(t.state).currentHp;
    expect(taken).toBeGreaterThan(0);
    expect(foe(t.state).stats.hp - foe(t.state).currentHp).toBe(taken * 2);
  });

  it('Púas: al entrar, el que pisa el suelo pierde 1/8', () => {
    const e = engine();
    const second = makePokemon('geodude', 20, ['tackle']);
    const t = submit(e, start(e, [makePokemon('pikachu', 30, ['splash']), second], [makePokemon('zigzagoon', 30, ['spikes'])]));
    expect(t.state.sides.player.conditions.spikesLayers).toBe(1);
    const t2 = submit(e, t.state, { kind: 'switch', actor: PLAYER, partyIndex: 1 });
    expect(messages(t2.events)).toContain('STRINGID_PKMNHURTBYSPIKES');
    const g = t2.state.sides.player.party[1]!;
    expect(g.currentHp).toBeLessThanOrEqual(g.stats.hp - Math.floor(g.stats.hp / 8));
  });

  it('Magnitud anuncia su fuerza', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('geodude', 30, ['magnitude'])], [makePokemon('snorlax', 40, ['splash'])]));
    expect(params(t.events, 'STRINGID_MAGNITUDESTRENGTH')[0]?.['buff1']).toBe('7');
  });
});
