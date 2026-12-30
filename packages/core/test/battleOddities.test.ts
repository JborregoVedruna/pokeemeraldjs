import { describe, expect, it } from 'vitest';
import type { BattleAction, BattleCatalog, BattleState, PokemonData } from '../src';
import { teraTypeOf } from '../src/domain/services/impl/battle/Gimmicks';
import { Always, CAT, calm, ITEMS, mon, play, type Look } from './battlePlay';

/** Lo raro del combate: Dinamax con sustituto, las trampas de acero, Pulpoceración sin quien la hizo, Poder Oculto antiguo y objetos que no valen. */
type Side = Look & { readonly id?: string; readonly more?: Partial<PokemonData> };
const one = (moves: string[], { id = 'snorlax', more, ...look }: Side = {}): PokemonData => ({ ...mon(id, moves, look), ...more });
const me = { side: 'player', slot: 0 } as const;
const you = { side: 'opponent', slot: 0 } as const;
const fight = (moveSlot: number, gimmick?: string): BattleAction[] => [{ kind: 'fight', actor: me, moveSlot, target: you, ...(gimmick ? { gimmick } : {}) }] as BattleAction[];
const swap = (partyIndex: number): BattleAction[] => [{ kind: 'switch', actor: me, partyIndex }] as unknown as BattleAction[];
const use = (id: string): BattleAction[] => [{ kind: 'item', actor: me, itemId: ITEMS.get(id)!.id, targetPartyIndex: 0 }] as unknown as BattleAction[];
const rules = (features: Record<string, unknown>): BattleCatalog => ({ ...CAT, features }) as unknown as BattleCatalog;
const wild = (moves = calm, look: Side = {}): PokemonData[] => [one(moves, { id: 'chansey', ...look })];
const DYNAMAX = { gimmicks: ['dynamax'] } as never;

describe('Dinamax', () => {
  it('al hacerse grande pierde el sustituto', () => {
    const r = play([one(['substitute', 'tackle'])], wild(), { turns: 2, setup: DYNAMAX, act: (_, t) => fight(t, t === 1 ? 'dynamax' : undefined) });
    expect(r.events.filter((e) => e.type === 'battle.substitute').map((e) => (e as { active: boolean }).active)).toEqual([true, false]);
    expect(r.mine.vol?.['substitute'] ?? 0).toBe(0);
  });

  it('Maxicopperajah deja trampas de acero, que hieren al que entra según su tipo', () => {
    const big = { ...one(['iron_head', 'splash'], { id: 'copperajah', level: 30 }), gigantamaxFactor: true, dynamaxLevel: 0 };
    /** Lo que pierde, en partes de sus PS, el que sale después. */
    const lost = (id: string): number => {
      const r = play([big], [one(calm, { id: 'blissey', level: 90 }), one(calm, { id })], { turns: 2, setup: DYNAMAX, kind: 'trainer', act: (_, t) => fight(t, t === 0 ? 'dynamax' : undefined) });
      expect(r.state.sides.opponent.conditions?.steelsurge).toBe(true);
      const { engine, state } = r;
      const foe = state.sides.opponent;
      // El siguiente entra al debilitarse el primero.
      const weak: BattleState = { ...state, sides: { ...state.sides, opponent: { ...foe, party: foe.party.map((m, i) => (i === 0 ? { ...m, currentHp: 1 } : m)) } } };
      const next = engine.submitActions(weak, fight(0));
      if (!next.ok) throw new Error(next.error.message);
      const entered = next.value.state.sides.opponent.party[1]!;
      return (entered.stats.hp - entered.currentHp) / entered.stats.hp;
    };
    // A un hada le hace el doble que a uno normal; al acero, la mitad.
    expect([lost('clefable'), lost('snorlax'), lost('steelix')].map((n) => Math.round(n * 16))).toEqual([4, 2, 1]);
  });
});

describe('Pulpoceración', () => {
  it('baja las dos defensas cada turno, hasta que quien la hizo se va', () => {
    const party = [one(['octolock', 'splash']), one(calm, { id: 'eevee' })];
    const held = play(party, wild(), { turns: 2, act: (_, t) => fight(t) });
    expect([held.theirs.stages.defense, held.theirs.stages.spDefense]).toEqual([-2, -2]);
    const gone = play(party, wild(), { turns: 3, act: (_, t) => (t === 0 ? fight(0) : t === 1 ? swap(1) : fight(0)) });
    expect([gone.theirs.stages.defense, gone.theirs.vol?.['octolock']]).toEqual([-1, undefined]);
  });
});

describe('las reglas antiguas', () => {
  it('Poder Oculto iba de 30 a 70 según los genes', () => {
    const ivs = (n: number) => ({ hp: n, attack: n, defense: n, spAttack: n, spDefense: n, speed: n });
    const damage = (n: number, gen: number): number => {
      // Los mismos PS y características: solo cambian los genes que mira el movimiento.
      const r = play([one(['hidden_power'], { more: { ivs: ivs(n) } })], wild(calm, { level: 90 }), { catalog: rules({ 'rules.hiddenPowerDmg': gen }) });
      return r.foe.stats.hp - r.foe.currentHp;
    };
    // 28 y 30: mismo tipo (último bit 0), distinto segundo bit. De la 6.ª en adelante da igual.
    expect(damage(30, 5) / damage(28, 5)).toBeGreaterThan(2);
    expect(damage(30, 6)).toBe(damage(28, 6));
  });
});

describe('los objetos', () => {
  it('la Flauta Roja quita el enamoramiento y no se gasta', () => {
    const r = play([one(calm, { more: { gender: 'male' } })], wild(['attract', 'splash'], { more: { gender: 'female' } }), { turns: 2, random: new Always(0), act: (_, t) => (t === 0 ? fight(0) : use('red_flute')) });
    expect(r.said).toContain('STRINGID_PKMNGOTOVERITSINFATUATION');
    expect(r.said.indexOf('STRINGID_PKMNGOTOVERITSINFATUATION')).toBeGreaterThan(0);
  });
});

it('el Teratipo que nadie ha cambiado sale de su personalidad', () => {
  const of = (personality: number, more: Partial<PokemonData> = {}) => teraTypeOf({ ...one(calm, { id: 'charizard' }), personality, teraType: undefined, ...more } as unknown as PokemonData, CAT);
  expect([of(2), of(3), of(3, { teraType: 'water' })]).toEqual(['fire', 'flying', 'water']);
  // Con un solo tipo, ese; y los que lo tienen fijo, el suyo.
  expect(of(3, { speciesId: 'snorlax' as never })).toBe('normal');
  expect(of(3, { speciesId: 'ogerpon' as never, teraType: 'fire' })).toBe('grass');
});
