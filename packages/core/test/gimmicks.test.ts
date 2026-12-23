import { describe, expect, it } from 'vitest';
import speciesAll from '../../../apps/web/public/data/species.json';
import movesAll from '../../../apps/web/public/data/moves.json';
import itemsAll from '../../../apps/web/public/data/items.json';
import { DefaultDamageCalculator, DefaultPokemonFactory, SeededRandom, TurnBasedBattleEngine, usableGimmick, type BattleAction, type BattleCatalog, type BattleSetup, type BattleState, type DomainEvent, type GimmickKind, type Item, type Move, type PokemonData, type Species } from '../src';
import { MidRandom, TYPE_CHART } from './helpers';

// FASE 24, tanda 2 en adelante: las mecánicas que se activan al elegir el movimiento (battle_gimmick.c).

const SPECIES = new Map((speciesAll as unknown as Species[]).map((s) => [s.id as string, s]));
const MOVES = new Map((movesAll as unknown as Move[]).map((m) => [m.id as string, m]));
const ITEMS = new Map((itemsAll as unknown as Item[]).map((i) => [i.id as string, i]));
const CAT: BattleCatalog = { species: SPECIES, moves: MOVES, items: ITEMS, typeChart: TYPE_CHART };
const factory = new DefaultPokemonFactory();
const mon = (id: string, level: number, moves: string[], patch: Partial<Record<keyof PokemonData, unknown>> = {}): PokemonData => {
  const sp = SPECIES.get(id)!;
  return { ...factory.create({ species: sp, level, moves: MOVES, template: { speciesId: sp.id, level, nature: 'hardy', moves: moves as never } }, new SeededRandom(level)).toJSON(), ...(patch as Partial<PokemonData>) };
};
const trainer = { id: 'T' as never, trainerClass: 'X', name: 'RIVAL', gender: 'male', party: [], items: [], aiFlags: [], doubleBattle: false, baseReward: 0, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '' } as never;
const start = (player: PokemonData[], opponent: PokemonData[], extra: Partial<BattleSetup> = {}) => {
  const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), new MidRandom());
  return { engine, ...engine.start({ kind: 'trainer', format: 'single', playerParty: player, opponentParty: opponent, opponentTrainer: trainer, initialWeather: { weather: 'none', turnsLeft: null }, canEscape: false, playerName: 'BRENDAN', gimmicks: ['mega', 'z_move', 'ultra_burst', 'dynamax', 'tera'], ...extra }) };
};
const P0 = { side: 'player', slot: 0 } as const;
const O0 = { side: 'opponent', slot: 0 } as const;
const fight = (engine: TurnBasedBattleEngine, state: BattleState, gimmick?: GimmickKind, slot = 0, more: BattleAction[] = []) => {
  const r = engine.submitActions(state, [{ kind: 'fight', actor: P0, moveSlot: slot, target: O0, ...(gimmick ? { gimmick } : {}) }, ...more]);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const msgs = (events: readonly DomainEvent[]) => events.filter((e) => e.type === 'battle.message').map((e) => (e as { key: string }).key);
const mine = (s: BattleState, i = 0) => s.sides.player.party[i]!;
const foe = (s: BattleState, i = 0) => s.sides.opponent.party[i]!;

describe('Megaevolución', () => {
  it('pide la piedra y el Mega Aro', () => {
    const c = mon('charizard', 50, ['flamethrower'], { heldItemId: 'charizardite_x' });
    const s = [mon('snorlax', 50, ['splash'])];
    expect(usableGimmick(start([c], s).state, P0, CAT)).toBe('mega');
    expect(usableGimmick(start([c], s, { gimmicks: [] }).state, P0, CAT)).toBeNull();
    expect(usableGimmick(start([{ ...c, heldItemId: null }], s, { gimmicks: ['mega'] }).state, P0, CAT)).toBeNull();
  });

  it('megaevoluciona antes de moverse, con sus textos, y vuelve al acabar', () => {
    const { engine, state } = start([mon('charizard', 90, ['flamethrower'], { heldItemId: 'charizardite_x' })], [mon('caterpie', 5, ['tackle'])]);
    const r = fight(engine, state, 'mega');
    const keys = msgs(r.events);
    expect(keys.indexOf('STRINGID_MEGAEVOREACTING')).toBeLessThan(keys.indexOf('STRINGID_MEGAEVOEVOLVED'));
    const changed = r.events.findIndex((e) => e.type === 'battle.form_changed');
    expect((r.events[changed] as { pokemon: PokemonData }).pokemon.speciesId).toBe('charizard_mega_x');
    expect(changed).toBeLessThan(r.events.findIndex((e) => e.type === 'battle.move_used'));
    expect(r.state.phase).toBe('finished');
    expect(String(mine(r.state).speciesId)).toBe('charizard');
  });

  it('sigue megaevolucionado, no puede repetir y la IA también lo hace', () => {
    const { engine, state } = start([mon('charizard', 50, ['growl'], { heldItemId: 'charizardite_y' })], [mon('gyarados', 50, ['splash'], { heldItemId: 'gyaradosite' })]);
    const r = fight(engine, state, 'mega');
    expect(String(mine(r.state).speciesId)).toBe('charizard_mega_y');
    expect(String(foe(r.state).speciesId)).toBe('gyarados_mega');
    // Sequía de Mega-Charizard Y al megaevolucionar.
    expect(r.state.weather.weather).toBe('sun');
    expect(usableGimmick(r.state, P0, CAT)).toBeNull();
    expect(engine.submitActions(r.state, [{ kind: 'fight', actor: P0, moveSlot: 0, target: O0, gimmick: 'mega' }]).ok).toBe(false);
  });

  it('la Velocidad nueva decide el orden del turno (Gen 7+)', () => {
    // Beedrill (75) es más lento que Pidgeot (101); Mega-Beedrill (145), más rápido.
    const { engine, state } = start([mon('beedrill', 50, ['tackle'], { heldItemId: 'beedrillite' })], [mon('pidgeot', 50, ['tackle'])]);
    const first = (ev: readonly DomainEvent[]) => (ev.find((e) => e.type === 'battle.move_used') as { user: { side: string } }).user.side;
    expect(first(fight(engine, state).events)).toBe('opponent');
    expect(first(fight(engine, state, 'mega').events)).toBe('player');
  });

  it('Rayquaza megaevoluciona con Ascenso Draco y Ráfaga Delta protege al tipo Volador', () => {
    const { engine, state } = start([mon('rayquaza', 70, ['dragon_ascent'])], [mon('snorlax', 70, ['splash'])]);
    const r = fight(engine, state, 'mega');
    expect(msgs(r.events)).toContain('STRINGID_FERVENTWISHREACHED');
    expect(String(mine(r.state).speciesId)).toBe('rayquaza_mega');
    expect(r.state.weather).toEqual({ weather: 'strong_winds', turnsLeft: null });
  });

  it('en dobles, solo uno de los dos', () => {
    const a = mon('charizard', 50, ['growl'], { heldItemId: 'charizardite_x' });
    const b = { ...mon('beedrill', 51, ['growl'], { heldItemId: 'beedrillite' }), uid: 'b2' as never };
    const { engine, state } = start([a, b], [mon('snorlax', 50, ['splash']), { ...mon('snorlax', 49, ['splash']), uid: 'o2' as never }], { format: 'double' });
    const both = engine.submitActions(state, [{ kind: 'fight', actor: P0, moveSlot: 0, target: O0, gimmick: 'mega' }, { kind: 'fight', actor: { side: 'player', slot: 1 }, moveSlot: 0, target: O0, gimmick: 'mega' }]);
    expect(both.ok).toBe(false);
    expect(fight(engine, state, 'mega', 0, [{ kind: 'fight', actor: { side: 'player', slot: 1 }, moveSlot: 0, target: O0 }]).state.sides.player.party.map((p) => String(p.speciesId))).toEqual(['charizard_mega_x', 'beedrill']);
  });

  it('Ladrón y Desarme no se llevan la megapiedra de su Pokémon', () => {
    const { engine, state } = start([mon('snorlax', 60, ['knock_off'])], [mon('blastoise', 60, ['splash'], { heldItemId: 'blastoisinite' })]);
    expect(String(foe(fight(engine, state).state).heldItemId)).toBe('blastoisinite');
  });
});

describe('Regresión primigenia', () => {
  it('Kyogre con el Orbe Azul al salir: diluvio, y el fuego se apaga', () => {
    const { engine, state, events } = start([mon('charizard', 50, ['flamethrower'])], [mon('kyogre', 50, ['splash'], { heldItemId: 'blue_orb' })]);
    expect(String(foe(state).speciesId)).toBe('kyogre_primal');
    expect(msgs(events)).toContain('STRINGID_PKMNREVERTEDTOPRIMAL');
    expect(state.weather).toEqual({ weather: 'heavy_rain', turnsLeft: null });
    const r = fight(engine, state);
    expect(msgs(r.events)).toContain('STRINGID_MOVEFIZZLEDOUTINTHEHEAVYRAIN');
    expect(foe(r.state).currentHp).toBe(foe(r.state).stats.hp);
  });

  it('el clima primigenio no lo cambia un movimiento y se acaba al irse su dueño', () => {
    const { engine, state } = start([mon('ludicolo', 90, ['rain_dance', 'energy_ball'])], [mon('groudon', 5, ['splash'], { heldItemId: 'red_orb' }), { ...mon('snorlax', 50, ['splash']), uid: 'o2' as never }]);
    const r = fight(engine, state);
    expect(msgs(r.events)).toContain('STRINGID_EXTREMELYHARSHSUNLIGHTWASNOTLESSENED');
    expect(r.state.weather.weather).toBe('harsh_sun');
    const k = fight(engine, r.state, undefined, 1);
    expect(foe(k.state).currentHp).toBe(0);
    expect(msgs(k.events)).toContain('STRINGID_EXTREMESUNLIGHTFADED');
    expect(k.state.weather.weather).toBe('none');
  });
});
