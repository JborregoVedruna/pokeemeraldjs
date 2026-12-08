import { describe, expect, it } from 'vitest';
import {
  DefaultDamageCalculator,
  TurnBasedBattleEngine,
  type BattleAction,
  type BattlerRef,
  type BattleSetup,
  type BattleState,
  type DomainEvent,
  type PokemonData,
} from '../src';
import { CATALOG, MidRandom, makePokemon } from './helpers';

const P0: BattlerRef = { side: 'player', slot: 0 };
const P1: BattlerRef = { side: 'player', slot: 1 };
const O0: BattlerRef = { side: 'opponent', slot: 0 };
const O1: BattlerRef = { side: 'opponent', slot: 1 };

const engine = () => new TurnBasedBattleEngine(CATALOG, new DefaultDamageCalculator(), new MidRandom());

const doubleSetup = (player: PokemonData[], opponent: PokemonData[]): BattleSetup => ({
  kind: 'trainer', format: 'double', playerParty: player, opponentParty: opponent, opponentTrainer: null,
  initialWeather: { weather: 'none', turnsLeft: null },
});

const fight = (actor: BattlerRef, target: BattlerRef, moveSlot = 0): BattleAction => ({ kind: 'fight', actor, moveSlot, target });

const used = (events: readonly DomainEvent[]) =>
  events.filter((e): e is Extract<DomainEvent, { type: 'battle.move_used' }> => e.type === 'battle.move_used');

const submit = (e: TurnBasedBattleEngine, state: BattleState, actions: BattleAction[]) => {
  const r = e.submitActions(state, actions);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};

describe('Combates dobles', () => {
  it('salen dos Pokémon por lado y hace falta una acción por cada uno del jugador', () => {
    const e = engine();
    const { state, events } = e.start(doubleSetup(
      [makePokemon('pikachu', 20, ['tackle']), makePokemon('squirtle', 20, ['tackle']), makePokemon('charmander', 20, ['tackle'])],
      [makePokemon('zigzagoon', 20, ['tackle']), makePokemon('poochyena', 20, ['tackle'])],
    ));
    expect(state.sides.player.active).toHaveLength(2);
    expect(state.sides.opponent.active).toHaveLength(2);
    expect(events.filter((x) => x.type === 'battle.pokemon_sent_out')).toHaveLength(4);
    // Falta la acción del segundo.
    expect(e.submitActions(state, [fight(P0, O0)]).ok).toBe(false);
    const t = submit(e, state, [fight(P0, O0), fight(P1, O1)]);
    expect(used(t.events)).toHaveLength(4);
    // No se puede cambiar por uno que ya está en el campo.
    expect(e.legalActions(t.state, P0).some((a) => a.kind === 'switch' && a.partyIndex === 1)).toBe(false);
    expect(e.legalActions(t.state, P0).some((a) => a.kind === 'switch' && a.partyIndex === 2)).toBe(true);
  });

  it('los movimientos de área golpean a los dos rivales (Gruñido) o a todos los demás (Terremoto)', () => {
    const e = engine();
    const { state } = e.start(doubleSetup(
      [makePokemon('pikachu', 30, ['growl']), makePokemon('geodude', 30, ['earthquake'])],
      [makePokemon('zigzagoon', 30, ['splash']), makePokemon('poochyena', 30, ['splash'])],
    ));
    const t = submit(e, state, [fight(P0, O0), fight(P1, O0)]);
    const growl = used(t.events).find((u) => u.moveId === 'growl');
    expect(growl?.targets).toHaveLength(2);
    const quake = used(t.events).find((u) => u.moveId === 'earthquake');
    // Terremoto también da al aliado.
    expect(quake?.targets.map((r) => `${r.side}${r.slot}`).sort()).toEqual(['opponent0', 'opponent1', 'player0']);
    expect(t.state.sides.player.party[0]!.currentHp).toBeLessThan(t.state.sides.player.party[0]!.stats.hp);
  });

  it('si el objetivo ya no está, el movimiento va al otro rival', () => {
    const e = engine();
    const weak = { ...makePokemon('zigzagoon', 5, ['splash']), currentHp: 1 };
    const { state } = e.start(doubleSetup(
      [makePokemon('pikachu', 50, ['tackle']), makePokemon('squirtle', 50, ['tackle'])],
      [weak, makePokemon('poochyena', 50, ['splash']), makePokemon('wurmple', 5, ['splash'])],
    ));
    const t = submit(e, state, [fight(P0, O0), fight(P1, O0)]);
    const tackles = used(t.events).filter((u) => u.moveId === 'tackle');
    expect(tackles[1]?.targets[0]).toEqual(O1);
    // El entrenador saca al tercero en el hueco que queda libre.
    expect(t.state.sides.opponent.active[0]?.pokemonUid).toBe(t.state.sides.opponent.party[2]!.uid);
  });

  it('al debilitarse uno del jugador se pide el sustituto de ese hueco', () => {
    const e = engine();
    const fragile = { ...makePokemon('pikachu', 5, ['splash']), currentHp: 1 };
    const bench = makePokemon('charmander', 30, ['tackle']);
    const { state } = e.start(doubleSetup(
      [fragile, makePokemon('squirtle', 30, ['splash']), bench],
      [makePokemon('geodude', 40, ['tackle']), makePokemon('poochyena', 40, ['tackle'])],
    ));
    const t = submit(e, state, [fight(P0, O0), fight(P1, O0)]);
    if (t.state.phase !== 'awaiting_replacement') return; // la IA podría no haberle dado
    expect(e.submitReplacement(t.state, 1).ok).toBe(false); // ya está en el campo
    const r = e.submitReplacement(t.state, 2);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.state.sides.player.active[0]?.pokemonUid).toBe(bench.uid);
    expect(r.value.state.phase).toBe('awaiting_actions');
  });

  it('dos entrenadores: cada uno saca a los suyos en su hueco', () => {
    const e = engine();
    const a1 = { ...makePokemon('zigzagoon', 5, ['splash']), currentHp: 1 };
    const a2 = makePokemon('wurmple', 5, ['splash']);
    const b1 = makePokemon('poochyena', 50, ['splash']);
    const b2 = makePokemon('geodude', 50, ['splash']);
    const { state } = e.start({
      ...doubleSetup([makePokemon('pikachu', 50, ['tackle']), makePokemon('squirtle', 50, ['tackle'])], [a1, a2, b1, b2]),
      opponentOwners: [0, 0, 1, 1],
    });
    // Salen el primero de cada uno.
    expect(state.sides.opponent.active.map((b) => b?.pokemonUid)).toEqual([a1.uid, b1.uid]);
    // El primer entrenador no puede cambiar por los del segundo.
    expect(e.legalActions(state, O0).some((a) => a.kind === 'switch' && a.partyIndex >= 2)).toBe(false);
    const t = submit(e, state, [fight(P0, O0), fight(P1, O1)]);
    // Cae el de A: lo sustituye el otro de A (no uno de B).
    expect(t.state.sides.opponent.active[0]?.pokemonUid).toBe(a2.uid);
  });
});
