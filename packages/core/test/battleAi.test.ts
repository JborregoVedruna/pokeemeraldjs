import { describe, expect, it } from 'vitest';
import {
  AiMind,
  BattleDraft,
  DefaultDamageCalculator,
  SeededRandom,
  TrainerId,
  TurnBasedBattleEngine,
  type BattleAction,
  type BattleState,
  type PokemonData,
  type Trainer,
  type TrainerAiFlag,
} from '../src';
import { CATALOG, makePokemon } from './helpers';

/** La IA por puntuaciones de los entrenadores (battle_ai_main.c, battle_ai_switch.c). */
const BASIC: readonly TrainerAiFlag[] = ['check_bad_move', 'try_to_faint', 'check_viability'];
const trainer = (aiFlags: readonly TrainerAiFlag[]): Trainer => ({
  id: TrainerId('t'), trainerClass: 'YOUNGSTER', name: 'TESTER', gender: 'male', party: [], items: [], aiFlags,
  doubleBattle: false, baseReward: 16, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '',
});
const withAbility = (mon: PokemonData, ability: string): PokemonData => ({ ...mon, abilityId: ability as PokemonData['abilityId'] });
const engine = (seed: number) => new TurnBasedBattleEngine(CATALOG, new DefaultDamageCalculator(), new SeededRandom(seed));
const start = (e: TurnBasedBattleEngine, mine: PokemonData[], theirs: PokemonData[], flags: readonly TrainerAiFlag[], format: 'single' | 'double' = 'single') =>
  e.start({ kind: 'trainer', format, playerParty: mine, opponentParty: theirs, opponentTrainer: trainer(flags), initialWeather: { weather: 'none', turnsLeft: null } }).state;
