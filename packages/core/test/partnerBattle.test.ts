import { describe, expect, it } from 'vitest';
import { DefaultDamageCalculator, TurnBasedBattleEngine, type BattleSetup, type PokemonData, type Trainer } from '../src';
import { CATALOG, MidRandom, makePokemon } from './helpers';

// FASE 15, tanda 5: combate con pareja (BATTLE_TYPE_MULTI | BATTLE_TYPE_INGAME_PARTNER): el jugador maneja el hueco 0
// con los suyos y la IA el hueco 1 con los del compañero.

const trainer = (name: string): Trainer => ({
  id: `TRAINER_${name}` as never, trainerClass: 'LEADER', name, gender: 'male', party: [], items: [], aiFlags: [], doubleBattle: false, baseReward: 10, sprite: '',
  introText: null, defeatText: null, encounterMusic: null, battleMusic: 'mus_vs_trainer',
});

const PARTNER = trainer('STEVEN');

const setup = (mine: PokemonData[], theirs: PokemonData[], foes: PokemonData[]): BattleSetup => ({
  kind: 'trainer', format: 'double',
  playerParty: [...mine, ...theirs], playerPartner: PARTNER, playerOwners: [...mine.map(() => 0), ...theirs.map(() => 1)],
  opponentParty: foes, opponentTrainer: trainer('MAXIE'), initialWeather: { weather: 'none', turnsLeft: null }, canEscape: false,
});

describe('combate con pareja', () => {
  const engine = new TurnBasedBattleEngine(CATALOG, new DefaultDamageCalculator(), new MidRandom());

  it('sale uno de cada uno: el del jugador en el hueco 0 y el del compañero en el 1', () => {
    const mine = [makePokemon('charmander', 30, ['scratch']), makePokemon('squirtle', 30, ['tackle'])];
    const theirs = [makePokemon('snorlax', 30, ['tackle'])];
    const { state } = engine.start(setup(mine, theirs, [makePokemon('zigzagoon', 10, ['growl']), makePokemon('zigzagoon', 10, ['growl'])]));
    expect(state.sides.player.active.map((b) => b?.pokemonUid)).toEqual([mine[0]!.uid, theirs[0]!.uid]);
    expect(state.sides.player.trainerB?.name).toBe('STEVEN');
  });

  it('el jugador solo elige la acción del hueco 0; la del compañero la pone la IA', () => {
    const mine = [makePokemon('charmander', 30, ['scratch'])];
    const theirs = [makePokemon('snorlax', 30, ['tackle'])];
    const { state } = engine.start(setup(mine, theirs, [makePokemon('zigzagoon', 10, ['growl']), makePokemon('zigzagoon', 10, ['growl'])]));
    const r = engine.submitActions(state, [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const used = r.value.events.filter((e) => e.type === 'battle.move_used').map((e) => (e as { user: { side: string; slot: number } }).user);
    expect(used).toContainEqual({ side: 'player', slot: 1 });
  });

  it('el jugador no puede sacar a los del compañero y estos no ganan experiencia', () => {
    const mine = [makePokemon('charmander', 30, ['scratch']), makePokemon('squirtle', 30, ['tackle'])];
    const theirs = [makePokemon('snorlax', 30, ['tackle']), makePokemon('pikachu', 30, ['tackle'])];
    const { state } = engine.start(setup(mine, theirs, [makePokemon('zigzagoon', 2, ['growl'], { currentHp: 1 }), makePokemon('zigzagoon', 2, ['growl'], { currentHp: 1 })]));
    const switches = engine.legalActions(state, { side: 'player', slot: 0 }).filter((a) => a.kind === 'switch').map((a) => (a as { partyIndex: number }).partyIndex);
    expect(switches).toEqual([1]);
    const r = engine.submitActions(state, [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } }]);
    if (!r.ok) throw new Error(r.error.message);
    const gainers = r.value.events.filter((e) => e.type === 'battle.exp_gained').map((e) => (e as { pokemonUid: string }).pokemonUid);
    expect(gainers.length).toBeGreaterThan(0);
    for (const uid of gainers) expect([mine[0]!.uid, mine[1]!.uid]).toContain(uid);
  });
});
