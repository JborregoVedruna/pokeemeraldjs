import { describe, expect, it } from 'vitest';
import { BattleDraft, DefaultDamageCalculator, TurnBasedBattleEngine, type BattleAction, type BattlerRef, type BattleState, type PokemonData, type TrainerAiFlag } from '../src';
import { AiMind, STEADY_RANDOM } from '../src/domain/services/impl/battle/AiMind';
import { AiScoring } from '../src/domain/services/impl/battle/AiScoring';
import { attacksPartner, hpAware, predictSwitch, preferBatonPass, tryTo2hko } from '../src/domain/services/impl/battle/AiTempers';
import { AiViability } from '../src/domain/services/impl/battle/AiViability';
import type { BattleAi } from '../src/domain/services/impl/battle/BattleAi';
import { Always, calm, CAT, mon, MOVES, play } from './battlePlay';

/** Las notas de la IA vistas de una en una: la misma mente del combate, sin jugar el turno. */
const ME: BattlerRef = { side: 'opponent', slot: 0 };
const FOE: BattlerRef = { side: 'player', slot: 0 };
const ALLY: BattlerRef = { side: 'opponent', slot: 1 };
const move = (id: string) => MOVES.get(id)!;
type Tools = ConstructorParameters<typeof AiMind>[0];
interface Table { readonly flags?: readonly TrainerAiFlag[]; readonly double?: boolean; readonly random?: Always; readonly tune?: (draft: BattleDraft) => void }
/** Un combate recién empezado visto por el rival, que lo sabe todo. */
const table = (theirs: PokemonData[], mine: PokemonData[], { flags = [], double = false, random = new Always(0), tune = () => {} }: Table = {}) => {
  const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), random);
  const { state } = engine.start({ kind: 'trainer', format: double ? 'double' : 'single', playerParty: mine, opponentParty: theirs, opponentTrainer: { id: 'T', trainerClass: 'LASS', name: 'ANA', gender: 'female', party: [], items: [], aiFlags: ['omniscient', ...flags], doubleBattle: double, baseReward: 0, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '' } as never, initialWeather: { weather: 'none', turnsLeft: null } });
  const draft = new BattleDraft(state);
  tune(draft);
  const inside = engine as unknown as { ai: BattleAi; shouldUseZMove(d: BattleDraft, a: BattleAction): boolean };
  const tools = (inside.ai as unknown as { tools: Tools }).tools;
  const mind = new AiMind(tools, draft, ME, new Set<TrainerAiFlag>(['omniscient', ...flags]));
  return { engine: inside, draft, mind, tools, viability: (id: string, foe = FOE) => new AiViability(mind).score(move(id), foe) };
};
/** Uno contra uno: los movimientos de cada uno y cómo están. */
const versus = (mine: string[], theirs: string[] = calm, options: Table & { me?: Parameters<typeof mon>[2] & { id?: string }; foe?: Parameters<typeof mon>[2] & { id?: string }; bench?: PokemonData[] } = {}) =>
  table([mon(options.me?.id ?? 'snorlax', mine, options.me), ...(options.bench ?? [])], [mon(options.foe?.id ?? 'snorlax', theirs, options.foe)], options);

