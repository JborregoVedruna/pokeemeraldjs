import { describe, expect, it } from 'vitest';
import { DefaultDamageCalculator, TurnBasedBattleEngine, type BattleSetup, type BattleState, type DomainEvent } from '../src';
import { arenaCategory, arenaMindDelta, arenaSkillDelta } from '../src/domain/services/impl/battle/ArenaStyle';
import { CATALOG, MidRandom, makePokemon } from './helpers';

// FASE 23, tanda 5: la Arena Batalla (battle_arena.c): tres turnos, mente, técnica y cuerpo.

const msg = (key: string): DomainEvent => ({ type: 'battle.message', battleId: 'b' as never, key, params: {} });

describe('Arena Batalla: puntos', () => {
  it('mente: los dañinos suman, Protección/Aguante/Sorpresa restan, Contraataque y los de estado nada', () => {
    const move = (kind: string, category: string) => ({ effect: { kind }, category }) as never;
    expect(arenaMindDelta(move('hit', 'physical'))).toBe(1);
    expect(arenaMindDelta(move('protect', 'status'))).toBe(-1);
    expect(arenaMindDelta(move('first_turn_only', 'physical'))).toBe(-1);
    expect(arenaMindDelta(move('reflect_damage', 'physical'))).toBe(0);
    expect(arenaMindDelta(move('growl', 'status'))).toBe(0);
  });

  it('técnica: muy eficaz +2, poco eficaz −1, sin efecto −2, fallo 0, protegido 0 y normal +1', () => {
    expect(arenaSkillDelta([msg('super_effective')], true)).toBe(2);
    expect(arenaSkillDelta([msg('not_very_effective')], true)).toBe(-1);
    expect(arenaSkillDelta([msg('doesnt_affect')], true)).toBe(-2);
    expect(arenaSkillDelta([{ type: 'battle.move_missed' } as never], true)).toBe(0);
    expect(arenaSkillDelta([msg('protected')], true)).toBe(0);
    expect(arenaSkillDelta([], true)).toBe(1);
    expect(arenaSkillDelta([], false)).toBe(0);
    expect(arenaCategory(3, 1)).toBe(2);
    expect(arenaCategory(1, 1)).toBe(1);
  });
});

describe('Arena Batalla: el juicio', () => {
  it('sin cambios; al tercer turno con los dos en pie, juicio y cae el que pierde', () => {
    const engine = new TurnBasedBattleEngine(CATALOG, new DefaultDamageCalculator(), new MidRandom());
    const trainer = { id: 'T' as never, trainerClass: 'X', name: 'RIVAL', gender: 'male', party: [], items: [], aiFlags: [], doubleBattle: false, baseReward: 0, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '' } as never;
    const setup: BattleSetup = {
      kind: 'trainer', format: 'single', playerParty: [makePokemon('snorlax', 10, ['tackle']), makePokemon('pikachu', 50)],
      opponentParty: [makePokemon('snorlax', 100, ['growl']), makePokemon('pikachu', 50)], opponentTrainer: trainer,
      initialWeather: { weather: 'none', turnsLeft: null }, canEscape: false, arena: true, playerName: 'LEO',
    };
    let { state, events } = engine.start(setup);
    expect(events.some((e) => e.type === 'battle.message' && e.key === 'STRINGID_REF_COMMENCE_BATTLE')).toBe(true);
    expect(engine.legalActions(state, { side: 'player', slot: 0 }).some((a) => a.kind === 'switch')).toBe(false);
    let all: DomainEvent[] = [];
    for (let turn = 0; turn < 3 && state.phase === 'awaiting_actions'; turn++) {
      const r = engine.submitActions(state, [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } }]);
      if (!r.ok) throw new Error(r.error.message);
      state = r.value.state as BattleState;
      all = [...all, ...r.value.events];
    }
    const judgment = all.find((e) => e.type === 'battle.arena_judgment');
    expect(judgment && judgment.type === 'battle.arena_judgment' ? judgment.playerScore : -1).toBeGreaterThan(3);
    expect(all.some((e) => e.type === 'battle.message' && e.key === 'STRINGID_DEFEATEDOPPONENTBYREFEREE')).toBe(true);
    expect(state.sides.opponent.party[0]?.currentHp).toBe(0);
  });
});
