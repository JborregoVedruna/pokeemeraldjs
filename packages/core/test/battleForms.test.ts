import { describe, expect, it } from 'vitest';
import speciesAll from '../../../packages/pokeengine/public/data/species.json';
import movesAll from '../../../packages/pokeengine/public/data/moves.json';
import { DefaultDamageCalculator, DefaultPokemonFactory, SeededRandom, TurnBasedBattleEngine, type BattleCatalog, type BattleSetup, type BattleState, type DomainEvent, type Move, type PokemonData, type Species } from '../src';
import { formChangeTarget } from '../src/domain/pokemon/FormChanges';
import { MidRandom, TYPE_CHART } from './helpers';

// FASE 24, tanda 1: cambios de forma en combate (FORM_CHANGE_BATTLE_*) y sus habilidades.

const SPECIES = new Map((speciesAll as unknown as Species[]).map((s) => [s.id as string, s]));
const MOVES = new Map((movesAll as unknown as Move[]).map((m) => [m.id as string, m]));
const CAT: BattleCatalog = { species: SPECIES, moves: MOVES, items: new Map(), typeChart: TYPE_CHART };
const factory = new DefaultPokemonFactory();
const mon = (id: string, level: number, moves: string[], patch: Partial<PokemonData> = {}): PokemonData => {
  const sp = SPECIES.get(id)!;
  return { ...factory.create({ species: sp, level, moves: MOVES, template: { speciesId: sp.id, level, nature: 'hardy', moves: moves as never } }, new SeededRandom(level)).toJSON(), ...patch };
};
const trainer = { id: 'T' as never, trainerClass: 'X', name: 'RIVAL', gender: 'male', party: [], items: [], aiFlags: [], doubleBattle: false, baseReward: 0, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '' } as never;
const start = (player: PokemonData[], opponent: PokemonData[]) => {
  const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), new MidRandom());
  const setup: BattleSetup = { kind: 'trainer', format: 'single', playerParty: player, opponentParty: opponent, opponentTrainer: trainer, initialWeather: { weather: 'none', turnsLeft: null }, canEscape: false };
  return { engine, ...engine.start(setup) };
};
const fight = (engine: TurnBasedBattleEngine, state: BattleState, slot = 0) => {
  const r = engine.submitActions(state, [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: slot, target: { side: 'opponent', slot: 0 } }]);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const msgs = (events: readonly DomainEvent[]) => events.filter((e) => e.type === 'battle.message').map((e) => (e as { key: string }).key);

describe('Cambios de forma: la tabla', () => {
  it('Modo Daruma por los PS, Cambio Táctico por la categoría y Zacian con la Espada Oxidada', () => {
    const darm = SPECIES.get('darmanitan')!;
    expect(formChangeTarget(darm, 'battle_hp_percent_turn_end', { abilityId: 'zen_mode', hp: 40, maxHp: 100, level: 50 })).toBe('darmanitan_zen');
    expect(formChangeTarget(darm, 'battle_hp_percent_turn_end', { abilityId: 'zen_mode', hp: 60, maxHp: 100, level: 50 })).toBe('darmanitan');
    expect(formChangeTarget(SPECIES.get('aegislash')!, 'battle_before_move_category', { abilityId: 'stance_change', moveCategory: 'physical' })).toBe('aegislash_blade');
    expect(formChangeTarget(SPECIES.get('aegislash_blade')!, 'battle_before_move', { abilityId: 'stance_change', move: 'kings_shield' })).toBe('aegislash');
    expect(formChangeTarget(SPECIES.get('zacian')!, 'begin_battle', { heldItemId: 'rusted_sword' })).toBe('zacian_crowned');
    expect(formChangeTarget(SPECIES.get('zacian')!, 'begin_battle', { heldItemId: null })).toBe('zacian');
  });
});

describe('Cambios de forma: en combate', () => {
  it('Disfraz aguanta el primer golpe, se rompe y pierde 1/8 de sus PS', () => {
    const { engine, state } = start([mon('machamp', 60, ['rock_slide'])], [mon('mimikyu', 50, ['splash'], { abilityId: 'disguise' as never })]);
    const r = fight(engine, state);
    const m = r.state.sides.opponent.party[0]!;
    expect(String(m.speciesId)).toBe('mimikyu_busted');
    expect(msgs(r.events)).toContain('STRINGID_PKMNDISGUISEWASBUSTED');
    expect(m.currentHp).toBe(m.stats.hp - Math.floor(m.stats.hp / 8));
  });

  it('Cambio Táctico: Aegislash ataca en forma Filo', () => {
    const { engine, state } = start([mon('aegislash', 60, ['iron_head'], { abilityId: 'stance_change' as never })], [mon('snorlax', 50, ['splash'])]);
    const r = fight(engine, state);
    expect(String(r.state.sides.player.party[0]!.speciesId)).toBe('aegislash_blade');
  });

  it('Modo Daruma al final del turno con la mitad de PS o menos', () => {
    const d = mon('darmanitan', 50, ['splash'], { abilityId: 'zen_mode' as never });
    const { engine, state } = start([{ ...d, currentHp: Math.floor(d.stats.hp / 3) }], [mon('snorlax', 50, ['splash'])]);
    const r = fight(engine, state);
    expect(String(r.state.sides.player.party[0]!.speciesId)).toBe('darmanitan_zen');
    expect(msgs(r.events)).toContain('STRINGID_ZENMODETRIGGERED');
  });

  it('Zacian sale coronado con la Espada Oxidada y Testarazo pasa a Espada Indómita', () => {
    const z = mon('zacian', 70, ['iron_head'], { heldItemId: 'rusted_sword' as never });
    const { state } = start([z], [mon('snorlax', 50, ['splash'])]);
    const p = state.sides.player.party[0]!;
    expect(String(p.speciesId)).toBe('zacian_crowned');
    expect(p.moves.map((m) => String(m.moveId))).toContain('behemoth_blade');
  });
});
