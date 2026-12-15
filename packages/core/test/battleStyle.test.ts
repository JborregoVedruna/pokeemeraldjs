import { describe, expect, it } from 'vitest';
import { DefaultDamageCalculator, TurnBasedBattleEngine, type BattleSetup, type PokemonData, type Trainer } from '../src';
import { CATALOG, MidRandom, makePokemon } from './helpers';

// FASE 15, tanda 8: OPCIONES > ESTILO DE COMBATE CAMBIO (BattleScript_HandleFaintedMonSingles).

const TRAINER: Trainer = {
  id: 'TRAINER_X' as never, trainerClass: 'YOUNGSTER', name: 'JOEY', gender: 'male', party: [], items: [], aiFlags: [], doubleBattle: false, baseReward: 4, sprite: '',
  introText: null, defeatText: null, encounterMusic: null, battleMusic: 'mus_vs_trainer',
};

const setup = (player: PokemonData[], foes: PokemonData[], shiftStyle: boolean): BattleSetup => ({
  kind: 'trainer', format: 'single', playerParty: player, opponentParty: foes, opponentTrainer: TRAINER,
  initialWeather: { weather: 'none', turnsLeft: null }, canEscape: false, shiftStyle,
});

const fight = { kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } } as const;

describe('estilo de combate', () => {
  const engine = new TurnBasedBattleEngine(CATALOG, new DefaultDamageCalculator(), new MidRandom());
  const mine = () => [makePokemon('charmander', 40, ['scratch']), makePokemon('squirtle', 40, ['tackle'])];
  const foes = () => [makePokemon('zigzagoon', 2, ['growl'], { currentHp: 1 }), makePokemon('wurmple', 2, ['tackle'])];

  it('CAMBIO: al caer el del rival, se ofrece cambiar antes de que saque al siguiente', () => {
    const { state } = engine.start(setup(mine(), foes(), true));
    const r = engine.submitActions(state, [fight]);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.state.phase).toBe('awaiting_shift');
    expect(r.value.events.some((e) => e.type === 'battle.shift_offer')).toBe(true);
    // Cambia por Squirtle y luego sale el siguiente del rival.
    const s = engine.submitShift(r.value.state, 1);
    if (!s.ok) throw new Error(s.error.message);
    expect(s.value.state.phase).toBe('awaiting_actions');
    expect(s.value.state.sides.player.active[0]?.pokemonUid).toBe(r.value.state.sides.player.party[1]!.uid);
    expect(s.value.state.sides.opponent.active[0]?.pokemonUid).toBe(r.value.state.sides.opponent.party[1]!.uid);
  });

  it('CAMBIO sin cambiar, y FIJO: el rival saca al siguiente sin preguntar', () => {
    const { state } = engine.start(setup(mine(), foes(), true));
    const r = engine.submitActions(state, [fight]);
    if (!r.ok) throw new Error(r.error.message);
    const s = engine.submitShift(r.value.state, null);
    expect(s.ok && s.value.state.sides.player.active[0]?.pokemonUid).toBe(r.value.state.sides.player.party[0]!.uid);
    const set = engine.start(setup(mine(), foes(), false));
    const t = engine.submitActions(set.state, [fight]);
    expect(t.ok && t.value.state.phase).toBe('awaiting_actions');
  });

  it('Plegaria Vital: el jugador elige a un debilitado y vuelve con la mitad de PS (no a uno en pie)', () => {
    const party = [makePokemon('charmander', 40, ['scratch']), makePokemon('squirtle', 40, ['tackle'], { currentHp: 0 })];
    const { state } = engine.start(setup(party, foes(), false));
    expect(engine.revive(state, 0).ok).toBe(false);
    const r = engine.revive(state, 1);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.state.sides.player.party[1]!.currentHp).toBe(Math.floor(party[1]!.stats.hp / 2));
  });
});
