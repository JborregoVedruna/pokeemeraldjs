import { describe, expect, it } from 'vitest';
import speciesAll from '../../../packages/pokeengine/public/data/species.json';
import movesAll from '../../../packages/pokeengine/public/data/moves.json';
import itemsAll from '../../../packages/pokeengine/public/data/items.json';
import abilitiesAll from '../../../packages/pokeengine/public/data/abilities.json';
import {
  DefaultDamageCalculator, DefaultPokemonFactory, SeededRandom, TurnBasedBattleEngine, evolutionTarget, moveBlockReason,
  type BattleAction, type BattleCatalog, type BattleState, type DomainEvent, type EvolutionContext, type Item, type Move, type PokemonData, type Species,
} from '../src';
import { MidRandom, TYPE_CHART } from './helpers';

// Lo que trae pokeemerald-expansion de la 1.17 a la 1.18.1 (commits 0c7181b..7d5c5cb) y toca al combate y a las evoluciones.

const SPECIES = new Map((speciesAll as unknown as Species[]).map((s) => [s.id as string, s]));
const MOVES = new Map((movesAll as unknown as Move[]).map((m) => [m.id as string, m]));
const ITEMS = new Map((itemsAll as unknown as Item[]).map((i) => [i.id as string, i]));
const ABILITIES = new Map((abilitiesAll as unknown as { id: string }[]).map((a) => [a.id, a]));
const CAT = { species: SPECIES, moves: MOVES, items: ITEMS, typeChart: TYPE_CHART, abilities: ABILITIES } as unknown as BattleCatalog;
const factory = new DefaultPokemonFactory();
const mon = (id: string, level: number, moves: string[], patch: Partial<Record<keyof PokemonData, unknown>> = {}): PokemonData => {
  const sp = SPECIES.get(id)!;
  return { ...factory.create({ species: sp, level, moves: MOVES, template: { speciesId: sp.id, level, nature: 'hardy', moves: moves as never } }, new SeededRandom(level)).toJSON(), ...(patch as Partial<PokemonData>) };
};
const P0 = { side: 'player', slot: 0 } as const;
const P1 = { side: 'player', slot: 1 } as const;
const O0 = { side: 'opponent', slot: 0 } as const;
const start = (player: PokemonData[], opponent: PokemonData[], format: 'single' | 'double' = 'single') => {
  const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), new MidRandom());
  return { engine, state: engine.start({ kind: 'wild', format, playerParty: player, opponentParty: opponent, opponentTrainer: null, initialWeather: { weather: 'none', turnsLeft: null } }).state };
};
const act = (engine: TurnBasedBattleEngine, state: BattleState, ...actions: BattleAction[]) => {
  const r = engine.submitActions(state, actions);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const fight = (moveSlot = 0, more: Partial<BattleAction> = {}): BattleAction => ({ kind: 'fight', actor: P0, moveSlot, target: O0, ...more }) as BattleAction;
const keys = (events: readonly DomainEvent[]) => events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : []));
const used = (events: readonly DomainEvent[], side: string) => events.filter((e) => e.type === 'battle.move_used' && e.user.side === side).length;
const mine = (s: BattleState, i = 0) => s.sides.player.party[i]!;
const foe = (s: BattleState, i = 0) => s.sides.opponent.party[i]!;
const vol = (s: BattleState) => (s.sides.player.active[0]!.vol ?? {}) as Record<string, unknown>;
const pp = (m: PokemonData, i = 0) => m.moves[i]!.pp;

