import { describe, expect, it } from 'vitest';
import {
  DefaultDamageCalculator,
  ItemId,
  TrainerId,
  TurnBasedBattleEngine,
  type BattleAction,
  type BattleState,
  type DomainEvent,
  type Item,
  type PokemonData,
  type RandomSource,
  type Trainer,
} from '../src';
import { CATALOG, MidRandom, makePokemon } from './helpers';

/** Habilidades en combate y la IA de los entrenadores con objetos (FASE 15, tanda 4). */
const PLAYER = { side: 'player', slot: 0 } as const;
const OPPONENT = { side: 'opponent', slot: 0 } as const;

const FULL_RESTORE: Item = {
  id: ItemId('full_restore'), name: 'Full Restore', pocket: 'items', price: 3000, usage: 'both',
  effect: { kind: 'heal_hp', amount: 'full', cure: 'all' }, description: '', icon: '',
};
const X_ATTACK: Item = {
  id: ItemId('x_attack'), name: 'X Attack', pocket: 'items', price: 1000, usage: 'battle',
  effect: { kind: 'stat_boost', stat: 'attack', stages: 2 }, description: '', icon: '',
};
const catalog = { ...CATALOG, items: new Map([...CATALOG.items, [FULL_RESTORE.id as string, FULL_RESTORE], [X_ATTACK.id as string, X_ATTACK]]) };

const engine = (random: RandomSource = new MidRandom()) => new TurnBasedBattleEngine(catalog, new DefaultDamageCalculator(), random);
const start = (e: TurnBasedBattleEngine, player: PokemonData[], wild: PokemonData[], weather: 'none' | 'rain' = 'none') =>
  e.start({ kind: 'wild', format: 'single', playerParty: player, opponentParty: wild, opponentTrainer: null, initialWeather: { weather, turnsLeft: null } });
const trainer = (items: string[]): Trainer => ({
  id: TrainerId('t'), trainerClass: 'YOUNGSTER', name: 'TESTER', gender: 'male', party: [], items: items.map((i) => ItemId(i)), aiFlags: [],
  doubleBattle: false, baseReward: 16, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '',
});
const startTrainer = (e: TurnBasedBattleEngine, player: PokemonData[], opp: PokemonData[], t: Trainer) =>
  e.start({ kind: 'trainer', format: 'single', playerParty: player, opponentParty: opp, opponentTrainer: t, initialWeather: { weather: 'none', turnsLeft: null } });
const fight = (moveSlot = 0): BattleAction => ({ kind: 'fight', actor: PLAYER, moveSlot, target: OPPONENT });
const submit = (e: TurnBasedBattleEngine, state: BattleState, action: BattleAction = fight()) => {
  const r = e.submitActions(state, [action]);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const messages = (events: readonly DomainEvent[]) => events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : []));
const popups = (events: readonly DomainEvent[]) => events.flatMap((e) => (e.type === 'battle.ability_popup' ? [e.ability] : []));
const withAbility = (mon: PokemonData, ability: string): PokemonData => ({ ...mon, abilityId: ability as PokemonData['abilityId'] });

