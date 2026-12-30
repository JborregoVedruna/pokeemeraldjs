import { describe, expect, it } from 'vitest';
import type { BattleAction, BattleCatalog, PokemonData } from '../src';
import { Always, CAT, calm, ITEMS, mon, play, type Look } from './battlePlay';

/** Rincones del turno: quién se adelanta, el que muere al retirarse, lo que hace el afecto, el salvaje que huye… */
type Side = Look & { readonly id?: string; readonly more?: Partial<PokemonData> };
const one = (moves: string[], { id = 'snorlax', more, ...look }: Side = {}): PokemonData => ({ ...mon(id, moves, look), ...more });
const me = { side: 'player', slot: 0 } as const;
const you = { side: 'opponent', slot: 0 } as const;
const fight = (moveSlot = 0): BattleAction[] => [{ kind: 'fight', actor: me, moveSlot, target: you }] as BattleAction[];
const use = (id: string): BattleAction[] => [{ kind: 'item', actor: me, itemId: ITEMS.get(id)!.id, targetPartyIndex: 0 }] as unknown as BattleAction[];

describe('el orden', () => {
  it('la Baya Chiri deja actuar antes, y se gasta', () => {
    const r = play([one(['tackle'], { held: 'custap_berry', hp: 0.2, level: 40 })], [one(['splash'], { id: 'ninjask', level: 100 })]);
    expect([r.said.includes('STRINGID_CANACTFASTERTHANKSTO'), r.me.heldItemId]).toEqual([true, null]);
  });

  it('Persecución alcanza al que se retira; si lo tumba, el cambio no llega a hacerse', () => {
    const party = [one(calm, { level: 5 }), one(calm, { id: 'chansey' })];
    const r = play(party, [one(['pursuit'], { id: 'tyranitar', level: 100 })], { act: () => [{ kind: 'switch', actor: me, partyIndex: 1 }] as never });
    expect([r.me.currentHp, r.state.phase]).toEqual([0, 'awaiting_replacement']);
  });
});

describe('el que se va', () => {
  it('el errante huye y se dice', () => {
    const r = play([one(calm, { level: 5 })], [one(calm, { id: 'latios', level: 100 })], { setup: { roamer: true } as never });
    expect([r.said.includes('STRINGID_WILDPKMNFLED'), r.state.outcome]).toEqual([true, { kind: 'opponent_fled' }]);
  });

  it('el Poké Muñeco saca de un combate salvaje', () => {
    const party = [one(calm)];
    const r = play(party, [one(calm, { id: 'chansey' })], { act: () => use('poke_doll') });
    expect(r.state.outcome).toMatchObject({ kind: 'fled' });
  });
});

describe('los que se curan', () => {
  it('con mucho afecto, a veces se cura solo el estado', () => {
    const cared = (friendship: number, at = 0.1, status = 'burn') => play([one(calm, { status, more: { friendship } })], [one(calm, { id: 'chansey' })], { random: new Always(at), catalog: { ...CAT, features: { 'stats.friendshipBoost': true } } as unknown as BattleCatalog }).me.status.kind;
    expect([cared(255), cared(255, 0.9), cared(0)]).toEqual(['none', 'burn', 'burn']);
  });

  it('el amor se pasa con la Hierba Mental; la Pesadilla, al despertar', () => {
    const party = [one(['attract', 'splash'], { more: { gender: 'male' }, level: 90 })];
    const loved = play(party, [one(['splash'], { id: 'chansey', held: 'mental_herb', more: { gender: 'female' } })], {});
    expect([loved.theirs.vol?.['infatuatedWith'] ?? null, loved.foe.heldItemId]).toEqual([null, null]);
    const dream = play([one(['nightmare', 'wake_up_slap'], { level: 30 })], [one(calm, { id: 'chansey', status: 'sleep', level: 100 })], { turns: 2, act: (_, t) => fight(t) });
    expect([dream.foe.status.kind, dream.theirs.vol?.['nightmare'] ?? 0]).toEqual(['none', 0]);
  });
});

describe('habilidades', () => {
  it('Mimetismo cambia de tipo con el campo y vuelve al acabarse', () => {
    const r = (turns: number) => play([one(['grassy_terrain', 'ice_spinner'], { ability: 'mimicry', level: 90 })], [one(calm, { id: 'chansey', level: 100 })], { turns, act: (_, t) => fight(t) });
    expect([r(1).mine.vol?.['types'], r(2).mine.vol?.['types'] ?? null]).toEqual(['grass', null]);
  });

  it('el Amuleto Puro no deja que le bajen nada', () => {
    const lowered = (held?: string) => { const r = play([one(['growl'], { level: 90 })], [one(calm, { id: 'chansey', ...(held ? { held } : {}) })]); return [r.theirs.stages.attack, r.said.includes('STRINGID_PKMNSXPREVENTSYLOSS')]; };
    expect([lowered(), lowered('clear_amulet')]).toEqual([[-1, false], [0, true]]);
  });

  it('Títere Tóxico confunde además al que envenena, si es Pecharunt', () => {
    const poisoned = (id: string) => { const r = play([one(['toxic'], { id, ability: 'poison_puppeteer', level: 90 })], [one(calm, { id: 'chansey', level: 100 })], { random: new Always(0.3) }); return [r.foe.status.kind, r.theirs.volatiles.includes('confusion')]; };
    expect([poisoned('pecharunt'), poisoned('muk')]).toEqual([['toxic', true], ['toxic', false]]);
  });

  it('Recogebolas: la primera bola que falla, si no lleva nada', () => {
    const party = [one(calm, { ability: 'ball_fetch' })];
    const throwing = (held?: string) => play(held ? [one(calm, { ability: 'ball_fetch', held })] : party, [one(calm, { id: 'mewtwo', level: 100 })], { random: new Always(0.99), act: () => use('great_ball') });
    const r = throwing();
    expect([r.me.heldItemId, r.said.includes('STRINGID_FETCHEDPOKEBALL')]).toEqual(['great_ball', true]);
    expect(throwing('leftovers').me.heldItemId).toBe('leftovers');
  });
});

describe('lo que se pregunta al motor', () => {
  it('de qué tipo sería un movimiento, y los tipos de cada uno', () => {
    const r = play([one(['weather_ball'])], [one(calm, { id: 'gengar' })]);
    expect([r.engine.moveType(r.state, me, 'weather_ball' as never), r.engine.moveType(r.state, me, 'nada' as never)]).toEqual(['normal', null]);
    expect([...r.engine.typesOf(r.state, you)].sort()).toEqual(['ghost', 'poison']);
  });

  it('transformado, lo que aprende es para su forma de verdad', () => {
    const ditto = one(['transform'], { id: 'ditto', level: 90 });
    const r = play([ditto], [one(['tackle', 'growl'], { id: 'chansey', level: 40 })]);
    expect(r.me.moves.map((m) => m.moveId)).toEqual(['tackle', 'growl']);
    const learned = r.engine.learnMove(r.state, ditto.uid, 'surf' as never, 0);
    if (!learned.ok) throw new Error(learned.error.message);
    const { state } = learned.value;
    expect(state.sides.player.party[0]!.moves.map((m) => m.moveId)).toEqual(['tackle', 'growl']);
    expect(JSON.parse(String(state.field![`original:player:${ditto.uid}`])).moves[0].moveId).toBe('surf');
    expect(r.engine.learnMove(r.state, ditto.uid, 'surf' as never, 9).ok).toBe(false);
  });
});
