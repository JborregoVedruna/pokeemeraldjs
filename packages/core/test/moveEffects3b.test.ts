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

/** Efectos de movimientos de la tanda 3b: cambios a mitad de turno, campos, salas y el resto de efectos. */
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
const replace = (e: TurnBasedBattleEngine, state: BattleState, index: number) => {
  const r = e.submitReplacement(state, index);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const messages = (events: readonly DomainEvent[]) => events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : []));
const activeUid = (s: BattleState, side: 'player' | 'opponent' = 'player') => s.sides[side].active[0]?.pokemonUid;
const mon = (s: BattleState, side: 'player' | 'opponent', uid: unknown) => s.sides[side].party.find((p) => p.uid === uid)!;

describe('Efectos de movimientos (tanda 3b)', () => {
  it('Ida y Vuelta: tras golpear se elige quién entra y el turno sigue', () => {
    const e = engine();
    const second = makePokemon('geodude', 20, ['tackle']);
    const t = submit(e, start(e, [makePokemon('pikachu', 40, ['u_turn']), second], [makePokemon('snorlax', 40, ['tackle'])]));
    expect(t.state.phase).toBe('awaiting_switch');
    expect(t.state.sides.opponent.party[0]!.currentHp).toBeLessThan(t.state.sides.opponent.party[0]!.stats.hp);
    const t2 = replace(e, t.state, 1);
    expect(activeUid(t2.state)).toBe(second.uid);
    // El rival (más lento) ataca después al que ha entrado.
    expect(mon(t2.state, 'player', second.uid).currentHp).toBeLessThan(second.stats.hp);
    expect(t2.state.phase).toBe('awaiting_actions');
    expect(t2.state.pending).toBeUndefined();
  });

  it('Relevo pasa las subidas de estadísticas al que entra', () => {
    const e = engine();
    const second = makePokemon('geodude', 20, ['tackle']);
    const t = submit(e, start(e, [makePokemon('pikachu', 40, ['swords_dance', 'baton_pass']), second], [makePokemon('zigzagoon', 5, ['splash'])]));
    const t2 = submit(e, t.state, fight(1));
    expect(t2.state.phase).toBe('awaiting_switch');
    const t3 = replace(e, t2.state, 1);
    expect(t3.state.sides.player.active[0]!.stages.attack).toBe(2);
  });

  it('Espacio Raro: el más lento actúa primero', () => {
    const e = engine();
    const slow = makePokemon('snorlax', 40, ['trick_room', 'tackle']);
    const t = submit(e, start(e, [slow], [makePokemon('pikachu', 40, ['tackle'])]));
    expect(messages(t.events)).toContain('STRINGID_PKMNTWISTEDDIMENSIONS');
    const t2 = submit(e, t.state, fight(1));
    const used = t2.events.flatMap((x) => (x.type === 'battle.move_used' ? [x.user.side] : []));
    expect(used[0]).toBe('player');
  });

  it('Transformación copia especie, movimientos (5 PP) y lo devuelve todo al retirarse', () => {
    const e = engine();
    const ditto = makePokemon('ditto', 30, ['transform']);
    const second = makePokemon('geodude', 20, ['tackle']);
    const t = submit(e, start(e, [ditto, second], [makePokemon('pikachu', 30, ['thunder_shock'])]));
    const now = mon(t.state, 'player', ditto.uid);
    expect(now.speciesId).toBe('pikachu');
    expect(now.moves.map((m) => [m.moveId, m.pp])).toEqual([['thunder_shock', 5]]);
    expect(messages(t.events)).toContain('STRINGID_PKMNTRANSFORMEDINTO');
    const t2 = submit(e, t.state, { kind: 'switch', actor: PLAYER, partyIndex: 1 });
    const back = mon(t2.state, 'player', ditto.uid);
    expect(back.speciesId).toBe('ditto');
    expect(back.moves.map((m) => m.moveId)).toEqual(['transform']);
  });

  it('Liofilización es supereficaz contra los de tipo Agua', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('pikachu', 40, ['freeze_dry'])], [makePokemon('squirtle', 40, ['splash'])]));
    expect(messages(t.events)).toContain('super_effective');
  });

  it('Campo de Hierba cura 1/16 al final del turno a los que pisan el suelo', () => {
    const e = engine();
    const base = makePokemon('snorlax', 40, ['grassy_terrain']);
    const hurt = { ...base, currentHp: base.stats.hp - 40 };
    const t = submit(e, start(e, [hurt], [makePokemon('zigzagoon', 5, ['splash'])]));
    expect(messages(t.events)).toContain('STRINGID_TERRAINBECOMESGRASSY');
    expect(messages(t.events)).toContain('STRINGID_GRASSYTERRAINHEALS');
    expect(t.state.sides.player.party[0]!.currentHp).toBe(hurt.currentHp + Math.floor(base.stats.hp / 16));
  });

  it('Gravedad: Salpicadura no se puede usar', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('snorlax', 40, ['gravity'])], [makePokemon('magikarp', 10, ['splash'])]));
    // El Magikarp (más lento) ya no puede usar Salpicadura ese mismo turno; luego solo le queda Forcejeo.
    expect(messages(t.events)).toContain('STRINGID_GRAVITYINTENSIFIED');
    expect(messages(t.events)).toContain('STRINGID_GRAVITYPREVENTSUSAGE');
    expect(e.legalActions(t.state, OPPONENT).flatMap((a) => (a.kind === 'fight' ? [a.moveSlot] : []))).toEqual([-1]);
  });

  it('Barrera Espinosa: el que la toca pierde 1/8', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('snorlax', 40, ['spiky_shield'])], [makePokemon('zigzagoon', 30, ['tackle'])]));
    const z = t.state.sides.opponent.party[0]!;
    expect(z.currentHp).toBe(z.stats.hp - Math.floor(z.stats.hp / 8));
    expect(messages(t.events)).toContain('STRINGID_PKMNHURTSWITH');
  });

  it('Anegar lo vuelve de tipo Agua (y la electricidad le hace más)', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('pikachu', 40, ['soak', 'thunder_shock'])], [makePokemon('geodude', 40, ['splash'])]));
    expect(t.state.sides.opponent.active[0]!.vol?.['types']).toBe('water');
    const t2 = submit(e, t.state, fight(1));
    expect(messages(t2.events)).toContain('super_effective');
  });

  it('Anticura impide elegir movimientos que curan; Sellar los que comparte', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('snorlax', 40, ['recover', 'tackle'])], [makePokemon('pikachu', 50, ['heal_block'])]));
    expect(e.legalActions(t.state, PLAYER).flatMap((a) => (a.kind === 'fight' ? [a.moveSlot] : []))).toEqual([1]);
    const e2 = engine();
    const t2 = submit(e2, start(e2, [makePokemon('snorlax', 40, ['tackle', 'splash'])], [makePokemon('pikachu', 50, ['tackle', 'imprison'])]));
    expect(e2.legalActions(t2.state, PLAYER).flatMap((a) => (a.kind === 'fight' ? [a.moveSlot] : []))).toEqual([1]);
  });

  it('Deseo Cura: el que entra en su sitio sale con todos los PS', () => {
    const e = engine();
    const second = makePokemon('geodude', 20, ['tackle']);
    const hurt = { ...second, currentHp: 5 };
    const t = submit(e, start(e, [makePokemon('pikachu', 40, ['healing_wish']), hurt], [makePokemon('zigzagoon', 5, ['splash'])]));
    expect(t.state.phase).toBe('awaiting_replacement');
    const t2 = replace(e, t.state, 1);
    expect(mon(t2.state, 'player', second.uid).currentHp).toBe(second.stats.hp);
    expect(messages(t2.events)).toContain('STRINGID_HEALINGWISHCAMETRUE');
  });

  it('Esquema copia para siempre el último movimiento del objetivo', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('snorlax', 40, ['sketch', 'tackle'])], [makePokemon('pikachu', 50, ['thunder_shock'])]));
    // El rival es más rápido: ya ha usado Impactrueno cuando Snorlax hace el Esquema.
    expect(t.state.sides.player.party[0]!.moves.map((m) => m.moveId)).toEqual(['thunder_shock', 'tackle']);
  });

  it('Plancha Corporal usa la Defensa: más daño con más Defensa', () => {
    const a = engine();
    const b = engine();
    const user = makePokemon('geodude', 40, ['body_press']);
    const target = () => makePokemon('snorlax', 50, ['splash']);
    const plain = submit(a, start(a, [user], [target()]));
    const boosted = submit(b, start(b, [{ ...user, stats: { ...user.stats, defense: user.stats.defense * 2 } }], [target()]));
    const dmg = (s: BattleState) => s.sides.opponent.party[0]!.stats.hp - s.sides.opponent.party[0]!.currentHp;
    expect(dmg(boosted.state)).toBeGreaterThan(dmg(plain.state));
  });
});
