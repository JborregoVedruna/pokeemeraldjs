import {
  BATTLE_RULES, DefaultDamageCalculator, DefaultPokemonFactory, MoveId, SeededRandom, TrainerId, TurnBasedBattleEngine, attemptCapture, ballModifier, battleProgress, canSkyBattle, experienceGain, monStats, playerGimmicks,
  type BattleAction, type BattleRule, type BattleState, type DomainEvent, type FeatureConfig, type PokemonData, type Trainer,
} from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, dataWith, startGame } from './harness';

const typeChart = await data.getTypeChart();
const [species, items] = await Promise.all([data.getAllSpecies(), data.getAllItems()]);
const allMoves = await data.getAllMoves();
const make = (id: string, level: number, known: string[], extra: Partial<PokemonData> = {}, seed = 3): PokemonData =>
  ({ ...new DefaultPokemonFactory().create({ species: species.get(id as never)!, level, moves: allMoves, template: { speciesId: id as never, level, moves: known as never } }, new SeededRandom(seed)).toJSON(), ...extra });
const trainer: Trainer = { id: TrainerId('T'), trainerClass: '', name: 'T', gender: 'male', party: [], items: [], aiFlags: [], doubleBattle: false, baseReward: 1, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '' };

interface Setup { mine: PokemonData[]; theirs: PokemonData[]; features?: FeatureConfig; progress?: Record<string, number | string>; seed?: number; wild?: boolean; double?: boolean; weather?: string }
const begin = async (o: Setup): Promise<{ engine: TurnBasedBattleEngine; state: BattleState }> => {
  const moves = await dataWith(o.features ?? {}).getAllMoves();
  const engine = new TurnBasedBattleEngine({ species, moves, items, typeChart, features: o.features ?? {} } as never, new DefaultDamageCalculator(), new SeededRandom(o.seed ?? 1));
  return { engine, state: engine.start({ kind: o.wild ? 'wild' : 'trainer', format: o.double ? 'double' : 'single', playerParty: o.mine, opponentParty: o.theirs, opponentTrainer: o.wild ? null : trainer, initialWeather: { weather: (o.weather ?? 'none') as never, turnsLeft: null }, ...(o.progress ? { progress: o.progress } : {}) }).state };
};
const hit = (slot = 0): BattleAction => ({ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: slot, target: { side: 'opponent', slot: 0 } });
const turn = async (o: Setup, ...slots: number[]): Promise<{ state: BattleState; events: DomainEvent[]; engine: TurnBasedBattleEngine }> => {
  const { engine, state: first } = await begin(o);
  let state = first;
  const events: DomainEvent[] = [];
  for (const slot of slots.length ? slots : [0]) {
    const r = engine.submitActions(state, [hit(slot), ...(o.double ? [{ kind: 'fight', actor: { side: 'player', slot: 1 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } } as BattleAction] : [])]);
    if (!r.ok) throw new Error(r.error.message);
    state = r.value.state;
    events.push(...r.value.events);
  }
  return { state, events, engine };
};
const damage = (events: readonly DomainEvent[], side = 'opponent'): number => events.flatMap((e) => (e.type === 'battle.damage_dealt' && e.target.side === side ? [e.amount] : []))[0] ?? 0;
const said = (events: readonly DomainEvent[], key: string): boolean => events.some((e) => e.type === 'battle.message' && e.key === key);
const foe = (s: BattleState): PokemonData => s.sides.opponent.party[0]!;
const old = (rule: BattleRule, generation: number): FeatureConfig => ({ [`rules.${rule}`]: generation });

