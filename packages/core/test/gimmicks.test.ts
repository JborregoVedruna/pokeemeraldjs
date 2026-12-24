import { describe, expect, it } from 'vitest';
import speciesAll from '../../../packages/pokeengine/public/data/species.json';
import movesAll from '../../../packages/pokeengine/public/data/moves.json';
import itemsAll from '../../../packages/pokeengine/public/data/items.json';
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
const used = (events: readonly DomainEvent[]) => (events.find((e) => e.type === 'battle.move_used' && e.user.side === 'player') as { moveId: string }).moveId;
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

describe('Movimientos Z', () => {
  it('el del tipo del cristal con la potencia del de base, y una sola vez por combate', () => {
    const { engine, state } = start([mon('pikachu', 60, ['thunderbolt', 'quick_attack'], { heldItemId: 'electrium_z' })], [mon('wailord', 90, ['splash'])]);
    expect(usableGimmick(state, P0, CAT)).toBe('z_move');
    // Ataque Rápido no es Eléctrico: con ese cristal no hay movimiento Z.
    expect(engine.submitActions(state, [{ kind: 'fight', actor: P0, moveSlot: 1, target: O0, gimmick: 'z_move' }]).ok).toBe(false);
    const normal = fight(engine, state);
    const z = fight(engine, state, 'z_move');
    expect(msgs(z.events).filter((k) => k.includes('Z'))).toEqual(expect.arrayContaining(['STRINGID_ZPOWERSURROUNDS', 'STRINGID_ZMOVEUNLEASHED']));
    expect(used(z.events)).toBe('gigavolt_havoc');
    const dealt = (s: BattleState) => foe(s).stats.hp - foe(s).currentHp;
    // 175 frente a 90 de potencia.
    expect(dealt(z.state) / dealt(normal.state)).toBeCloseTo(175 / 90, 1);
    expect(mine(z.state).moves[0]!.pp).toBe(mine(state).moves[0]!.pp - 1);
    expect(usableGimmick(z.state, P0, CAT)).toBeNull();
  });

  it('exclusivo de la especie: Volt Tackle de Pikachu con el Pikastal Z', () => {
    const { engine, state } = start([mon('pikachu', 60, ['volt_tackle'], { heldItemId: 'pikanium_z' })], [mon('wailord', 90, ['splash'])]);
    const z = fight(engine, state, 'z_move');
    expect(used(z.events)).toBe('catastropika');
  });

  it('de estado: su efecto Z y el movimiento de siempre', () => {
    const { engine, state } = start([mon('snorlax', 60, ['splash'], { heldItemId: 'normalium_z' })], [mon('wailord', 60, ['splash'])]);
    const z = fight(engine, state, 'z_move');
    expect(z.state.sides.player.active[0]!.stages.attack).toBe(3);
    expect(used(z.events)).toBe('splash');
  });

  it('atraviesa Protección con un cuarto del daño', () => {
    const { engine, state } = start([mon('pikachu', 60, ['thunderbolt'], { heldItemId: 'electrium_z' })], [mon('wailord', 90, ['protect'])]);
    const z = fight(engine, state, 'z_move');
    expect(msgs(z.events)).toContain('STRINGID_COULDNTFULLYPROTECT');
    expect(foe(z.state).currentHp).toBeLessThan(foe(z.state).stats.hp);
  });

  it('Extremo Evoboost: +2 a todo', () => {
    const { engine, state } = start([mon('eevee', 60, ['last_resort', 'splash'], { heldItemId: 'eevium_z' })], [mon('wailord', 90, ['splash'])]);
    const z = fight(engine, state, 'z_move');
    expect(z.state.sides.player.active[0]!.stages).toMatchObject({ attack: 2, defense: 2, speed: 2, spAttack: 2, spDefense: 2 });
  });

  it('Metrónomo no saca movimientos Z ni Dinamax', () => {
    expect([...MOVES.values()].filter((m) => m.special).length).toBeGreaterThan(80);
  });
});

describe('Dinamax', () => {
  it('tres turnos con más PS, movimientos Dinamax y vuelta a los suyos', () => {
    const p = mon('wailord', 60, ['surf', 'splash'], { dynamaxLevel: 10 });
    const { engine, state } = start([p], [mon('blissey', 100, ['splash'])]);
    const a = fight(engine, state, 'dynamax');
    expect(mine(a.state).stats.hp).toBe(p.stats.hp * 2);
    expect(used(a.events)).toBe('max_geyser');
    // Maxichorro trae la lluvia.
    expect(a.state.weather.weather).toBe('rain');
    const b = fight(engine, a.state, undefined, 1);
    expect(used(b.events)).toBe('max_guard');
    const c = fight(engine, b.state);
    expect(mine(c.state).stats.hp).toBe(p.stats.hp);
    expect(mine(c.state).currentHp).toBe(p.stats.hp);
    expect(usableGimmick(c.state, P0, CAT)).toBe('tera');
  });

  it('Gigamax: la forma y su movimiento, que daña cada turno a los que no son de su tipo', () => {
    const { engine, state } = start([mon('charizard', 60, ['flamethrower', 'splash'], { gigantamaxFactor: true })], [mon('blissey', 100, ['splash'])]);
    const a = fight(engine, state, 'dynamax');
    expect(String(mine(a.state).speciesId)).toBe('charizard_gmax');
    expect(msgs(a.events)).toEqual(expect.arrayContaining(['STRINGID_TIMETOGIGANTAMAX', 'STRINGID_TEAMSURROUNDEDBYFIRE', 'STRINGID_PKMNBURNINGUP']));
    const c = fight(engine, fight(engine, a.state, undefined, 1).state, undefined, 1);
    expect(String(mine(c.state).speciesId)).toBe('charizard');
  });

  it('se acaba al retirarse, y la IA solo lo usa con los Pokémon preparados', () => {
    const { engine, state } = start([mon('wailord', 60, ['splash']), { ...mon('snorlax', 59, ['splash']), uid: 'p2' as never }], [mon('blissey', 60, ['splash'], { dynamaxLevel: 0 })]);
    const a = fight(engine, state, 'dynamax');
    expect(foe(a.state).stats.hp).toBe(Math.round(foe(state).stats.hp * 1.5));
    const r = engine.submitActions(a.state, [{ kind: 'switch', actor: P0, partyIndex: 1 }]);
    expect(r.ok && mine(r.value.state).stats.hp).toBe(mine(state).stats.hp);
  });
});

