import { describe, expect, it } from 'vitest';
import {
  DefaultDamageCalculator,
  ItemId,
  TurnBasedBattleEngine,
  type BattleAction,
  type BattleState,
  type DomainEvent,
  type Item,
  type PokemonData,
  type RandomSource,
} from '../src';
import { CATALOG, MidRandom, makePokemon } from './helpers';

const held = (id: string, holdEffect: string, holdParam?: number, extra: Partial<Item> = {}): Item => ({
  id: ItemId(id), name: id, pocket: id.endsWith('_berry') ? 'berries' : 'items', price: 0, usage: 'none',
  effect: { kind: 'none' }, description: '', icon: '', holdEffect, ...(holdParam !== undefined ? { holdParam } : {}), ...extra,
});

const ITEMS = [
  held('leftovers', 'leftovers', 10),
  held('sitrus_berry', 'restore_pct_hp', 25),
  held('choice_band', 'choice_band'),
  held('focus_sash', 'focus_sash'),
  held('quick_claw', 'quick_claw', 20),
  held('life_orb', 'life_orb'),
  held('lucky_egg', 'lucky_egg'),
  held('cheri_berry', 'cure_par'),
];
const catalog = { ...CATALOG, items: new Map([...CATALOG.items, ...ITEMS.map((i) => [i.id as string, i] as const)]) };

const PLAYER = { side: 'player', slot: 0 } as const;
const OPPONENT = { side: 'opponent', slot: 0 } as const;

const engine = (random: RandomSource = new MidRandom()) => new TurnBasedBattleEngine(catalog, new DefaultDamageCalculator(), random);
const start = (e: TurnBasedBattleEngine, player: PokemonData[], wild: PokemonData[]) =>
  e.start({ kind: 'wild', format: 'single', playerParty: player, opponentParty: wild, opponentTrainer: null, initialWeather: { weather: 'none', turnsLeft: null } }).state;
const fight = (moveSlot = 0): BattleAction => ({ kind: 'fight', actor: PLAYER, moveSlot, target: OPPONENT });
const submit = (e: TurnBasedBattleEngine, state: BattleState, action: BattleAction = fight()) => {
  const r = e.submitActions(state, [action]);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const messages = (events: readonly DomainEvent[]) => events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : []));
const holding = (mon: PokemonData, item: string): PokemonData => ({ ...mon, heldItemId: ItemId(item) });