describe('formas de ser de la IA', () => {
  it('AI_TryTo2HKO: cuantos menos golpes, mejor', () => {
    const at = (level: number) => tryTo2hko(versus(['tackle'], calm, { me: { level: 60 }, foe: { level } }).mind, move('tackle'), FOE);
    expect([at(2), at(100)]).toEqual([4, 0]);
  });

  it('AI_HPAware: lo que no pega con los PS que quedan', () => {
    const score = (id: string, hp = 1, foe = 1) => { const { mind } = versus([id], calm, { me: { hp }, foe: { hp: foe } }); return hpAware(mind, move(id), FOE); };
    expect([score('recover'), score('memento'), score('swords_dance')]).toEqual([-2, -2, 0]);
    expect([score('swords_dance', 0.5), score('growl', 0.5), score('reflect', 0.5), score('belly_drum', 0.5)]).toEqual([-2, -2, -2, -2]);
    expect([score('rain_dance', 0.2), score('rain_dance', 0.5)]).toEqual([-2, 0]);
    // Según los del otro.
    expect([score('growl', 1, 0.2), score('growl', 1, 0.5), score('poison_powder', 1, 0.5)]).toEqual([-2, -2, -2]);
    expect(score('tackle', 1, 0.01)).toBe(2);
  });

  it('AI_PreferBatonPass: prepararse, y relevar con lo ganado', () => {
    const bench = [mon('chansey', calm)];
    const score = (id: string, tune: (d: BattleDraft) => void = () => {}, hp = 1) => preferBatonPass(versus(['baton_pass', id], ['protect'], { bench, tune, me: { hp } }).mind, move(id), FOE);
    expect(preferBatonPass(versus(['baton_pass']).mind, move('swords_dance'), FOE)).toBe(0);
    expect([score('swords_dance'), score('ingrain'), score('aqua_ring'), score('protect'), score('growl')]).toEqual([3, 2, 2, 2, 0]);
    expect(score('baton_pass')).toBe(0);
    const ready = (d: BattleDraft): void => { d.setVol(ME, 'ingrain', 1); d.setVol(ME, 'aquaRing', 1); d.updateBattler(ME, { stages: { ...d.battler(ME)!.stages, attack: 2, speed: 1, defense: -1 } }); };
    // Arraigado no puede irse… salvo con Relevo, que sí: dos por el arraigo y una por cada subida de más.
    expect([score('ingrain', (d) => d.setVol(ME, 'aquaRing', 1)), score('aqua_ring', (d) => d.setVol(ME, 'aquaRing', 1))]).toEqual([2, 0]);
    expect(score('baton_pass', (d) => { ready(d); d.setVol(ME, 'ingrain', undefined); })).toBe(3);
    // Con el combate empezado ya no compensa tanto, y menos si está mal.
    const late = (d: BattleDraft): void => { (d as unknown as { turn: number }).turn = 5; };
    expect([score('swords_dance', late), score('swords_dance', late, 0.3)]).toEqual([1, -10]);
  });

  it('AI_AttacksPartner: cuánto le hace a su compañero', () => {
    const { mind } = table([mon('snorlax', ['earthquake'], { level: 100 }), mon('chansey', calm, { level: 3 })], [mon('snorlax', calm), mon('snorlax', calm)], { double: true });
    expect([attacksPartner(mind, move('earthquake'), ALLY), attacksPartner(mind, move('tackle'), ALLY)]).toEqual([10, 6]);
    expect(attacksPartner(mind, move('growl'), ALLY)).toBe(0);
  });

  it('AI_PredictSwitch: lo que aprovecha que el otro se va', () => {
    const score = (id: string, tune: (d: BattleDraft) => void = () => {}, options: Parameters<typeof versus>[2] = {}) => predictSwitch(versus([id], ['tackle'], { flags: ['check_bad_move'], tune, ...options }).mind, move(id), FOE);
    expect([score('spikes'), score('rain_dance'), score('protect'), score('taunt'), score('wrap'), score('feint')]).toEqual([4, 3, -10, -5, -5, -10]);
    expect([score('pursuit', undefined, { foe: { level: 2 } }), score('pursuit', undefined, { foe: { level: 100 } })]).toEqual([4, 0]);
    // Puño Certero: con quien pega delante o detrás de un sustituto.
    expect([score('focus_punch'), score('focus_punch', (d) => d.setVol(ME, 'substitute', 50))]).toEqual([12, 2]);
    const rocks = (side: 'player' | 'opponent') => (d: BattleDraft): void => { d.conditions[side] = { ...d.conditions[side], stealthRock: true }; };
    expect([score('dragon_tail'), score('dragon_tail', rocks('player')), score('roar'), score('roar', rocks('player'))]).toEqual([3, 4, 0, 3]);
    expect([score('rapid_spin'), score('rapid_spin', rocks('opponent')), score('defog', rocks('opponent'))]).toEqual([0, 4, 3]);
    expect([score('recover', undefined, { me: { hp: 0.4 } }), score('recover')]).toEqual([3, 0]);
    expect(score('growl', undefined, { me: { ability: 'stakeout' } })).toBe(-1);
  });
});