describe('Expansion 1.18: movimientos', () => {
  it('Lanzamiento tira el objeto, hace daño y lo gasta', () => {
    const { engine, state } = start([mon('snorlax', 50, ['fling'], { heldItemId: 'iron_ball' })], [mon('snorlax', 50, ['splash'])]);
    const r = act(engine, state, fight());
    expect(foe(r.state).currentHp).toBeLessThan(foe(state).currentHp);
    expect(mine(r.state).heldItemId).toBeNull();
  });

  it('Don Natural usa la baya y sin baya falla', () => {
    const berry = start([mon('snorlax', 50, ['natural_gift'], { heldItemId: 'cheri_berry' })], [mon('snorlax', 50, ['splash'])]);
    const r = act(berry.engine, berry.state, fight());
    expect(foe(r.state).currentHp).toBeLessThan(foe(berry.state).currentHp);
    expect(mine(r.state).heldItemId).toBeNull();
    const none = start([mon('snorlax', 50, ['natural_gift'])], [mon('snorlax', 50, ['splash'])]);
    expect(foe(act(none.engine, none.state, fight()).state).currentHp).toBe(foe(none.state).currentHp);
  });

  it('Martillo Colosal no se puede elegir dos veces seguidas', () => {
    const { engine, state } = start([mon('tinkaton', 20, ['gigaton_hammer', 'splash'])], [mon('steelix', 90, ['splash'])]);
    const r = act(engine, state, fight());
    expect(moveBlockReason(r.state, P0, 0, CAT)).toBe('STRINGID_CURRENTMOVECANTSELECT');
    const r2 = act(engine, r.state, fight(1));
    expect(moveBlockReason(r2.state, P0, 0, CAT)).toBeNull();
  });

  it('Mil Flechas da a los de tipo Volador con daño neutro por ese tipo', () => {
    const { engine, state } = start([mon('zygarde', 50, ['thousand_arrows'])], [mon('pidgeot', 50, ['splash'])]);
    const r = act(engine, state, fight());
    expect(foe(r.state).currentHp).toBeLessThan(foe(state).currentHp);
  });

  it('Frío Polar no afecta a los de tipo Hielo', () => {
    const { engine, state } = start([mon('lapras', 90, ['sheer_cold'])], [mon('glalie', 20, ['splash'])]);
    expect(foe(act(engine, state, fight()).state).currentHp).toBe(foe(state).currentHp);
  });
});

describe('Expansion 1.18: habilidades', () => {
  it('Presión solo cuesta un PP de más si el movimiento le afecta', () => {
    const { engine, state } = start([mon('snorlax', 50, ['tackle', 'swords_dance', 'spikes'])], [mon('dusclops', 50, ['splash'], { abilityId: 'pressure' })]);
    const before = mine(state).moves.map((m) => m.pp);
    let s = act(engine, state, fight(0)).state;
    s = act(engine, s, fight(1)).state;
    s = act(engine, s, fight(2)).state;
    expect(mine(s).moves.map((m, i) => before[i]! - m.pp)).toEqual([2, 1, 2]);
  });

  it('Ausente ataca un turno sí y otro no', () => {
    const { engine, state } = start([mon('slaking', 20, ['splash'], { abilityId: 'truant' })], [mon('snorlax', 50, ['splash'])]);
    const counts: number[] = [];
    let s = state;
    for (let i = 0; i < 4; i += 1) {
      const r = act(engine, s, fight());
      counts.push(used(r.events, 'player'));
      s = r.state;
    }
    expect(counts).toEqual([1, 0, 1, 0]);
  });

  it('Intercambio no cambia las que no se pueden cambiar (Superguarda) y sí las demás', () => {
    const wonder = start([mon('alakazam', 50, ['skill_swap'], { abilityId: 'inner_focus' })], [mon('shedinja', 50, ['splash'], { abilityId: 'wonder_guard' })]);
    expect(act(wonder.engine, wonder.state, fight()).state.sides.player.active[0]!.vol?.['ability'] ?? 'inner_focus').toBe('inner_focus');
    const plain = start([mon('alakazam', 50, ['skill_swap'], { abilityId: 'inner_focus' })], [mon('snorlax', 50, ['splash'], { abilityId: 'thick_fat' })]);
    expect(keys(act(plain.engine, plain.state, fight()).events)).toContain('STRINGID_PKMNSWAPPEDABILITIES');
  });

  it('Amor Filial no da dos veces con los movimientos que lo prohíben', () => {
    const hits = (move: string) => {
      const { engine, state } = start([mon('kangaskhan', 20, [move], { abilityId: 'parental_bond', heldItemId: 'iron_ball' })], [mon('steelix', 90, ['splash'])]);
      return act(engine, state, fight()).events.filter((e) => e.type === 'battle.damage_dealt' && e.target.side === 'opponent').length;
    };
    expect(hits('tackle')).toBe(2);
    expect(hits('fling')).toBe(1);
  });
});