describe('Objetos equipados en combate', () => {
  it('Restos: recupera 1/16 de los PS al final del turno', () => {
    const e = engine();
    const hurt = { ...holding(makePokemon('snorlax', 30, ['splash']), 'leftovers') };
    const mon = { ...hurt, currentHp: hurt.stats.hp - 40 };
    const t = submit(e, start(e, [mon], [makePokemon('zigzagoon', 5, ['splash'])]));
    expect(t.state.sides.player.party[0]!.currentHp).toBe(mon.currentHp + Math.floor(mon.stats.hp / 16));
    expect(messages(t.events)).toContain('STRINGID_PKMNSITEMRESTOREDHPALITTLE');
  });

  it('Baya Zidra: a la mitad de los PS cura un 25 % y se gasta', () => {
    const e = engine();
    const base = holding(makePokemon('pikachu', 20, ['splash']), 'sitrus_berry');
    const mon = { ...base, currentHp: Math.floor(base.stats.hp / 2) };
    const t = submit(e, start(e, [mon], [makePokemon('zigzagoon', 5, ['splash'])]));
    const after = t.state.sides.player.party[0]!;
    expect(after.heldItemId).toBeNull();
    expect(after.currentHp).toBe(mon.currentHp + Math.floor((mon.stats.hp * 25) / 100));
  });

  it('Cinta Elegida: más daño y obliga a repetir el movimiento', () => {
    const plain = engine();
    const banded = engine();
    const attacker = makePokemon('geodude', 30, ['tackle', 'defense_curl']);
    const foe = () => makePokemon('snorlax', 50, ['splash']);
    const a = submit(plain, start(plain, [attacker], [foe()]));
    const b = submit(banded, start(banded, [holding(attacker, 'choice_band')], [foe()]));
    const dmg = (t: { state: BattleState }) => t.state.sides.opponent.party[0]!.stats.hp - t.state.sides.opponent.party[0]!.currentHp;
    expect(dmg(b)).toBeGreaterThan(dmg(a));
    // Ya no puede elegir Rizo Defensa.
    expect(banded.legalActions(b.state, PLAYER).filter((x) => x.kind === 'fight').map((x) => (x.kind === 'fight' ? x.moveSlot : -1))).toEqual([0]);
  });

  it('Banda Focus: con los PS al máximo aguanta un golpe que lo debilitaría', () => {
    const e = engine();
    const weak = holding(makePokemon('pikachu', 5, ['splash']), 'focus_sash');
    const t = submit(e, start(e, [weak], [makePokemon('snorlax', 60, ['tackle'])]));
    expect(t.state.sides.player.party[0]!.currentHp).toBe(1);
    expect(t.state.sides.player.party[0]!.heldItemId).toBeNull();
    expect(messages(t.events)).toContain('STRINGID_PKMNHUNGONWITHX');
  });

  it('Garra Rápida: cuando salta, el lento actúa primero y lo avisa', () => {
    // nextInt(100) = 0 hace saltar la Garra Rápida (20 %).
    const always: RandomSource = { ...new MidRandom(), nextInt: (n: number) => (n === 100 ? 0 : Math.floor(n / 2)), range: (a: number, b: number) => a + Math.floor((b - a) / 2), chance: () => false, nextUint32: () => 1 };
    const e = engine(always);
    const slow = holding(makePokemon('snorlax', 20, ['tackle']), 'quick_claw');
    const t = submit(e, start(e, [slow], [makePokemon('pikachu', 20, ['tackle'])]));
    const used = t.events.filter((x): x is Extract<DomainEvent, { type: 'battle.move_used' }> => x.type === 'battle.move_used');
    expect(used[0]?.user.side).toBe('player');
    expect(messages(t.events)).toContain('STRINGID_CANACTFASTERTHANKSTO');
  });

  it('Vidasfera: pierde una décima parte de sus PS al golpear', () => {
    const e = engine();
    const mon = holding(makePokemon('geodude', 30, ['tackle']), 'life_orb');
    const t = submit(e, start(e, [mon], [makePokemon('snorlax', 60, ['splash'])]));
    expect(t.state.sides.player.party[0]!.currentHp).toBe(mon.currentHp - Math.floor(mon.stats.hp / 10));
  });

  it('Baya Ziuela: cura la parálisis en cuanto la recibe', () => {
    const e = engine();
    const mon = holding(makePokemon('snorlax', 30, ['splash']), 'cheri_berry');
    const foe = makePokemon('pikachu', 30, ['thunder_wave']);
    const t = submit(e, start(e, [mon], [foe]));
    const used = t.events.some((x) => x.type === 'battle.move_used' && x.moveId === 'thunder_wave');
    if (!used) return;
    expect(t.state.sides.player.party[0]!.status.kind).toBe('none');
    expect(t.state.sides.player.party[0]!.heldItemId).toBeNull();
  });

  it('Huevo Suerte: ×1,5 de experiencia', () => {
    const exp = (mon: PokemonData) => {
      const e = engine();
      const t = submit(e, start(e, [mon], [{ ...makePokemon('zigzagoon', 10, ['splash']), currentHp: 1 }]));
      const gained = t.events.find((x): x is Extract<DomainEvent, { type: 'battle.exp_gained' }> => x.type === 'battle.exp_gained');
      return gained?.amount ?? 0;
    };
    const plain = makePokemon('geodude', 20, ['tackle']);
    expect(exp(holding(plain, 'lucky_egg'))).toBeGreaterThan(exp(plain));
  });
});