describe('las notas de cada movimiento', () => {
  it('AI_Risky: lo arriesgado vale más', () => {
    const risky = (id: string, options: Parameters<typeof versus>[2] = {}): number => {
      const { mind } = versus([id], calm, { ...options, flags: ['risky'] });
      const { mind: plain } = versus([id], calm, options);
      return new AiScoring(mind).scores([move(id)], FOE)[0]! - new AiScoring(plain).scores([move(id)], FOE)[0]!;
    };
    expect(risky('explosion')).toBeGreaterThanOrEqual(3);
    // Contraataque contra quien pega de cerca y Manto Espejo contra quien no.
    expect([risky('counter', { foe: { id: 'machamp' } }), risky('counter', { foe: { id: 'alakazam' } }), risky('mirror_coat', { foe: { id: 'alakazam' } })]).toEqual([3, 0, 3]);
    expect([risky('avalanche', { foe: { id: 'ninjask' } }), risky('avalanche')]).toEqual([2, 0]);
    expect([risky('belly_drum'), risky('belly_drum', { me: { hp: 0.7 } }), risky('clangorous_soul')]).toEqual([2, 0, 2]);
    expect([risky('swagger'), risky('memento', { me: { hp: 0.4 }, random: new Always(0) })]).toEqual([2, 2]);
  });

  it('lo que aprovecha el momento', () => {
    // Descansar con quien se despierta solo; Mofa a quien solo se prepara; quitar el Espacio Raro que ayuda al otro.
    const rest = (ability: string) => versus(['rest'], ['tackle'], { me: { ability, hp: 0.2, id: 'snorlax' }, foe: { level: 20 } }).viability('rest');
    expect(rest('shed_skin') - rest('none')).toBe(2);
    expect(versus(['taunt'], ['swords_dance', 'tackle']).viability('taunt')).toBeGreaterThanOrEqual(2);
    const twisted = (id: string) => versus(['trick_room'], calm, { me: { id }, tune: (d) => d.setField('trickRoom', 4) }).viability('trick_room');
    expect(twisted('ninjask')).toBe(3);
    expect(twisted('shuckle')).toBe(0);
  });

  it('los objetos que se le pueden endosar', () => {
    const swap = (held: string, theirs: string[], id = 'snorlax') => versus(['trick'], theirs, { me: { held }, foe: { id } }).viability('trick');
    expect([swap('choice_band', ['surf']), swap('choice_band', ['tackle'])]).toEqual([2, 0]);
    expect([swap('choice_specs', ['tackle']), swap('choice_specs', ['surf'])]).toEqual([2, 0]);
    expect([swap('black_sludge', calm), swap('black_sludge', calm, 'muk')]).toEqual([2, 0]);
  });

  it('Rencor, cuando al otro le quedan pocos', () => {
    const spite = (pp: number, last: boolean, me: Parameters<typeof mon>[2] = {}) => {
      const foe = mon('snorlax', ['hyper_beam']);
      return table([mon('ninjask', ['spite'], me)], [{ ...foe, moves: foe.moves.map((m) => ({ ...m, pp })) }], { tune: (d) => { if (last) d.updateBattler(FOE, { lastMoveId: 'hyper_beam' as never }); } }).viability('spite');
    };
    expect([spite(0, false), spite(5, true)]).toEqual([0, 0]);
    expect(spite(3, false)).toBeLessThan(spite(3, true));
  });

  it('los climas y campos que ponen los Dinamax', () => {
    const lightning = (id: string) => versus(['max_lightning'], calm, { me: { id } }).viability('max_lightning');
    expect(lightning('raichu_alola')).toBeGreaterThanOrEqual(lightning('snorlax'));
    expect(versus(['g_max_stonesurge'], calm, { foe: { level: 90 } }).viability('g_max_stonesurge')).toBeTypeOf('number');
  });

  it('imitar al otro vale lo mismo que lo que imita', () => {
    const copy = (theirs: string) => { const t = versus(['copycat'], [theirs], { flags: ['check_bad_move'] }); t.mind.foresee(FOE, { move: move(theirs), leavingFor: null }); return new AiScoring(t.mind).scores([move('copycat')], FOE)[0]!; };
    expect(copy('tackle')).toBeGreaterThan(copy('copycat'));
  });

  it('AI_FLAG_ASSUME_STATUS_MOVES y _WEIGH_ABILITY_PREDICTION: supone lo que no ha visto', () => {
    // Sin saberlo todo: con la bandera cuenta con parte de los de estado, y siempre con los mismos.
    const known = (flags: TrainerAiFlag[], id = 'snorlax', moves = ['spore', 'aurora_veil', 'taunt', 'tackle']) => {
      const { draft, tools } = table([mon('chansey', calm)], [mon(id, moves)]);
      const mind = new AiMind(tools, draft, ME, new Set(flags));
      return { moves: mind.moves(FOE).map((m) => String(m.id)), ability: mind.ability(FOE) };
    };
    expect(known([]).moves).toEqual([]);
    const guessed = known(['assume_status_moves']).moves;
    expect(guessed).toEqual(known(['assume_status_moves']).moves);
    expect(guessed).not.toContain('tackle');
    expect(known(['assume_status_moves'], 'snorlax', ['spore', 'aurora_veil', 'taunt', 'protect']).moves.length).toBeGreaterThan(0);
    expect(known(['weigh_ability_prediction']).ability).not.toBe('none');
  });

  it('el azar de los ensayos no gasta el del combate', () => {
    expect([STEADY_RANDOM.nextInt(10), STEADY_RANDOM.range(2, 4), STEADY_RANDOM.chance(60), STEADY_RANDOM.chance(40), STEADY_RANDOM.nextUint32()]).toEqual([5, 3, true, false, 0x7fffffff]);
  });
});