const wait = (slot = 0): BattleAction => ({ kind: 'fight', actor: { side: 'player', slot }, moveSlot: 0, target: { side: 'opponent', slot: 0 } });
const turn = (e: TurnBasedBattleEngine, state: BattleState, actions: BattleAction[] = [wait()]) => {
  const r = e.submitActions(state, actions);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
/** Lo que hace el rival el primer turno, con muchas semillas: cuántas veces cada movimiento (o `switch`). */
const choices = (mine: PokemonData[], theirs: PokemonData[], flags: readonly TrainerAiFlag[], tune: (s: BattleState) => BattleState = (s) => s, runs = 40): Record<string, number> => {
  const count: Record<string, number> = {};
  for (let seed = 1; seed <= runs; seed++) {
    const e = engine(seed);
    const { events } = turn(e, tune(start(e, mine, theirs, flags)));
    const used = events.find((x) => (x.type === 'battle.move_used' && x.user.side === 'opponent') || (x.type === 'battle.message' && x.key === 'trainer_withdrew'));
    const switched = events.some((x) => x.type === 'battle.pokemon_sent_out' && x.at.side === 'opponent');
    const key = switched ? 'switch' : used?.type === 'battle.move_used' ? String(used.moveId) : 'none';
    count[key] = (count[key] ?? 0) + 1;
  }
  return count;
};
const only = (count: Record<string, number>): string[] => Object.keys(count).sort();
const idle = (id = 'snorlax', level = 50): PokemonData => makePokemon(id, level, ['splash']);

describe('IA por puntuaciones', () => {
  it('sin banderas elige cualquiera; con AI_CHECK_BAD_MOVE descarta lo que no sirve', () => {
    const foe = makePokemon('pikachu', 50, ['thunder_shock', 'quick_attack']);
    expect(only(choices([withAbility(idle('geodude'), 'sturdy')], [foe], []))).toEqual(['quick_attack', 'thunder_shock']);
    expect(only(choices([withAbility(idle('geodude'), 'sturdy')], [foe], ['check_bad_move']))).toEqual(['quick_attack']);
  });

  it('en el combate que guía el profesor, el rival ataca al azar aunque tenga banderas', () => {
    const foe = makePokemon('pikachu', 50, ['thunder_shock', 'quick_attack']);
    const guided = (state: BattleState): BattleState => ({ ...state, field: { ...state.field, coach: JSON.stringify({ start: ['a', 'b', 'c'], damage: 'd', stats: 's', hp: 'h' }) } });
    expect(only(choices([withAbility(idle('geodude'), 'sturdy')], [foe], ['check_bad_move'], guided))).toEqual(['quick_attack', 'thunder_shock']);
  });

  it('no paraliza a quien ya tiene un estado ni a un Eléctrico', () => {
    const foe = makePokemon('snorlax', 30, ['thunder_wave', 'tackle']);
    const poisoned = { ...idle(), status: { kind: 'poison' as const } };
    expect(only(choices([poisoned], [foe], ['check_bad_move']))).toEqual(['tackle']);
    expect(only(choices([idle('pikachu')], [foe], ['check_bad_move']))).toEqual(['tackle']);
    expect(only(choices([idle()], [foe], ['check_bad_move']))).toEqual(['tackle', 'thunder_wave']);
  });

  it('no sigue subiendo lo que está al tope ni pone el clima que ya hay', () => {
    const foe = makePokemon('squirtle', 30, ['swords_dance', 'tackle', 'rain_dance']);
    const tune = (s: BattleState): BattleState => {
      const active = s.sides.opponent.active[0]!;
      return { ...s, weather: { weather: 'rain', turnsLeft: 5 }, sides: { ...s.sides, opponent: { ...s.sides.opponent, active: [{ ...active, stages: { ...active.stages, attack: 6 } }] } } };
    };
    expect(only(choices([idle()], [foe], ['check_bad_move'], tune))).toEqual(['tackle']);
  });

  it('AI_TRY_TO_FAINT: si puede debilitarlo, lo hace (y mejor con el que va antes)', () => {
    const foe = makePokemon('snorlax', 60, ['growl', 'tackle', 'swords_dance']);
    expect(only(choices([idle('pikachu', 20)], [foe], ['check_bad_move', 'try_to_faint']))).toEqual(['tackle']);
    // Más lento que Pikachu: el de prioridad lo tumba antes.
    const quick = makePokemon('snorlax', 60, ['headbutt', 'quick_attack']);
    expect(only(choices([idle('pikachu', 50)].map((p) => ({ ...p, currentHp: 5 })), [quick], BASIC))).toEqual(['quick_attack']);
  });

  it('AI_CHECK_VIABILITY: de los de daño, el que lo debilita en menos golpes; a igualdad, el más preciso', () => {
    const foe = makePokemon('charmander', 50, ['ember', 'flamethrower', 'scratch']);
    expect(only(choices([idle('bulbasaur', 60)], [foe], BASIC))).toEqual(['flamethrower']);
    const weak = { ...idle('bulbasaur', 20), currentHp: 8 };
    expect(only(choices([weak], [makePokemon('charmander', 50, ['fire_blast', 'flamethrower'])], BASIC))).toEqual(['flamethrower']);
  });

  it('se cura cuando le hace falta y no con los PS casi llenos', () => {
    const foe = makePokemon('snorlax', 50, ['recover', 'tackle']);
    expect(only(choices([idle()], [{ ...foe, currentHp: foe.stats.hp - 2 }], BASIC))).toEqual(['tackle']);
    const hurt = choices([idle()], [{ ...foe, currentHp: Math.floor(foe.stats.hp * 0.3) }], BASIC);
    expect(hurt['recover'] ?? 0).toBeGreaterThan(5);
  });

  it('AI_FORCE_SETUP_FIRST_TURN: el primer turno prefiere prepararse', () => {
    const foe = makePokemon('snorlax', 30, ['tackle', 'reflect']);
    expect(only(choices([idle()], [foe], ['check_bad_move', 'force_setup_first_turn']))).toEqual(['reflect']);
  });

  it('solo sabe de los movimientos del jugador que ha visto usar', () => {
    const e = engine(3);
    const mine = makePokemon('snorlax', 40, ['splash', 'body_slam']);
    const state = start(e, [mine], [makePokemon('snorlax', 40, ['splash'])], BASIC);
    expect(Object.keys(state.field ?? {}).some((k) => k.startsWith('seenMoves:'))).toBe(false);
    const next = turn(e, state).state;
    expect(next.field?.[`seenMoves:${mine.uid}`]).toBe('splash');
  });

  it('cambia si nada de lo que tiene afecta al rival', () => {
    const foes = [makePokemon('snorlax', 40, ['tackle', 'body_slam']), makePokemon('charmander', 40, ['ember'])];
    expect(only(choices([withAbility(idle('gastly', 40), 'levitate')], foes, ['check_bad_move']))).toEqual(['switch']);
  });

  it('al sustituir al caído elige al que resiste al rival y le pega fuerte', () => {
    const e = engine(5);
    const mine = makePokemon('charmander', 60, ['flamethrower']);
    const foes = [makePokemon('wurmple', 5, ['tackle']), makePokemon('bulbasaur', 40, ['vine_whip']), makePokemon('squirtle', 40, ['water_gun']), makePokemon('zigzagoon', 40, ['tackle'])];
    const t = turn(e, start(e, [mine], foes, BASIC));
    expect(t.state.sides.opponent.active[0]!.pokemonUid).toBe(foes[2]!.uid);
  });

  it('en dobles no tumba a su compañero con un Terremoto y ataca al que cae antes', () => {
    const quake = makePokemon('snorlax', 60, ['earthquake', 'tackle']);
    const ally = makePokemon('pikachu', 10, ['splash']);
    for (let seed = 1; seed <= 20; seed++) {
      const e = engine(seed);
      const s = start(e, [idle(), idle('bulbasaur')], [quake, ally], BASIC, 'double');
      const { events } = turn(e, s, [wait(0), wait(1)]);
      const used = events.find((x) => x.type === 'battle.move_used' && x.user.side === 'opponent' && x.user.slot === 0);
      expect(used?.type === 'battle.move_used' ? String(used.moveId) : '').toBe('tackle');
    }
  });

  it('pensar no gasta PS, PP ni deja mensajes: solo cambia lo que hace el movimiento elegido', () => {
    const e = engine(9);
    const foe = makePokemon('snorlax', 50, ['splash']);
    const { state, events } = turn(e, start(e, [idle()], [foe], BASIC));
    expect(state.sides.opponent.party[0]!.currentHp).toBe(foe.currentHp);
    expect(events.filter((x) => x.type === 'battle.move_used').length).toBe(2);
  });
});

describe('Lo que sabe y adivina la IA (AI_FLAG_OMNISCIENT, _PREDICT_*, _ASSUME_*…)', () => {
  const levitator = (): PokemonData => withAbility(idle('gastly', 40), 'levitate');

  it('AI_FLAG_OMNISCIENT y AI_FLAG_ABILITY_OMNISCIENCE: conoce la habilidad sin haberla visto', () => {
    const foe = makePokemon('snorlax', 40, ['earthquake', 'tackle']);
    const mine = withAbility(idle('snorlax', 60), 'levitate');
    expect(only(choices([mine], [foe], BASIC))).toEqual(['earthquake']);
    for (const flag of ['omniscient', 'ability_omniscience'] as const) expect(only(choices([mine], [foe], [...BASIC, flag]))).toEqual(['tackle']);
  });

  it('AI_FLAG_PREDICT_MOVE: Golpe Bajo, menos si espera que no ataque', () => {
    // Golpe Bajo solo sirve contra quien ataca: el que adivina ve que el otro solo puede chapotear.
    const foe = makePokemon('snorlax', 40, ['sucker_punch', 'tackle']);
    const blind = choices([idle('snorlax', 60)], [foe], [...BASIC, 'omniscient'])['sucker_punch'] ?? 0;
    const seer = choices([idle('snorlax', 60)], [foe], [...BASIC, 'omniscient', 'predict_move'])['sucker_punch'] ?? 0;
    expect(seer).toBeLessThan(blind);
  });

  it('AI_FLAG_PP_STALL_PREVENTION: deja de insistir con lo que el jugador esquiva cambiando', () => {
    const mine = [idle('pikachu', 40), levitator()];
    const foe = makePokemon('snorlax', 40, ['earthquake', 'rock_slide']);
    const tune = (s: BattleState): BattleState => ({ ...s, field: { ...s.field, [`stallMons:${mine[1]!.uid}`]: 3 } });
    const plain = choices(mine, [foe], BASIC, tune);
    const wary = choices(mine, [foe], [...BASIC, 'pp_stall_prevention'], tune);
    expect(plain['earthquake'] ?? 0).toBe(40);
    expect(wary['rock_slide'] ?? 0).toBeGreaterThan(20);
  });

  it('apunta a quien sacó el jugador para que el golpe no le hiciera nada', () => {
    const mine = [idle('pikachu', 40), levitator()];
    const e = engine(1);
    const state = start(e, mine, [makePokemon('snorlax', 40, ['earthquake'])], BASIC);
    const next = turn(e, state, [{ kind: 'switch', actor: { side: 'player', slot: 0 }, partyIndex: 1 }]).state;
    expect(next.field?.[`stallMons:${mine[1]!.uid}`]).toBe(1);
  });

  it('AI_FLAG_ATTACKS_PARTNER: puede ir a por el de su lado', () => {
    const mine = [idle('snorlax', 60), idle('snorlax', 60)];
    const foes = [makePokemon('pikachu', 60, ['thunderbolt']), { ...makePokemon('squirtle', 10, ['splash']) }];
    const hitsAlly = (flags: readonly TrainerAiFlag[]): number => {
      let n = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const e = engine(seed);
        const { events } = turn(e, start(e, mine, foes, flags, 'double'), [wait(0), wait(1)]);
        if (events.some((x) => x.type === 'battle.pokemon_fainted' && x.at.side === 'opponent')) n++;
      }
      return n;
    };
    expect(hitsAlly(BASIC)).toBe(0);
    expect(hitsAlly([...BASIC, 'attacks_partner'])).toBe(20);
  });

  it('AI_FLAG_SMART_MON_CHOICES: tras caer uno, saca al que gana el uno contra uno', () => {
    const mine = [makePokemon('charmander', 50, ['flamethrower'])];
    const foes = [{ ...makePokemon('bulbasaur', 5, ['splash']), currentHp: 1 }, makePokemon('squirtle', 60, ['surf']), makePokemon('bulbasaur', 50, ['tackle'])];
    const e = engine(2);
    const { events } = turn(e, start(e, mine, foes, [...BASIC, 'smart_mon_choices', 'omniscient']));
    const sent = events.find((x) => x.type === 'battle.pokemon_sent_out' && x.at.side === 'opponent');
    expect(sent?.type === 'battle.pokemon_sent_out' ? String(sent.pokemon.speciesId) : null).toBe('squirtle');
  });

  it('AI_FLAG_DEEP_PARTNER_THINKING: elige pensando en lo que haría entonces su compañero', () => {
    const mine = [idle('snorlax', 60), idle('snorlax', 60)];
    // El primero sabe Refuerzo y el segundo solo ataca: con la bandera sigue eligiendo algo legal, y los dos deciden.
    const foes = [makePokemon('pikachu', 60, ['thunderbolt', 'growl']), makePokemon('squirtle', 60, ['surf', 'splash'])];
    const run = (flags: readonly TrainerAiFlag[], seed: number): string[] => {
      const e = engine(seed);
      const { events } = turn(e, start(e, mine, foes, flags, 'double'), [wait(0), wait(1)]);
      return events.flatMap((x) => (x.type === 'battle.move_used' && x.user.side === 'opponent' ? [String(x.moveId)] : []));
    };
    for (let seed = 1; seed <= 10; seed++) expect(run([...BASIC, 'deep_partner_thinking'], seed).sort()).toEqual(['surf', 'thunderbolt']);
    // En individuales no cambia nada.
    expect(only(choices([idle('snorlax', 60)], [foes[0]!], [...BASIC, 'deep_partner_thinking']))).toEqual(['thunderbolt']);
  });

  it('AI_FLAG_KNOW_OPPONENT_PARTY: sabe la especie de todos; el resto, por lo visto o por sus otras banderas', () => {
    const mine = [{ ...idle('pikachu', 40), heldItemId: 'leftovers' as never }, { ...levitator(), currentHp: 0 }];
    const e = engine(1);
    const { state } = turn(e, start(e, mine, [makePokemon('snorlax', 20, ['splash'])], []));
    const known = (...flags: TrainerAiFlag[]) => AiMind.partyKnowledge(new BattleDraft(state), { side: 'opponent', slot: 0 }, new Set(flags));
    expect(known().map((m) => m.speciesId)).toEqual(['pikachu', null]);
    expect(known()[0]).toEqual({ partyIndex: 0, fainted: false, speciesId: 'pikachu', abilityId: null, heldItemId: null, moves: ['splash'] });
    expect(known('know_opponent_party').map((m) => [m.speciesId, m.fainted, m.abilityId])).toEqual([['pikachu', false, null], ['gastly', true, null]]);
    expect(known('ability_omniscience', 'item_omniscience', 'move_omniscience')[0]).toMatchObject({ abilityId: String(mine[0]!.abilityId), heldItemId: 'leftovers' });
    expect(known('omniscient')[1]).toMatchObject({ speciesId: 'gastly', abilityId: 'levitate', heldItemId: null, moves: ['splash'] });
  });

  it('AI_FLAG_PREDICT_SWITCH: contra uno que se retiraría, prepara el terreno', () => {
    const mine = [makePokemon('charmander', 50, ['ember']), makePokemon('bulbasaur', 50, ['razor_leaf'])];
    const foe = makePokemon('squirtle', 50, ['spikes', 'tackle']);
    const flags = [...BASIC, 'omniscient', 'smart_switching', 'predict_switch', 'predict_incoming_mon', 'predict_move'] as const;
    expect(Object.values(choices(mine, [foe], flags)).reduce((a, b) => a + b, 0)).toBe(40);
  });
});
