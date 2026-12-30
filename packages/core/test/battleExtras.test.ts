import { describe, expect, it } from 'vitest';
import type { BattleAction, BattleCatalog, PokemonData } from '../src';
import { Always, CAT, calm, ITEMS, MOVES, mon, play, type Look } from './battlePlay';

/** Objetos que saltan al recibir un golpe, los que copian, las capturas raras y lo que se cura al entrar. */
type Side = Look & { readonly id?: string; readonly more?: Partial<PokemonData> };
const one = (moves: string[], { id = 'snorlax', more, ...look }: Side = {}): PokemonData => ({ ...mon(id, moves, look), ...more });
const me = { side: 'player', slot: 0 } as const;
const you = { side: 'opponent', slot: 0 } as const;
const fight = (moveSlot: number): BattleAction[] => [{ kind: 'fight', actor: me, moveSlot, target: you }] as BattleAction[];
const use = (id: string): BattleAction[] => [{ kind: 'item', actor: me, itemId: ITEMS.get(id)!.id, targetPartyIndex: 0 }] as unknown as BattleAction[];
const swap = (partyIndex: number): BattleAction[] => [{ kind: 'switch', actor: me, partyIndex }] as unknown as BattleAction[];
const rules = (features: Record<string, unknown>): BattleCatalog => ({ ...CAT, features }) as unknown as BattleCatalog;

describe('objetos que saltan con un golpe', () => {
  it('el Globo Helio estalla y ya no hace flotar', () => {
    const r = play([one(['tackle', 'earthquake'], { level: 30 })], [one(calm, { id: 'chansey', held: 'air_balloon' })], { turns: 2, act: (_, t) => fight(t) });
    expect([r.said.includes('STRINGID_AIRBALLOONPOP'), r.foe.heldItemId]).toEqual([true, null]);
    const flying = play([one(['earthquake'], { level: 30 })], [one(calm, { id: 'chansey', held: 'air_balloon' })]);
    expect([flying.foe.currentHp, flying.foe.heldItemId]).toEqual([flying.foe.stats.hp, 'air_balloon']);
  });

  it('la Tarjeta Roja echa al que ataca, salvo que nada lo mueva', () => {
    const out = (ability?: string) => {
      const r = play([one(['tackle'], { level: 30, ...(ability ? { ability } : {}) }), one(calm, { id: 'chansey' })], [one(calm, { id: 'steelix', held: 'red_card' })], { kind: 'trainer' });
      return [r.said.includes('STRINGID_REDCARDACTIVATE'), r.foe.heldItemId, r.mine.pokemonUid === r.state.sides.player.party[0]!.uid];
    };
    expect(out()).toEqual([true, null, false]);
    // Ventosas la gasta, pero no se mueve.
    expect(out('suction_cups')).toEqual([true, null, true]);
  });
});

describe('la Hierba Copia', () => {
  it('copia la subida entera, y de cada cualidad', () => {
    const copied = (move: string) => { const r = play([one([move])], [one(calm, { id: 'chansey', held: 'mirror_herb' })]); return [r.theirs.stages.attack, r.theirs.stages.speed, r.foe.heldItemId]; };
    expect(copied('swords_dance')).toEqual([2, 0, null]);
    expect(copied('dragon_dance')).toEqual([1, 1, null]);
    // Si no sube nada, se la queda.
    expect(copied('splash')).toEqual([0, 0, 'mirror_herb']);
  });
});

describe('barreras y trampas', () => {
  it('el Velo Aurora dura más con la Refleluz, y solo sale nevando', () => {
    const veil = (held?: string, first = 'snowscape') => play([one([first, 'aurora_veil'], held ? { held } : {})], [one(calm, { id: 'chansey' })], { turns: 2, act: (_, t) => fight(t) }).state.sides.player.conditions?.auroraVeilTurns ?? 0;
    expect([veil(), veil('light_clay'), veil(undefined, 'splash')]).toEqual([4, 7, 0]);
  });

  it('Limpieza General quita también los sustitutos', () => {
    const r = play([one(['substitute', 'tidy_up'])], [one(calm, { id: 'chansey' })], { turns: 2, act: (_, t) => fight(t) });
    expect([r.mine.vol?.['substitute'] ?? 0, r.mine.stages.attack, r.mine.stages.speed]).toEqual([0, 1, 1]);
  });
});

describe('al entrar', () => {
  it('Danza Lunar cura del todo al que sale, también los PP', () => {
    const hurt = { ...one(['tackle'], { id: 'chansey', hp: 0.3, status: 'burn' }) };
    const tired = { ...hurt, moves: hurt.moves.map((m) => ({ ...m, pp: 1 })) };
    const r = play([one(['lunar_dance']), tired], [one(calm, { id: 'chansey' })]);
    expect(r.state.phase).toBe('awaiting_replacement');
    const sent = r.engine.submitReplacement(r.state, 1);
    if (!sent.ok) throw new Error(sent.error.message);
    const back = sent.value.state.sides.player.party[1]!;
    expect([back.currentHp, back.status.kind, back.moves[0]!.pp > 1]).toEqual([back.stats.hp, 'none', true]);
  });
});

describe('las capturas', () => {
  it('al que se le había quitado el objeto, se le devuelve; y sale con los PP llenos si la bola cura', () => {
    const wild = one(calm, { id: 'chansey', hp: 0.5, held: 'leftovers' });
    const r = play([one(['thief'], { level: 5 })], [wild], { turns: 2, random: new Always(0), catalog: rules({}), act: (_, t) => (t === 0 ? fight(0) : use('heal_ball')) });
    expect(r.state.outcome).toMatchObject({ kind: 'caught' });
    expect([r.foe.heldItemId, r.foe.currentHp]).toEqual(['leftovers', r.foe.stats.hp]);
  });

  it('un fantasma sin identificar esquiva la bola', () => {
    const r = play([one(calm)], [one(calm, { id: 'marowak' })], { setup: { ghost: true } as never, act: () => use('master_ball') });
    expect([r.said.includes('STRINGID_ITDODGEDBALL'), r.state.outcome]).toEqual([true, null]);
  });
});

describe('los que cambian de forma al entrar', () => {
  it('Escudo Limitado sale ya sin su coraza si va por debajo de la mitad', () => {
    const party = [one(calm), one(calm, { id: 'minior', ability: 'shields_down', hp: 0.3 })];
    const r = play(party, [one(calm, { id: 'chansey' })], { act: () => swap(1) });
    expect(String(r.state.sides.player.party[1]!.speciesId)).toMatch(/^minior_core/);
  });
});

it('ningún movimiento se queda sin saber qué hacer', () => {
  const missing: string[] = [];
  for (const id of MOVES.keys()) {
    // Eructo no se puede elegir sin haberse comido una baya (y Atiborramiento, sin llevarla).
    if (id === 'belch') continue;
    const r = play([one([id, 'tackle'], { hp: 0.6, level: 90, held: 'oran_berry' }), one(calm, { id: 'eevee', hp: 0.8 })], [one(['tackle'], { id: 'mew', hp: 0.8 }), one(calm, { id: 'chansey' })]);
    if (r.said.includes('move_not_implemented')) missing.push(id);
  }
  expect(missing).toEqual([]);
}, 60_000);