describe('lo que decide la IA', () => {
  const act = (slot = 0): BattleAction => ({ kind: 'fight', actor: ME, moveSlot: slot, target: FOE });

  it('sabe si tumbaría al otro y qué se conoce de su equipo', () => {
    const { engine, draft } = versus(['tackle'], calm, { foe: { level: 2 } });
    expect(engine.ai.wouldFaint(draft, ME, FOE, move('tackle'))).toBe(true);
    expect(engine.ai.wouldFaint(draft, ME, { side: 'player', slot: 1 }, move('tackle'))).toBe(false);
    expect(engine.ai.knowledge(draft, ME).map((k) => k.speciesId)).toEqual(['snorlax']);
  });

  it('ShouldUseZMove: no lo gasta si no hace falta', () => {
    const z = (id: string, held: string, more: Parameters<typeof versus>[2] = {}) => { const t = versus([id], calm, { ...more, me: { held, ...more.me } }); return t.engine.shouldUseZMove(t.draft, act()); };
    expect([z('tackle', 'normalium_z'), z('tackle', 'normalium_z', { foe: { level: 2 } }), z('tackle', 'leftovers')]).toEqual([true, false, false]);
    expect(z('shadow_ball', 'ghostium_z', { foe: { id: 'mimikyu', ability: 'disguise' } })).toBe(false);
    // De estado, según lo que dé.
    expect([z('celebrate', 'normalium_z'), z('splash', 'normalium_z'), z('grudge', 'ghostium_z')]).toEqual([true, true, false]);
    expect([z('haze', 'icium_z'), z('haze', 'icium_z', { me: { hp: 0.3 } })]).toEqual([false, true]);
    const lowered = (d: BattleDraft): void => d.updateBattler(ME, { stages: { ...d.battler(ME)!.stages, attack: -1, defense: -1 } });
    expect([z('agility', 'psychium_z'), z('agility', 'psychium_z', { tune: lowered })]).toEqual([false, true]);
  });

  it('AI_FLAG_SMART_TERA: solo si le da la victoria o lo salva', () => {
    const wants = (mine: string[], teraType: string, theirs: string[], more: Parameters<typeof versus>[2] = {}, mates = 0) => {
      const me = { ...mon(more.me?.id ?? 'snorlax', mine, more.me), teraType: teraType as never };
      const bench = Array.from({ length: mates }, () => ({ ...mon('chansey', calm), teraType: 'normal' as never }));
      const t = table([me, ...bench], [mon(more.foe?.id ?? 'snorlax', theirs, more.foe)], { flags: ['smart_tera'], random: new Always(0.99), ...more });
      return t.engine.ai.wantsTera(t.draft, ME, act() as never);
    };
    // Con Protección no, y sin la bandera, siempre.
    expect(wants(['protect'], 'fire', calm)).toBe(false);
    const free = versus(['tackle']);
    expect(free.engine.ai.wantsTera(free.draft, ME, act() as never)).toBe(true);
    // El último que puede: basta con que mejore algo; si no mejora nada, no.
    expect([wants(['tackle'], 'normal', calm), wants(['splash'], 'normal', calm)]).toEqual([true, false]);
    // Con más que puedan, se lo guarda.
    expect(wants(['tackle'], 'normal', calm, {}, 2)).toBe(false);
    // De un golpe que lo tumbaba lo salva cambiar de tipo.
    const deadly = { me: { id: 'snorlax', hp: 0.2, level: 60 }, foe: { id: 'machamp', level: 60 } };
    expect(wants(['splash'], 'ghost', ['karate_chop'], deadly)).toBe(true);
    // Si cae igual con él, no lo gasta.
    expect(wants(['splash'], 'normal', ['karate_chop'], deadly)).toBe(false);
    // Y si con él tumba antes de que le peguen, sí.
    let won = false;
    for (let hp = 0.02; hp < 1 && !won; hp += 0.02) won = wants(['tackle'], 'normal', calm, { foe: { level: 90, hp }, random: new Always(0) }, 1);
    expect(won).toBe(true);
  });

  it('Superguarda sin nada muy eficaz: se cambia por quien sí pueda', () => {
    const out = (flags: TrainerAiFlag[]) => {
      let state: BattleState | null = null;
      const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), new Always(0));
      state = engine.start({ kind: 'trainer', format: 'single', playerParty: [mon('shedinja', calm, { ability: 'wonder_guard' })], opponentParty: [mon('snorlax', ['tackle', 'surf']), mon('charizard', ['flamethrower'])], opponentTrainer: { id: 'T', trainerClass: 'LASS', name: 'ANA', gender: 'female', party: [], items: [], aiFlags: flags, doubleBattle: false, baseReward: 0, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '' } as never, initialWeather: { weather: 'none', turnsLeft: null } }).state;
      const r = engine.submitActions(state, [{ kind: 'fight', actor: FOE, moveSlot: 0, target: ME }]);
      return r.ok ? r.value.state.sides.opponent.party[r.value.state.sides.opponent.party.findIndex((p) => p.uid === (r.value.state.sides.opponent.active[0] as { pokemonUid: string }).pokemonUid)]!.speciesId : null;
    };
    expect(String(out(['omniscient', 'check_bad_move', 'smart_switching']))).toBe('charizard');
    // AI_FLAG_SEQUENCE_SWITCHING: nadie sale hasta que cae el de delante.
    expect(String(out(['omniscient', 'check_bad_move', 'smart_switching', 'sequence_switching']))).toBe('snorlax');
    expect(play([mon('snorlax', calm)], [mon('chansey', calm)]).state.turn).toBeGreaterThan(1);
  });
});