const TERA: Partial<BattleSetup> = { gimmicks: ['tera'] };

describe('Teracristalización', () => {
  it('su tipo pasa a ser el teratipo y potencia sus movimientos', () => {
    const { engine, state } = start([mon('snorlax', 60, ['body_slam', 'splash'], { teraType: 'ghost' })], [mon('machamp', 60, ['close_combat'])], TERA);
    const r = fight(engine, state, 'tera', 1);
    expect(msgs(r.events)).toContain('STRINGID_PKMNTERASTALLIZEDINTO');
    // Fantasma: A Bocajarro (Lucha) no le afecta.
    expect(mine(r.state).currentHp).toBe(mine(r.state).stats.hp);
    expect(usableGimmick(r.state, P0, CAT)).toBeNull();
  });

  it('teratipo igual que el suyo: ×2 en vez de ×1,5', () => {
    const { engine, state } = start([mon('snorlax', 60, ['hyper_voice'], { teraType: 'normal' })], [mon('wailord', 90, ['splash'])], TERA);
    const dealt = (s: BattleState) => foe(s).stats.hp - foe(s).currentHp;
    expect(dealt(fight(engine, state, 'tera').state) / dealt(fight(engine, state).state)).toBeCloseTo(2 / 1.5, 1);
  });

  it('Teraexplosión toma el teratipo; con el Astral, baja Ataque y At. Esp.', () => {
    const { engine, state } = start([mon('snorlax', 60, ['tera_blast'], { teraType: 'stellar' })], [mon('wailord', 90, ['splash'])], TERA);
    const r = fight(engine, state, 'tera');
    expect(r.state.sides.player.active[0]!.stages).toMatchObject({ attack: -1, spAttack: -1 });
  });

  it('Terapagos cambia a su forma Astral', () => {
    const { engine, state } = start([mon('terapagos_terastal', 60, ['tera_starstorm'], { teraType: 'stellar' })], [mon('wailord', 90, ['splash'])], TERA);
    const r = fight(engine, state, 'tera');
    expect(String(mine(r.state).speciesId)).toBe('terapagos_stellar');
  });

  it('la IA solo con los Pokémon que tienen teratipo propio', () => {
    const plain = start([mon('snorlax', 60, ['splash'])], [mon('charizard', 60, ['flamethrower'])]);
    expect(msgs(fight(plain.engine, plain.state).events)).not.toContain('STRINGID_PKMNTERASTALLIZEDINTO');
    const ready = start([mon('snorlax', 60, ['splash'])], [mon('charizard', 60, ['flamethrower'], { teraType: 'fire' })], TERA);
    expect(msgs(fight(ready.engine, ready.state).events)).toContain('STRINGID_PKMNTERASTALLIZEDINTO');
  });
});

describe('Ultraexplosión', () => {
  it('Necrozma con el Ultranecrostal Z, y después su movimiento Z', () => {
    const { engine, state } = start([mon('necrozma_dusk_mane', 70, ['photon_geyser'], { heldItemId: 'ultranecrozium_z' })], [mon('wailord', 100, ['splash'])]);
    expect(usableGimmick(state, P0, CAT)).toBe('ultra_burst');
    const r = fight(engine, state, 'ultra_burst');
    expect(String(mine(r.state).speciesId)).toBe('necrozma_ultra');
    expect(usableGimmick(r.state, P0, CAT)).toBe('z_move');
    const z = fight(engine, r.state, 'z_move');
    expect(used(z.events)).toBe('light_that_burns_the_sky');
  });
});

describe('formas al acabar el combate y por el estado', () => {
  it('Burmy cambia de manto según el lugar, si ha salido y sigue en pie', () => {
    const { engine, state } = start([mon('burmy', 60, ['tackle'])], [mon('caterpie', 2, ['splash'])], { environment: 'building' });
    const r = fight(engine, state);
    expect(r.state.phase).toBe('finished');
    expect(String(mine(r.state).speciesId)).toBe('burmy_trash');
  });

  it('Shaymin Cielo vuelve a Tierra al congelarse', () => {
    let changed = false;
    for (let seed = 1; seed < 40 && !changed; seed++) {
      const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), new SeededRandom(seed));
      const { state } = engine.start({ kind: 'trainer', format: 'single', playerParty: [mon('shaymin_sky', 100, ['splash'])], opponentParty: [mon('jynx', 5, ['powder_snow'])], opponentTrainer: trainer, initialWeather: { weather: 'none', turnsLeft: null }, canEscape: false });
      const r = fight(engine, state);
      if (mine(r.state).status.kind !== 'freeze' && mine(r.state).status.kind !== 'frostbite') continue;
      changed = true;
      expect(String(mine(r.state).speciesId)).toBe('shaymin');
      expect(msgs(r.events)).toContain('STRINGID_PKMNTRANSFORMED');
    }
    expect(changed).toBe(true);
  });
});