describe('Habilidades en combate', () => {
  it('Intimidación: al salir baja el Ataque del rival y sale su recuadro', () => {
    const e = engine();
    const t = start(e, [withAbility(makePokemon('snorlax', 30, ['tackle']), 'intimidate')], [makePokemon('zigzagoon', 10, ['tackle'])]);
    expect(t.state.sides.opponent.active[0]!.stages.attack).toBe(-1);
    expect(popups(t.events).length).toBe(1);
  });

  it('Llovizna pone la lluvia al salir y Nado Rápido dobla la Velocidad', () => {
    const e = engine();
    const slow = withAbility(makePokemon('squirtle', 30, ['tackle']), 'swift_swim');
    const t = start(e, [slow], [withAbility(makePokemon('pikachu', 30, ['tackle']), 'drizzle')]);
    expect(t.state.weather.weather).toBe('rain');
    // Squirtle (más lento sin lluvia) actúa ahora primero.
    const t2 = submit(e, t.state);
    const first = t2.events.find((x) => x.type === 'battle.move_used');
    expect(first && first.type === 'battle.move_used' ? first.user.side : null).toBe('player');
  });

  it('Absorbe Elec: un movimiento eléctrico le cura en vez de dañarle', () => {
    const e = engine();
    const base = withAbility(makePokemon('squirtle', 30, ['splash']), 'volt_absorb');
    const hurt = { ...base, currentHp: base.stats.hp - 20 };
    const t = submit(e, start(e, [makePokemon('pikachu', 40, ['thunder_shock'])], [hurt]).state);
    expect(t.state.sides.opponent.party[0]!.currentHp).toBe(Math.min(base.stats.hp, hurt.currentHp + Math.floor(base.stats.hp / 4)));
    expect(messages(t.events)).toContain('STRINGID_PKMNRESTOREDHPUSING');
  });

  it('Levitación evita Terremoto, salvo con Rompemoldes', () => {
    const e = engine();
    const floating = () => withAbility(makePokemon('gastly', 30, ['splash']), 'levitate');
    const t = submit(e, start(e, [makePokemon('geodude', 40, ['earthquake'])], [floating()]).state);
    expect(t.state.sides.opponent.party[0]!.currentHp).toBe(t.state.sides.opponent.party[0]!.stats.hp);
    const e2 = engine();
    const t2 = submit(e2, start(e2, [withAbility(makePokemon('geodude', 40, ['earthquake']), 'mold_breaker')], [floating()]).state);
    expect(t2.state.sides.opponent.party[0]!.currentHp).toBeLessThan(t2.state.sides.opponent.party[0]!.stats.hp);
  });

  it('Robustez: con los PS al máximo aguanta un golpe que lo debilitaría', () => {
    const e = engine();
    const t = submit(e, start(e, [makePokemon('snorlax', 70, ['tackle'])], [withAbility(makePokemon('geodude', 5, ['splash']), 'sturdy')]).state);
    expect(t.state.sides.opponent.party[0]!.currentHp).toBe(1);
    expect(messages(t.events)).toContain('STRINGID_ENDUREDSTURDY');
  });

  it('Impulso: +1 Velocidad al final de cada turno (no el primero en el campo)', () => {
    const e = engine();
    const t = start(e, [withAbility(makePokemon('pikachu', 30, ['splash']), 'speed_boost')], [makePokemon('zigzagoon', 10, ['splash'])]);
    const t2 = submit(e, t.state);
    expect(t2.state.sides.player.active[0]!.stages.speed).toBe(0);
    const t3 = submit(e, t2.state);
    expect(t3.state.sides.player.active[0]!.stages.speed).toBe(1);
  });

  it('Experto: los movimientos de 60 o menos pegan más', () => {
    const a = engine();
    const b = engine();
    const target = () => makePokemon('snorlax', 50, ['splash']);
    const plain = submit(a, start(a, [makePokemon('pikachu', 40, ['tackle'])], [target()]).state);
    const tech = submit(b, start(b, [withAbility(makePokemon('pikachu', 40, ['tackle']), 'technician')], [target()]).state);
    const dmg = (s: BattleState) => s.sides.opponent.party[0]!.stats.hp - s.sides.opponent.party[0]!.currentHp;
    expect(dmg(tech.state)).toBeGreaterThan(dmg(plain.state));
  });

  it('Cura Natural: se cura el estado al retirarse', () => {
    const e = engine();
    const sick = { ...withAbility(makePokemon('pikachu', 30, ['splash']), 'natural_cure'), status: { kind: 'poison' as const } };
    const t = submit(e, start(e, [sick, makePokemon('geodude', 20, ['tackle'])], [makePokemon('zigzagoon', 10, ['splash'])]).state, { kind: 'switch', actor: PLAYER, partyIndex: 1 });
    expect(t.state.sides.player.party[0]!.status.kind).toBe('none');
  });

  it('Sombratrampa: el rival no puede huir ni cambiar', () => {
    const e = engine();
    const t = start(e, [makePokemon('pikachu', 30, ['splash'])], [withAbility(makePokemon('gastly', 10, ['splash']), 'shadow_tag')]);
    expect(e.legalActions(t.state, PLAYER).some((a) => a.kind === 'run')).toBe(false);
  });
});

describe('IA de los entrenadores', () => {
  it('Usa Restaurar Todo cuando su Pokémon está a menos de 1/4 de los PS', () => {
    const e = engine();
    const base = makePokemon('snorlax', 40, ['tackle']);
    const low = { ...base, currentHp: Math.floor(base.stats.hp / 5), status: { kind: 'poison' as const } };
    const t = submit(e, startTrainer(e, [makePokemon('zigzagoon', 10, ['splash'])], [low], trainer(['full_restore'])).state);
    expect(messages(t.events)).toContain('STRINGID_TRAINER1USEDITEM');
    const after = t.state.sides.opponent.party[0]!;
    expect(after.status.kind).toBe('none');
    expect(after.currentHp).toBeGreaterThan(low.currentHp);
    // Solo tenía uno: el turno siguiente ya no.
    const low2 = { ...t.state, sides: { ...t.state.sides, opponent: { ...t.state.sides.opponent, party: [{ ...after, currentHp: 5 }] } } };
    const t2 = submit(e, low2);
    expect(messages(t2.events)).not.toContain('STRINGID_TRAINER1USEDITEM');
  });

  it('Usa un objeto X el primer turno', () => {
    const e = engine();
    const t = submit(e, startTrainer(e, [makePokemon('zigzagoon', 10, ['splash'])], [makePokemon('snorlax', 40, ['tackle'])], trainer(['x_attack'])).state);
    expect(t.state.sides.opponent.active[0]!.stages.attack).toBe(2);
  });
});