describe('combates especiales', () => {
  it('inverso: lo poco eficaz pasa a muy eficaz, y las inmunidades se acaban', async () => {
    const o: Setup = { mine: [make('gastly', 50, ['lick'], { abilityId: 'none' as never })], theirs: [make('snorlax', 50, ['splash'])] };
    expect(damage((await turn(o)).events)).toBe(0);
    const inverse = (await turn({ ...o, progress: { inverse: 1 } })).events;
    expect(damage(inverse)).toBeGreaterThan(0);
    expect(said(inverse, 'super_effective')).toBe(true);
    // Los de tipo Volador reciben los de Tierra.
    const quake: Setup = { mine: [make('sandslash', 50, ['earthquake'])], theirs: [make('pidgeot', 50, ['splash'])] };
    expect(damage((await turn(quake)).events)).toBe(0);
    expect(said((await turn({ ...quake, progress: { inverse: 1 } })).events, 'super_effective')).toBe(true);
  });

  it('cláusula del sueño: a un segundo del mismo lado no se le puede dormir', async () => {
    const o: Setup = { mine: [make('breloom', 50, ['spore'])], theirs: [make('snorlax', 50, ['splash']), make('rattata', 50, ['splash'])], double: true };
    const both = async (progress?: Record<string, number>): Promise<string[]> => {
      const { engine, state } = await begin({ ...o, mine: [make('breloom', 90, ['spore']), make('parasect', 90, ['spore'], {}, 5)], ...(progress ? { progress } : {}) });
      const r = engine.submitActions(state, [hit(), { kind: 'fight', actor: { side: 'player', slot: 1 }, moveSlot: 0, target: { side: 'opponent', slot: 1 } }]);
      if (!r.ok) throw new Error(r.error.message);
      expect(said(r.value.events, 'STRINGID_BLOCKEDBYSLEEPCLAUSE')).toBe(!!progress);
      return r.value.state.sides.opponent.party.map((p) => p.status.kind);
    };
    expect(await both()).toEqual(['sleep', 'sleep']);
    expect((await both({ sleepClause: 1 })).sort()).toEqual(['none', 'sleep']);
  });

  it('quemadura por frío en lugar de congelar, con sus descripciones', async () => {
    const features: FeatureConfig = { 'battle.frostbite': true };
    const kinds = async (f: FeatureConfig): Promise<Set<string>> => {
      const out = new Set<string>();
      for (let seed = 0; seed < 60; seed++) out.add(foe((await turn({ mine: [make('jynx', 20, ['ice_beam'])], theirs: [make('snorlax', 90, ['splash'])], features: f, seed })).state).status.kind);
      return out;
    };
    expect([...(await kinds({}))].sort()).toEqual(['freeze', 'none']);
    expect([...(await kinds(features))].sort()).toEqual(['frostbite', 'none']);
    expect((await dataWith(features).getMove(MoveId('ice_beam'))).description).toMatch(/frostbite/);
    expect((await data.getMove(MoveId('ice_beam'))).description).toMatch(/freeze/);
    expect((await dataWith(features).getItem('ice_heal' as never)).description).toMatch(/frostbite/);
  });

  it('tras ganar a un salvaje se le puede lanzar una bola', async () => {
    const o: Setup = { wild: true, mine: [make('mewtwo', 90, ['psychic'])], theirs: [make('zigzagoon', 5, ['splash'])], progress: { catchAfterWin: 2 } };
    const { engine, state, events } = await turn(o);
    expect(state.phase).toBe('awaiting_catch');
    expect(said(events, 'STRINGID_VICTORYCATCH')).toBe(true);
    const caught = engine.submitCatch(state, 'poke_ball' as never);
    expect(caught.ok && caught.value.state.outcome?.kind).toBe('caught');
    const left = engine.submitCatch(state, null);
    expect(left.ok && left.value.state.outcome?.kind).toBe('win');
    expect(left.ok && left.value.events.some((e) => e.type === 'battle.exp_gained')).toBe(true);
    expect((await turn({ ...o, progress: {} })).state.outcome?.kind).toBe('win');
  });

  it('la IA lucha por el jugador hasta el final, sin experiencia', async () => {
    const { engine, state: first } = await begin({ mine: [make('mewtwo', 40, ['splash', 'psychic']), make('charizard', 80, ['flamethrower'])], theirs: [make('machamp', 45, ['cross_chop']), make('tyranitar', 60, ['crunch'])], progress: { aiPlays: 1 } });
    let state = first;
    const events: DomainEvent[] = [];
    for (let i = 0; i < 80 && state.phase !== 'finished'; i++) {
      const r = engine.submitActions(state, []);
      if (!r.ok) throw new Error(r.error.message);
      state = r.value.state;
      events.push(...r.value.events);
    }
    expect(state.phase).toBe('finished');
    expect(events.some((e) => e.type === 'battle.move_used' && e.moveId === 'psychic')).toBe(true);
    expect(events.some((e) => e.type === 'battle.exp_gained')).toBe(false);
  });

  it('combate aéreo: solo los que vuelan, y sin movimientos de suelo', async () => {
    const config = await dataWith({ 'skyBattle.strict': true }).getGameConfig();
    const can = (id: string, c = config): boolean => canSkyBattle(c, make(id, 20, ['tackle']), species.get(id as never));
    expect([can('pidgeot'), can('snorlax'), can('gastly'), can('spearow')]).toEqual([true, false, true, false]);
    expect(can('spearow', await data.getGameConfig())).toBe(true);
    const o: Setup = { mine: [make('gliscor', 50, ['dig'])], theirs: [make('pidgeot', 50, ['splash'])] };
    expect(said((await turn({ ...o, progress: { skyBattle: 1 } })).events, 'STRINGID_BUTITFAILED')).toBe(true);
    expect(said((await turn(o)).events, 'STRINGID_BUTITFAILED')).toBe(false);
  });

  it('las flags del juego los encienden', async () => {
    const player = (await startGame('01-littleroot')).app.session.requirePlayer().setFlag('FLAG_X');
    const progress = async (features: FeatureConfig, kind: 'wild' | 'trainer' = 'trainer') => battleProgress(await dataWith(features).getGameConfig(), player, kind);
    expect(await progress({})).toEqual({ obeyLevel: 10 });
    expect(await progress({ 'battle.inverseFlag': 'FLAG_X', 'battle.sleepClause': true, 'battle.aiPlaysFlag': 'FLAG_X', 'skyBattle.flag': 'FLAG_X' })).toMatchObject({ inverse: 1, sleepClause: 1, aiPlays: 1, skyBattle: 1 });
    expect(await progress({ 'battle.inverseFlag': 'FLAG_Y' })).toEqual({ obeyLevel: 10 });
    // Con la primera medalla y las reglas de la 3.ª, obedecen hasta el 20 y sube el Ataque.
    const badge = player.setFlag('FLAG_BADGE01_GET');
    expect(battleProgress(await dataWith({ 'rules.badgeBoost': 3 }).getGameConfig(), badge, 'wild')).toEqual({ obeyLevel: 20, badgeBoost: 'attack' });
  });

  it('Dinamax y Teraorbe del jugador, con su objeto y su flag', async () => {
    let player = (await startGame('01-littleroot')).app.session.requirePlayer().setFlag('FLAG_X');
    const use = async (features: FeatureConfig): Promise<readonly string[]> => playerGimmicks(player, await dataWith(features).getGameConfig());
    for (const id of ['dynamax_band', 'tera_orb']) {
      const bag = player.inventory.add('key_items', id as never, 1);
      if (bag.ok) player = player.withInventory(bag.value);
    }
    expect(await use({})).toEqual([]);
    expect(await use({ 'dynamax.flag': 'FLAG_X' })).toEqual(['dynamax']);
    expect(await use({ 'tera.chargedFlag': 'FLAG_X' })).toEqual(['tera']);
    expect(await use({ 'tera.chargedFlag': 'FLAG_Y' })).toEqual([]);
    expect(await use({ 'tera.alwaysCharged': true })).toEqual(['tera']);
  });

  it('la amistad sube las estadísticas hasta un 10 %', async () => {
    const mon = make('snorlax', 100, ['splash'], { friendship: 255 });
    const plain = monStats(species.get('snorlax' as never)!, mon);
    const boosted = monStats(await dataWith({ 'stats.friendshipBoost': true }).getSpecies('snorlax' as never), mon);
    expect(boosted.hp).toBe(plain.hp);
    expect(boosted.attack).toBe(plain.attack + Math.floor((plain.attack * 2550) / 25500));
    expect(monStats(await dataWith({ 'stats.friendshipBoost': true }).getSpecies('snorlax' as never), { ...mon, friendship: 0 })).toEqual(plain);
  });
});

