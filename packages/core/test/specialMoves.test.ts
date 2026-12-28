import { describe, expect, it } from 'vitest';
import speciesAll from '../../../packages/pokeengine/public/data/species.json';
import movesAll from '../../../packages/pokeengine/public/data/moves.json';
import itemsAll from '../../../packages/pokeengine/public/data/items.json';
import stringsAll from '../../../packages/pokeengine/public/data/strings-en.json';
import battleTexts from '../../pokeengine/src/text/battle-en.json';
import { DefaultDamageCalculator, DefaultPokemonFactory, SeededRandom, TurnBasedBattleEngine, type BattleCatalog, type BattleState, type DomainEvent, type Item, type Move, type PokemonData, type RandomSource, type Species } from '../src';
import { MidRandom, TYPE_CHART } from './helpers';

/** Los movimientos Z, Dinamax y Gigamax, uno a uno: qué le hacen al campo, al clima y a los dos bandos. */
const SPECIES = new Map((speciesAll as unknown as Species[]).map((s) => [s.id as string, s]));
const MOVES = new Map((movesAll as unknown as Move[]).map((m) => [m.id as string, m]));
const CAT = { species: SPECIES, moves: MOVES, items: new Map((itemsAll as unknown as Item[]).map((i) => [i.id as string, i])), typeChart: TYPE_CHART } as unknown as BattleCatalog;
const mon = (id: string, moves: string[], patch: Partial<Record<keyof PokemonData, unknown>> = {}): PokemonData => ({
  ...new DefaultPokemonFactory().create({ species: SPECIES.get(id)!, level: 60, moves: MOVES, template: { speciesId: id as never, level: 60, nature: 'hardy', moves: moves as never } }, new SeededRandom(id.length)).toJSON(), ...(patch as Partial<PokemonData>),
});
const slot = (side: 'player' | 'opponent', n: 0 | 1) => ({ side, slot: n }) as const;
/** Un turno en doble: lo usa Swampert contra Blissey; su compañera y los rivales usan lo que tengan. */
const play = (move: string, { random = new MidRandom() as RandomSource, user = {}, ally = {}, foes = {}, foeMove = 'growl', turns = 1, target = 0, before }: { random?: RandomSource; user?: object; ally?: object; foes?: object; foeMove?: string; turns?: number; target?: 0 | 1; before?: (s: BattleState) => BattleState } = {}) => {
  const engine = new TurnBasedBattleEngine(CAT, new DefaultDamageCalculator(), random);
  const hp = { hp: 900, attack: 60, defense: 200, spAttack: 60, spDefense: 200, speed: 20 };
  const tough = { stats: hp, currentHp: 900 };
  let { state } = engine.start({ kind: 'wild', format: 'double', playerParty: [mon('swampert', [move, 'growl'], { ...tough, gender: 'male', stats: { ...hp, speed: 90 }, ...user }), mon('gardevoir', ['growl'], { ...tough, ...ally })], opponentParty: [mon('blissey', [foeMove], { ...tough, gender: 'female', abilityId: 'natural_cure', ...foes }), mon('machamp', [foeMove], { ...tough, gender: 'female', ...foes })], opponentTrainer: null, initialWeather: { weather: 'none', turnsLeft: null } });
  if (before) state = before(state);
  const events: DomainEvent[] = [];
  for (let i = 0; i < turns; i++) {
    const r = engine.submitActions(state, [0, 1].map((n) => ({ kind: 'fight' as const, actor: slot('player', n as 0 | 1), moveSlot: n === 0 && i > 0 ? 1 : 0, target: slot('opponent', target) })));
    if (!r.ok) throw new Error(r.error.message);
    events.push(...r.value.events);
    state = r.value.state;
  }
  return { state, events, keys: events.flatMap((e) => (e.type === 'battle.message' ? [e.key] : [])) };
};