describe('Expansion 1.18: objetos y curación', () => {
  it('Recuperación redondea hacia arriba', () => {
    const base = mon('snorlax', 50, ['recover']);
    const max = base.stats.hp % 2 === 1 ? base.stats.hp : base.stats.hp - 1;
    const { engine, state } = start([{ ...base, stats: { ...base.stats, hp: max }, currentHp: 1 }], [mon('snorlax', 50, ['splash'])]);
    expect(mine(act(engine, state, fight()).state).currentHp).toBe(1 + (max + 1) / 2);
  });

  it('Cura Total y Flauta Amarilla quitan la confusión', () => {
    for (const itemId of ['full_heal', 'yellow_flute']) {
      const { engine, state } = start([mon('snorlax', 50, ['splash'])], [mon('snorlax', 49, ['confuse_ray'])]);
      // La primera vez confunde; el objeto se usa antes de que el rival vuelva a moverse.
      let s = state;
      for (let i = 0; i < 12 && !vol(s)['confusion']; i += 1) s = act(engine, s, fight()).state;
      expect(vol(s)['confusion']).toBeTruthy();
      const r = act(engine, s, { kind: 'item', actor: P0, itemId, targetPartyIndex: 0 } as unknown as BattleAction);
      expect(keys(r.events)).toContain('STRINGID_PKMNHEALEDCONFUSION');
    }
  });
});

describe('Expansion 1.18: dobles', () => {
  it('Presión de dos rivales suma dos PP con un movimiento que les da a los dos', () => {
    const foeMon = (level: number) => mon('dusclops', level, ['splash'], { abilityId: 'pressure' });
    const { engine, state } = start([mon('snorlax', 50, ['swift']), mon('snorlax', 51, ['splash'])], [foeMon(50), foeMon(51)], 'double');
    const r = act(engine, state, fight(), fight(0, { actor: P1 } as Partial<BattleAction>));
    expect(pp(mine(state)) - pp(mine(r.state))).toBe(3);
  });
});

describe('Expansion 1.18: evoluciones', () => {
  const ctx = (patch: Partial<EvolutionContext> = {}): EvolutionContext =>
    ({ timeOfDay: 'day', region: 'regional', mapSection: null, mapId: null, party: [], bagCount: () => 0, moveType: () => undefined, holdEffect: () => undefined, ...patch }) as EvolutionContext;
  const into = (p: PokemonData, trigger: Parameters<typeof evolutionTarget>[2], c = ctx()) => evolutionTarget(p, SPECIES.get(String(p.speciesId))!, trigger, c);

  it('Feebas evoluciona al subir de nivel con 170 de belleza', () => {
    const condition = (beauty: number) => ({ cool: 0, beauty, cute: 0, smart: 0, tough: 0, sheen: 0 });
    expect(into(mon('feebas', 20, ['splash'], { condition: condition(169) }), { kind: 'level_up' })).toBeNull();
    expect(into(mon('feebas', 20, ['splash'], { condition: condition(170) }), { kind: 'level_up' })).toBe('milotic');
  });

  it("Farfetch'd de Galar evoluciona tras dar tres críticos en un combate", () => {
    const p = mon('farfetchd_galar', 20, ['tackle']);
    expect(into(p, { kind: 'battle_end' }, ctx({ criticalHits: () => 2 }))).toBeNull();
    expect(into(p, { kind: 'battle_end' }, ctx({ criticalHits: () => 3 }))).toBe('sirfetchd');
  });

  it('Primeape cuenta las veces que usa Puño Furia', () => {
    const { engine, state } = start([mon('primeape', 40, ['rage_fist'], { evolutionTracker: 19 })], [mon('umbreon', 90, ['splash'])]);
    const after = mine(act(engine, state, fight()).state);
    expect(after.evolutionTracker).toBe(20);
    expect(into(after, { kind: 'level_up' })).toBe('annihilape');
  });
});