describe('la generación de cada regla', () => {
  it('hay una función por regla', async () => {
    const config = await data.getGameConfig();
    expect(config.features).toEqual({});
    expect(BATTLE_RULES.length).toBeGreaterThan(150);
  });

  /** El daño del primer golpe con la regla de ahora y con la de otra generación. */
  const ratio = async (rule: BattleRule, generation: number, o: Setup, slots: number[] = [0], side = 'opponent'): Promise<number> => {
    const now = damage((await turn(o, ...slots)).events.slice(-60), side);
    const then = damage((await turn({ ...o, features: old(rule, generation) }, ...slots)).events.slice(-60), side);
    expect(now, rule).toBeGreaterThan(0);
    return Math.round((then / now) * 100) / 100;
  };
  const wall = (extra: Partial<PokemonData> = {}): PokemonData[] => [make('blissey', 100, ['splash'], { abilityId: 'none' as never, ...extra })];
  const attacker = (id: string, move: string, extra: Partial<PokemonData> = {}): PokemonData[] => [make(id, 50, [move], { abilityId: 'none' as never, ...extra })];
  const near = (value: number, wanted: number): void => expect(Math.abs(value - wanted)).toBeLessThan(0.1);

  it('el daño de los movimientos', async () => {
    near(await ratio('knockOffDmg', 5, { mine: attacker('machamp', 'knock_off'), theirs: wall({ heldItemId: 'leftovers' as never }) }), 1 / 1.5);
    near(await ratio('burnFacadeDmg', 5, { mine: attacker('machamp', 'facade', { status: { kind: 'burn' } }), theirs: wall() }), 0.5);
    near(await ratio('sandstormSolarBeam', 2, { mine: attacker('venusaur', 'solar_beam', { heldItemId: 'power_herb' as never }), theirs: wall(), weather: 'sandstorm' }), 2);
    near(await ratio('lightBallAttackBoost', 3, { mine: attacker('pikachu', 'iron_tail', { heldItemId: 'light_ball' as never }), theirs: wall(), seed: 4 }), 0.5);
    near(await ratio('soulDewBoost', 6, { mine: attacker('latios', 'surf', { heldItemId: 'soul_dew' as never }), theirs: wall() }), 1.5);
    near(await ratio('transistorBoost', 8, { mine: attacker('regieleki', 'thunderbolt', { abilityId: 'transistor' as never }), theirs: wall() }), 1.5 / 1.3);
    near(await ratio('ateMultiplier', 6, { mine: attacker('sylveon', 'swift', { abilityId: 'pixilate' as never }), theirs: wall() }), 1.3 / 1.2);
    near(await ratio('explosionDefense', 4, { mine: [make('golem', 25, ['explosion'], { abilityId: 'none' as never })], theirs: wall() }), 2);
    near(await ratio('multipleTargetsDmg', 3, { double: true, mine: attacker('vaporeon', 'icy_wind').concat(attacker('snorlax', 'splash')), theirs: [...wall(), make('snorlax', 90, ['splash'], {}, 9)] }), 0.5 / 0.75);
  });

  it('lo que pierde quien está quemado, atrapado o choca', async () => {
    near(await ratio('burnDamage', 6, { mine: wall({ status: { kind: 'burn' } }), theirs: wall() }, [0], 'player'), 2);
    near(await ratio('recoilIfMissDmg', 1, { mine: attacker('hitmonlee', 'high_jump_kick'), theirs: attacker('gastly', 'splash') }, [0], 'player'), 0.01);
    expect(damage((await turn({ mine: attacker('hitmonlee', 'high_jump_kick'), theirs: attacker('gastly', 'splash'), features: old('crashIfTargetImmune', 3) })).events, 'player')).toBe(0);
    near(await ratio('roughSkinDmg', 3, { mine: attacker('machamp', 'karate_chop'), theirs: wall({ abilityId: 'rough_skin' as never }) }, [0], 'player'), 0.5);
    const cursed = async (g: number): Promise<number> => damage((await turn({ mine: attacker('dragonite', 'fire_spin'), theirs: wall(), features: old('bindingDamage', g), seed: 3 })).events.filter((e) => e.type === 'battle.damage_dealt').slice(1));
    near((await cursed(5)) / (await cursed(9)), 0.5);
  });

  it('inmunidades de tipo y de habilidad', async () => {
    const status = async (rule: BattleRule, g: number, mine: PokemonData[], theirs: PokemonData[]): Promise<string> => foe((await turn({ mine, theirs, features: old(rule, g) })).state).status.kind;
    expect(await status('paralyzeElectric', 9, attacker('jigglypuff', 'glare'), attacker('raichu', 'splash'))).toBe('none');
    expect(await status('paralyzeElectric', 5, attacker('jigglypuff', 'glare'), attacker('raichu', 'splash'))).toBe('paralysis');
    expect(await status('glareGhost', 9, attacker('arbok', 'glare'), attacker('gastly', 'splash'))).toBe('paralysis');
    expect(await status('glareGhost', 3, attacker('arbok', 'glare'), attacker('gastly', 'splash'))).toBe('none');
    expect(await status('powderGrass', 5, attacker('breloom', 'spore'), attacker('tangela', 'splash'))).toBe('sleep');
    expect(await status('powderGrass', 9, attacker('breloom', 'spore'), attacker('tangela', 'splash'))).toBe('none');
    expect(await status('darkVoidFail', 9, attacker('smeargle', 'dark_void'), wall())).toBe('none');
    const stat = async (rule: BattleRule, g: number, o: Setup, side: 'player' | 'opponent', name: 'attack' | 'evasion' | 'speed' | 'spDefense' | 'defense'): Promise<number> => (await turn({ ...o, features: old(rule, g) })).state.sides[side].active[0]!.stages[name];
    const grow: Setup = { mine: attacker('venusaur', 'growth'), theirs: wall() };
    expect([await stat('growthStatRaise', 9, grow, 'player', 'attack'), await stat('growthStatRaise', 4, grow, 'player', 'attack')]).toEqual([1, 0]);
    const small: Setup = { mine: attacker('clefairy', 'minimize'), theirs: wall() };
    expect([await stat('minimizeEvasion', 9, small, 'player', 'evasion'), await stat('minimizeEvasion', 4, small, 'player', 'evasion')]).toEqual([2, 1]);
    const spin: Setup = { mine: attacker('starmie', 'rapid_spin'), theirs: wall() };
    expect([await stat('speedBuffingRapidSpin', 9, spin, 'player', 'speed'), await stat('speedBuffingRapidSpin', 7, spin, 'player', 'speed')]).toEqual([1, 0]);
  });

  it('turnos: sueño, Mofa, Otra Vez y Viento Afín', async () => {
    const longest = async (features: FeatureConfig): Promise<number> => {
      let most = 0;
      for (let seed = 0; seed < 40; seed++) {
        const s = foe((await turn({ mine: attacker('breloom', 'spore'), theirs: [make('snorlax', 5, ['splash'])], features, seed })).state).status;
        if (s.kind === 'sleep') most = Math.max(most, s.turnsLeft);
      }
      return most;
    };
    expect([await longest({}), await longest(old('sleepTurns', 4)), await longest(old('sleepTurns', 10))]).toEqual([3, 4, 2]);
    const wind = async (features: FeatureConfig): Promise<number> => (await turn({ mine: attacker('pidgeot', 'tailwind'), theirs: wall(), features })).state.sides.player.conditions.tailwindTurns;
    expect([await wind({}), await wind(old('tailwindTurns', 4))]).toEqual([3, 2]);
    const taunted = async (mine: PokemonData[]): Promise<number> => Number((await turn({ mine, theirs: [make('machop', 50, ['karate_chop'])] })).state.sides.opponent.active[0]!.vol?.['taunt'] ?? 0);
    expect(await taunted([make('jolteon', 90, ['taunt'])])).toBe(2);
    expect(await taunted([make('snorlax', 40, ['taunt'])])).toBe(3);
  });

  it('Teletransporte cambia de Pokémon o huye', async () => {
    const o: Setup = { wild: true, mine: [make('abra', 50, ['teleport']), make('snorlax', 50, ['splash'])], theirs: wall() };
    expect((await turn(o)).state.phase).toBe('awaiting_switch');
    expect((await turn({ ...o, features: old('teleportBehavior', 7) })).state.outcome?.kind).toBe('fled');
  });

  it('físico o especial por el tipo, hasta la 3.ª', async () => {
    const move = async (id: string, f: FeatureConfig): Promise<string> => (await dataWith(f).getMove(MoveId(id))).category;
    expect([await move('crunch', {}), await move('crunch', old('physicalSpecialSplit', 3)), await move('shadow_ball', old('physicalSpecialSplit', 3)), await move('growl', old('physicalSpecialSplit', 3))]).toEqual(['physical', 'special', 'physical', 'status']);
  });

  it('elegir movimientos y escapar', async () => {
    const slots = async (mine: PokemonData[], features: FeatureConfig = {}, theirs = wall()): Promise<number[]> => {
      const { engine, state } = await begin({ mine, theirs, features });
      return engine.legalActions(state, { side: 'player', slot: 0 }).flatMap((a) => (a.kind === 'fight' ? [a.moveSlot] : []));
    };
    const eater = [make('swalot', 50, ['belch', 'tackle'])];
    expect([await slots(eater), await slots(eater, old('belchSelectable', 10))]).toEqual([[1], [0, 1]]);
    const spitter = [make('swalot', 50, ['spit_up', 'tackle'])];
    expect([await slots(spitter), await slots(spitter, old('spitUpSelectable', 10))]).toEqual([[0, 1], [1]]);
    const leaves = async (features: FeatureConfig): Promise<boolean> => {
      const { engine, state } = await begin({ mine: [make('gastly', 50, ['lick']), make('snorlax', 50, ['splash'])], theirs: [make('wobbuffet', 50, ['splash'], { abilityId: 'shadow_tag' as never })], features });
      return engine.legalActions(state, { side: 'player', slot: 0 }).some((a) => a.kind === 'switch');
    };
    expect([await leaves({}), await leaves(old('ghostsEscape', 5))]).toEqual([true, false]);
  });

  it('bolas y captura', () => {
    const wild = make('magikarp', 10, ['splash']);
    const ball = (ballId: string, features: FeatureConfig = {}, turns = 3): number => ballModifier({ ballId, base: 1, wild, wildSpecies: species.get('magikarp' as never)!, wildTypes: ['water'], player: null, turns, context: { fishing: true, dark: true, owned: true }, rules: { features } }).multiplier;
    expect([ball('net_ball'), ball('net_ball', old('netBallModifier', 6)), ball('dusk_ball'), ball('dusk_ball', old('duskBallModifier', 6)), ball('lure_ball'), ball('lure_ball', old('lureBallModifier', 7)), ball('timer_ball', old('timerBallModifier', 4))]).toEqual([3.5, 3, 3, 3.5, 4, 5, 1.3]);
    const odds = (features: FeatureConfig): number => attemptCapture({ maxHp: 100, currentHp: 50, level: 5, catchRate: 45, status: { kind: 'sleep', turnsLeft: 2 }, ballMultiplier: 1, rules: { features } }, new SeededRandom(1)).odds;
    expect(odds(old('lowLevelCatchBonus', 7))).toBeLessThan(odds(old('lowLevelCatchBonus', 8)));
    expect(odds(old('incapacitatedCatchBonus', 4))).toBeLessThan(odds({}));
  });

  it('experiencia: sin escalar, contra entrenadores y repartida', () => {
    const base = { baseExpYield: 140, defeatedLevel: 20, receiverLevel: 40 };
    expect(experienceGain({ ...base, scaled: false })).toBe(400);
    expect(experienceGain({ ...base, scaled: false, trainer: true })).toBe(600);
    expect(experienceGain({ ...base, scaled: false, split: { fought: 2, sharers: 0, holds: false } })).toBe(200);
    expect(experienceGain({ ...base, scaled: false, split: { fought: 1, sharers: 2, holds: true } })).toBe(300);
    expect(experienceGain(base)).toBeLessThan(400);
  });

  it('el orden cambia si cambia la Velocidad a mitad de turno', async () => {
    const order = async (features: FeatureConfig): Promise<string[]> => {
      const { engine, state } = await begin({ double: true, features, mine: [make('ninjask', 90, ['tailwind']), make('snorlax', 60, ['tackle'])], theirs: [make('magneton', 40, ['tackle']), make('slowbro', 20, ['tackle'])] });
      const r = engine.submitActions(state, [hit(), { kind: 'fight', actor: { side: 'player', slot: 1 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } }]);
      return r.ok ? r.value.events.flatMap((e) => (e.type === 'battle.move_used' ? [`${e.user.side}${e.user.slot}`] : [])) : [];
    };
    const speeds = [make('snorlax', 60, ['tackle']).stats.speed, make('magneton', 40, ['tackle']).stats.speed];
    expect(speeds[0]!).toBeLessThan(speeds[1]!);
    expect((await order({}))[1]).toBe('player1');
    expect((await order(old('recalcTurnAfterActions', 7)))[1]).toBe('opponent0');
  });
});