describe('los movimientos especiales', () => {
  const known = new Set([...Object.keys(stringsAll), ...Object.keys(battleTexts)]);
  it('ninguno rompe el combate ni dice un texto que no existe', () => {
    const problems: string[] = [];
    let n = 0;
    for (const move of MOVES.values()) if (move.special) for (let seed = 0; seed < 3; seed++) {
      try {
        for (const key of play(String(move.id), { random: new SeededRandom(++n), turns: 3 }).keys) if (!known.has(key) && !known.has(`battle.${key}`)) problems.push(`${move.id}: ${key}`);
      } catch (error) {
        problems.push(`${move.id}: ${(error as Error).message}`);
      }
    }
    expect([...new Set(problems)]).toEqual([]);
    expect(n).toBeGreaterThan(200);
  }, 60_000);

  it.each([['max_flare', 'sun'], ['max_geyser', 'rain'], ['max_rockfall', 'sandstorm'], ['max_hailstorm', 'hail']])('%s trae su clima cinco turnos; con la roca, ocho', (move, weather) => {
    expect(play(move).state.weather).toEqual({ weather, turnsLeft: 4 });
    const rock = { sun: 'heat_rock', rain: 'damp_rock', sandstorm: 'smooth_rock', hail: 'icy_rock' }[weather];
    expect(play(move, { user: { heldItemId: rock } }).state.weather).toEqual({ weather, turnsLeft: 7 });
    // Si ya está, se queda como estaba.
    expect(play(move, { before: (s) => ({ ...s, weather: { weather: weather as never, turnsLeft: 3 } }) }).state.weather.turnsLeft).toBe(2);
  });

  it.each([['max_lightning', 'electric'], ['max_overgrowth', 'grassy'], ['max_starfall', 'misty'], ['max_mindstorm', 'psychic']])('%s pone su campo', (move, terrain) => {
    const { state, keys } = play(move);
    expect(state.field).toMatchObject({ terrain, terrainTurns: 4 });
    expect(keys).toContain(`STRINGID_TERRAINBECOMES${{ electric: 'ELECTRIC', grassy: 'GRASSY', misty: 'MISTY', psychic: 'PSYCHIC' }[terrain]}`);
    expect(play(move, { user: { heldItemId: 'terrain_extender' } }).state.field).toMatchObject({ terrainTurns: 7 });
  });

  it.each([['g_max_vine_lash', 'VINES'], ['g_max_wildfire', 'FIRE'], ['g_max_cannonade', 'VORTEX'], ['g_max_volcalith', 'ROCKS']])('%s hace daño varios turnos a los que no son de su tipo', (move, word) => {
    const { keys } = play(move, { turns: 6 });
    expect(keys.filter((k) => k.includes(word)).length).toBeGreaterThanOrEqual(1);
    const hurt = keys.filter((k) => /HURTBYVINES|BURNINGUP|HURTBYVORTEX|HURTBYROCKSTHROWN/.test(k));
    expect(hurt.length).toBe(8);
    // Otro mientras dura no lo alarga.
    expect(play(move, { before: (s) => ({ ...s, field: { ...s.field, 'nonTypes:opponent': 2, 'nonTypes:opponent:type': 'grass' } }) }).keys.filter((k) => k.startsWith('STRINGID_TEAM'))).toEqual([]);
  });

  it.each([['g_max_centiferno'], ['g_max_sandblast']])('%s encierra a los dos rivales', (move) => {
    const { state, events } = play(move);
    expect(state.sides.opponent.active.map((a) => Number(a?.vol?.['wrapTurns'] ?? 0) > 0)).toEqual([true, true]);
    expect(events.some((e) => e.type === 'battle.damage_dealt')).toBe(true);
    expect(play(move, { user: { heldItemId: 'grip_claw' } }).state.sides.opponent.active.map((a) => a?.vol?.['wrapTurns'])).toEqual([6, 6]);
  });

  it('los de estado se lo ponen a los dos, menos con Velo Sagrado', () => {
    const status = (move: string, extra = {}) => play(move, extra).state.sides.opponent.party.map((p) => p.status.kind);
    expect(status('g_max_malodor')).toEqual(['poison', 'poison']);
    expect(status('g_max_volt_crash')).toEqual(['paralysis', 'paralysis']);
    for (const move of ['g_max_befuddle', 'g_max_stun_shock']) expect(status(move).every((k) => k !== 'none')).toBe(true);
    const safe = (s: BattleState): BattleState => ({ ...s, sides: { ...s.sides, opponent: { ...s.sides.opponent, conditions: { ...s.sides.opponent.conditions, safeguardTurns: 3 } } } });
    expect(status('g_max_malodor', { before: safe })).toEqual(['none', 'none']);
  });

  it('confundir, enamorar, atormentar y no dejar salir', () => {
    expect(play('g_max_smite').events.filter((e) => /confus/i.test(e.type) || (e.type === 'battle.message' && /CONFUS/.test(e.key))).length).toBeGreaterThanOrEqual(2);
    expect(play('g_max_cuddle').keys.filter((k) => k === 'STRINGID_PKMNFELLINLOVE')).toHaveLength(2);
    expect(play('g_max_cuddle', { user: { gender: 'female' } }).keys).not.toContain('STRINGID_PKMNFELLINLOVE');
    expect(play('g_max_cuddle', { foes: { abilityId: 'oblivious' } }).keys).not.toContain('STRINGID_PKMNFELLINLOVE');
    expect(play('g_max_meltdown').keys.filter((k) => k === 'STRINGID_PKMNSUBJECTEDTOTORMENT')).toHaveLength(2);
    // De tipo Fantasma: a la de tipo Normal no se le puede apuntar.
    expect(play('g_max_terror', { target: 1 }).keys.filter((k) => k === 'STRINGID_TARGETCANTESCAPENOW')).toHaveLength(2);
  });

  it('los que ayudan a los suyos: críticos, bayas gastadas, vida, estados y Velo Aurora', () => {
    expect(play('g_max_chi_strike').keys.filter((k) => k === 'STRINGID_PKMNGETTINGPUMPED')).toHaveLength(2);
    const replenish = play('g_max_replenish', { user: { uid: 'yo' }, before: (s) => ({ ...s, field: { ...s.field, 'consumed:player:yo': 'oran_berry' } }), random: new SeededRandom(3) });
    expect(replenish.state.sides.player.party[0]!.heldItemId ?? null).toBe(replenish.keys.includes('STRINGID_XFOUNDONEY') ? 'oran_berry' : null);
    const heal = play('g_max_finale', { user: { currentHp: 100 }, ally: { currentHp: 200 } });
    expect(heal.state.sides.player.party.map((p) => p.currentHp)).toEqual([250, 350]);
    const cured = play('g_max_sweetness', { user: { status: { kind: 'burn' } }, ally: { status: { kind: 'poison' } } });
    expect(cured.state.sides.player.party.map((p) => p.status.kind)).toEqual(['none', 'none']);
    expect(cured.events.filter((e) => e.type === 'battle.status_cured')).toHaveLength(2);
    const veil = play('g_max_resonance');
    expect(veil.keys).toContain('STRINGID_PKMNAURORAVEIL');
    expect(veil.state.sides.player.conditions.auroraVeilTurns).toBe(4);
    expect(play('g_max_resonance', { user: { heldItemId: 'light_clay' } }).state.sides.player.conditions.auroraVeilTurns).toBe(7);
  });

  it('PP, gravedad, defensas y trampas del rival', () => {
    const { state, keys } = play('g_max_depletion', { before: (s) => ({ ...s, sides: { ...s.sides, opponent: { ...s.sides.opponent, active: s.sides.opponent.active.map((a) => a && { ...a, lastMoveId: 'growl' }) as never } } }) });
    expect(keys.filter((k) => k === 'STRINGID_PKMNREDUCEDPP')).toHaveLength(2);
    // Dos menos por el movimiento y uno por usar Gruñido.
    expect(state.sides.opponent.party[0]!.moves[0]!.pp).toBe(MOVES.get('growl')!.pp - 3);
    expect(play('g_max_gravitas').keys).toContain('STRINGID_GRAVITYINTENSIFIED');
    const guarded = (s: BattleState): BattleState => ({ ...s, sides: { ...s.sides, opponent: { ...s.sides.opponent, conditions: { ...s.sides.opponent.conditions, reflectTurns: 4, lightScreenTurns: 4, auroraVeilTurns: 4, spikes: 2 } as never } } });
    expect(play('g_max_wind_rage', { before: guarded }).state.sides.opponent.conditions).toMatchObject({ reflectTurns: 0, lightScreenTurns: 0, auroraVeilTurns: 0 });
    expect(play('g_max_steelsurge').state.sides.opponent.conditions.steelsurge).toBe(true);
    expect(play('g_max_stonesurge').state.sides.opponent.conditions.stealthRock).toBe(true);
  });
});
