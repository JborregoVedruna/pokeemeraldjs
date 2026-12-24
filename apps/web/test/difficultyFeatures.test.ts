import {
  AI_FLAG_BITS, DefaultDamageCalculator, DefaultPokemonFactory, ScriptEngine, SeededRandom, TrainerId, TurnBasedBattleEngine, addEffortValues, battleProgress, cappedExp, effortGain, evCap, levelCap, pickParty, trainerAt,
  type BattleAction, type BattleState, type FeatureConfig, type PokemonData, type Trainer, type TrainerAiFlag, type TrainerPokemonTemplate,
} from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, dataWith, readSave, startGame, type Game } from './harness';

const [species, moves, items, typeChart] = await Promise.all([data.getAllSpecies(), data.getAllMoves(), data.getAllItems(), data.getTypeChart()]);
const make = (id: string, level: number, known: string[], extra: Partial<PokemonData> = {}, seed = 3): PokemonData =>
  ({ ...new DefaultPokemonFactory().create({ species: species.get(id as never)!, level, moves, template: { speciesId: id as never, level, moves: known as never } }, new SeededRandom(seed)).toJSON(), ...extra });
const trainer = (aiFlags: readonly TrainerAiFlag[] = [], extra: Partial<Trainer> = {}): Trainer => ({
  id: TrainerId('T'), trainerClass: '', name: 'T', gender: 'male', party: [], items: [], aiFlags, doubleBattle: false, baseReward: 1, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '', ...extra,
});
const engine = (seed = 1, features: FeatureConfig = {}): TurnBasedBattleEngine => new TurnBasedBattleEngine({ species, moves, items, typeChart, features } as never, new DefaultDamageCalculator(), new SeededRandom(seed));
interface Setup { mine: PokemonData[]; theirs: PokemonData[]; flags?: readonly TrainerAiFlag[]; progress?: Record<string, number | string>; features?: FeatureConfig; seed?: number; wild?: boolean }
const begin = ({ mine, theirs, flags, progress, features, seed, wild }: Setup): { e: TurnBasedBattleEngine; state: BattleState } => {
  const e = engine(seed, features);
  return { e, state: e.start({ kind: wild ? 'wild' : 'trainer', format: 'single', playerParty: mine, opponentParty: theirs, opponentTrainer: wild ? null : trainer(flags), initialWeather: { weather: 'none', turnsLeft: null }, ...(wild ? { wild: { smart: true } } : {}), ...(progress ? { progress } : {}) }).state };
};
const hit: BattleAction = { kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } };
const act = (setup: Setup, action: BattleAction = hit) => {
  const { e, state } = begin(setup);
  const r = e.submitActions(state, [action]);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const at = async (features: FeatureConfig, flags: string[] = [], vars: Record<string, number> = {}): Promise<{ config: Awaited<ReturnType<typeof data.getGameConfig>>; player: ReturnType<Game['app']['session']['requirePlayer']> }> => {
  let player = (await startGame('01-littleroot')).app.session.requirePlayer();
  for (const f of flags) player = player.setFlag(f);
  for (const [k, v] of Object.entries(vars)) player = player.setVar(k, v);
  return { config: await dataWith(features).getGameConfig(), player };
};

describe('Topes de nivel y de EV', () => {
  it('por medallas, por variable o sin tope', async () => {
    const cap = async (f: FeatureConfig, flags: string[] = [], vars = {}): Promise<number[]> => { const { config, player } = await at(f, flags, vars); return [levelCap(config, player), evCap(config, player)]; };
    expect(await cap({})).toEqual([100, 510]);
    const milestones: FeatureConfig = { 'caps.levelFrom': 'milestones', 'caps.evsFrom': 'milestones' };
    expect(await cap(milestones)).toEqual([15, 30]);
    expect(await cap(milestones, ['FLAG_BADGE01_GET'])).toEqual([19, 90]);
    expect(await cap({ 'caps.levelFrom': 'variable', 'caps.levelVariable': 'VAR_X', 'caps.evsFrom': 'noGain' }, [], { VAR_X: 33 })).toEqual([33, 0]);
  });
  it('al llegar al tope: nada, o cada vez menos; por debajo, más', () => {
    const cap = { level: 20, gain: 'reduced', more: true } as const;
    expect(cappedExp(20, 640, cap)).toBe(160);
    expect(cappedExp(30, 640, cap)).toBe(10);
    expect(cappedExp(10, 640, cap)).toBe(1280);
    expect(cappedExp(19, 640, cap)).toBe(720);
    expect(cappedExp(20, 640, { ...cap, gain: 'none' })).toBe(0);
    expect(cappedExp(20, 640, { ...cap, gain: 'normal' })).toBe(640);
  });
  it('en combate no se pasa del tope', () => {
    const win = (progress?: Record<string, number | string>): number => {
      const { events } = act({ mine: [make('mewtwo', 10, ['psychic'])], theirs: [make('zigzagoon', 60, ['splash'], { currentHp: 1 })], ...(progress ? { progress } : {}) });
      // Los niveles que sube, se digan de una vez o de uno en uno.
      return Math.max(10, ...events.flatMap((x) => (x.type === 'battle.level_up' ? [x.newLevel] : []))) - 10;
    };
    expect(win()).toBeGreaterThan(1);
    expect(win({ expCapGain: 'none', levelCap: 11 })).toBe(1);
    expect(win({ expCapGain: 'none', levelCap: 10 })).toBe(0);
  });
});

describe('Experiencia y EV', () => {
  const bench = (): PokemonData[] => [make('mewtwo', 50, ['psychic']), make('pikachu', 10, ['tackle']), make('snorlax', 10, ['tackle'], { heldItemId: 'exp_share' as never })];
  const gains = (progress?: Record<string, number | string>) => act({ mine: bench(), theirs: [make('zigzagoon', 30, ['splash'], { currentHp: 1 })], ...(progress ? { progress } : {}) }).events.flatMap((e) => (e.type === 'battle.exp_gained' ? [[e.pokemonUid.split('-')[0], e.message ?? null]] : []));
  it('Repartir Experiencia: el que lo lleva; con la función, todo el equipo con un solo aviso', () => {
    expect(gains()).toEqual([['mewtwo', null], ['snorlax', null]]);
    expect(gains({ expShareTeam: 1 })).toEqual([['mewtwo', null], ['pikachu', 'team'], ['snorlax', null]]);
  });
  it('los Recios, el Brazal Firme y el Pokérus dan más EV', () => {
    const one = { hp: 0, attack: 0, defense: 0, speed: 1, spAttack: 0, spDefense: 0 };
    const weight = items.get('power_weight' as never)!;
    expect(effortGain(one, weight, false)).toMatchObject({ hp: 8, speed: 1 });
    expect(effortGain(one, items.get('macho_brace' as never), true).speed).toBe(4);
    expect(effortGain(one, undefined, false)).toEqual(one);
    expect(addEffortValues({ ...one, hp: 99 }, { ...one, hp: 20 }, 110).hp).toBe(109);
  });
  it('al nivel 100 aún gana EV', () => {
    const { state } = act({ mine: [make('mewtwo', 100, ['psychic'])], theirs: [make('zigzagoon', 30, ['splash'], { currentHp: 1 })] });
    expect(state.sides.player.party[0]!.evs.speed).toBe(species.get('zigzagoon' as never)!.evYield.speed);
  });
  it('el Repartir Experiencia de objeto clave se enciende y se apaga', async () => {
    const g = await startGame('01-littleroot', {}, 5, { 'expShare.keyItem': true, 'expShare.teamFlag': 'FLAG_TEAM' });
    const item = await dataWith({ 'expShare.keyItem': true, 'expShare.teamFlag': 'FLAG_TEAM' }).getItem('exp_share' as never);
    expect(item).toMatchObject({ pocket: 'key_items', price: 0, effect: { kind: 'exp_share' } });
    for (const on of [true, false]) {
      await g.send({ type: 'item.use', itemId: 'exp_share' as never, targetUid: null });
      expect(g.app.session.requirePlayer().hasFlag('FLAG_TEAM')).toBe(on);
    }
    expect(g.said.join(' ')).toContain('turned on');
  });
});

describe('Entrenadores', () => {
  const mon = (speciesId: string, tags: string[] = [], heldItemId?: string): TrainerPokemonTemplate => ({ speciesId, level: 5, ...(tags.length > 0 ? { tags } : {}), ...(heldItemId ? { heldItemId } : {}) }) as unknown as TrainerPokemonTemplate;
  const pool = [mon('pikachu', ['ace']), mon('zubat', ['lead']), mon('mudkip'), mon('torchic'), mon('treecko'), mon('raichu', ['ace']), mon('ralts', ['lead'])];
  const pick = async (features: FeatureConfig, t: Trainer, seed: number): Promise<string[]> => {
    const { config, player } = await at(features);
    return pickParty(t, { config, playerId: player.data.trainerId, species, items, double: false, random: new SeededRandom(seed) }).map((m) => String(m.speciesId));
  };
  it('de un grupo: uno que abre, uno que cierra y los demás sin papel; nunca se repite el mismo hueco', async () => {
    const t = trainer([], { party: pool, pool: { size: 4 } });
    const seen = new Set<string>();
    for (let seed = 1; seed < 15; seed++) {
      const party = await pick({}, t, seed);
      expect(party).toHaveLength(4);
      expect(['zubat', 'ralts']).toContain(party[0]);
      expect(['pikachu', 'raichu']).toContain(party[3]);
      expect(new Set(party).size).toBe(4);
      seen.add(party.join());
    }
    expect(seen.size).toBeGreaterThan(3);
  });
  it('siempre los mismos si se pide, y sin repetir objeto; si no hay bastantes, los primeros', async () => {
    const t = trainer([], { party: pool, pool: { size: 4 } });
    expect(await pick({ 'pools.sameEachTime': true }, t, 1)).toEqual(await pick({ 'pools.sameEachTime': true }, t, 9));
    const held = trainer([], { party: [mon('mudkip', [], 'leftovers'), mon('torchic', [], 'leftovers'), mon('treecko')], pool: { size: 2 } });
    for (let seed = 1; seed < 8; seed++) expect(await pick({ 'pools.itemClause': true }, held, seed)).toContain('treecko');
    expect(await pick({ 'pools.itemClause': true }, { ...held, party: held.party.slice(0, 2) }, 3)).toEqual(['mudkip', 'torchic']);
    expect(await pick({}, trainer([], { party: pool, pool: { size: 3, pick: 'lowest' } }), 4)).toEqual(['pikachu', 'zubat', 'mudkip']);
  });
  it('otro equipo según la dificultad', () => {
    const t = trainer([], { party: [mon('zubat')], difficulties: { hard: { party: [mon('mewtwo')] } } });
    expect([0, 1, 2].map((d) => trainerAt(t, d, true).party[0]!.speciesId)).toEqual(['zubat', 'zubat', 'mewtwo']);
    expect(trainerAt(t, 2, false)).toBe(t);
  });
  it('los scripts leen y cambian la dificultad', async () => {
    const { config, player } = await at({ 'difficulty.variable': 'VAR_X' }, [], { VAR_X: 1 });
    const run = (commands: { op: string; args: (string | number)[] }[], c = config): number => {
      const e = new ScriptEngine({ labels: { A: { kind: 'script', commands: [...commands, { op: 'end', args: [] }] } }, mapScripts: {} }, c);
      return e.next(e.start('A', null), { player, speciesName: String, itemName: String } as never).player.getVar('VAR_X');
    };
    expect(run([{ op: 'increasedifficulty', args: [] }, { op: 'increasedifficulty', args: [] }])).toBe(2);
    expect(run([{ op: 'setdifficulty', args: ['DIFFICULTY_EASY'] }, { op: 'decreasedifficulty', args: [] }])).toBe(0);
    expect(run([{ op: 'setdifficulty', args: ['DIFFICULTY_HARD'] }], (await at({})).config)).toBe(1);
  });
  it('la habilidad que no tiene puesta: la primera, una normal o cualquiera', () => {
    const own = species.get('zigzagoon' as never)!;
    const abilities = (ability: 'first' | 'normal' | 'any'): string[] => [...new Set(Array.from({ length: 40 }, (_, seed) => String(new DefaultPokemonFactory().create({ species: own, level: 5, moves, template: mon('zigzagoon'), ability }, new SeededRandom(seed)).data.abilityId)))].sort();
    expect(abilities('first')).toEqual([String(own.abilities[0])]);
    expect(abilities('normal')).toEqual(own.abilities.map(String).sort());
    expect(abilities('any')).toEqual([...own.abilities, own.hiddenAbility].map(String).sort());
  });
});

describe('Sin mochila y sin desmayo', () => {
  it('lo que pide la variable: contra entrenadores o siempre', async () => {
    const bag = async (value: number, kind: 'wild' | 'trainer'): Promise<unknown> => { const { config, player } = await at({ 'battle.noBagVariable': 'VAR_X' }, [], { VAR_X: value }); return battleProgress(config, player, kind)['noBag']; };
    expect([await bag(0, 'trainer'), await bag(1, 'trainer'), await bag(1, 'wild'), await bag(2, 'wild')]).toEqual([undefined, 1, undefined, 1]);
    const { e, state } = begin({ mine: [make('mewtwo', 50, ['psychic'], { currentHp: 1 })], theirs: [make('zubat', 5, ['splash'])], progress: { noBag: 1 } });
    expect(e.submitActions(state, [{ kind: 'item', actor: hit.actor, itemId: 'potion' as never, targetPartyIndex: 0 }]).ok).toBe(false);
  });
  it('perder contra un entrenador: la historia sigue, sin curar al equipo ni perder dinero', async () => {
    const lose = async (features: FeatureConfig): Promise<{ map: string; hp: number; lost: number }> => {
      const g = await startGame('01-littleroot', {}, 5, features);
      const weak = (readSave('01-littleroot') as { player: { party: PokemonData[] } }).player.party.slice(0, 1).map((m) => ({ ...m, level: 2, currentHp: 1, stats: { ...m.stats, hp: 1, defense: 1, spDefense: 1, speed: 1, attack: 1, spAttack: 1 } }));
      await g.moveTo('01-littleroot', { mapId: 'Route102', position: { x: 33, y: 15 }, facing: 'up' }, { party: weak });
      const money = g.app.session.requirePlayer().data.money;
      await g.send({ type: 'player.interact' });
      const player = g.app.session.requirePlayer();
      return { map: String(player.mapId), hp: player.data.party[0]!.currentHp, lost: money - player.data.money };
    };
    expect(await lose({ 'battle.noWhiteoutFlag': '*' })).toEqual({ map: 'Route102', hp: 0, lost: 0 });
    const usual = await lose({});
    expect(usual.map).not.toBe('Route102');
    expect(usual.hp).toBeGreaterThan(0);
  });
});

describe('La IA, con los ajustes y formas de ser que no usa Esmeralda', () => {
  const uses = (setup: Omit<Setup, 'seed'>, runs = 30): Record<string, number> => {
    const count: Record<string, number> = {};
    for (let seed = 1; seed <= runs; seed++) {
      const { events } = act({ ...setup, seed });
      const switched = events.some((x) => x.type === 'battle.pokemon_sent_out' && x.at.side === 'opponent');
      const used = events.find((x) => x.type === 'battle.move_used' && x.user.side === 'opponent');
      const key = switched ? 'switch' : used?.type === 'battle.move_used' ? String(used.moveId) : 'none';
      count[key] = (count[key] ?? 0) + 1;
    }
    return count;
  };
  const idle = (id = 'snorlax'): PokemonData => make(id, 50, ['splash']);
  it('un as no sale mientras quede otro', () => {
    const theirs = [make('charmander', 40, ['growl', 'tackle']), make('zigzagoon', 40, ['tackle']), make('pikachu', 40, ['thunderbolt'])];
    const next = (flags: TrainerAiFlag[]): string => {
      const { events } = act({ mine: [make('mewtwo', 80, ['psychic'])], theirs, flags });
      const sent = events.find((x) => x.type === 'battle.pokemon_sent_out' && x.at.side === 'opponent');
      return sent?.type === 'battle.pokemon_sent_out' ? String(sent.pokemon.speciesId) : '';
    };
    expect(next(['check_bad_move', 'ace_pokemon'])).toBe('zigzagoon');
    expect(next(['sequence_switching'])).toBe('zigzagoon');
  });
  it('no cambia a mitad de combate si los saca por orden', () => {
    const theirs = [make('snorlax', 40, ['tackle']), make('charmander', 40, ['ember'])];
    const mine = [make('gastly', 40, ['splash'])];
    expect(uses({ mine, theirs, flags: ['check_bad_move'] })).toHaveProperty('switch');
    expect(uses({ mine, theirs, flags: ['check_bad_move', 'sequence_switching'] })).not.toHaveProperty('switch');
  });
  it('prefiere los movimientos de estado, o los que cambian el campo', () => {
    const theirs = [make('snorlax', 40, ['tackle', 'rain_dance'])];
    expect(uses({ mine: [idle()], theirs, flags: ['check_bad_move', 'powerful_status'] })).toEqual({ rain_dance: 30 });
    expect(uses({ mine: [idle()], theirs, flags: ['check_bad_move', 'check_viability', 'prefer_status_moves'] })).toEqual({ rain_dance: 30 });
  });
  it('mira los PS: no se cura ni explota estando sano', () => {
    const theirs = [make('snorlax', 40, ['explosion', 'tackle'])];
    expect(uses({ mine: [idle()], theirs, flags: ['hp_aware'] })).toEqual({ tackle: 30 });
    expect(uses({ mine: [idle()], theirs, flags: ['check_bad_move', 'will_suicide'] })['explosion']).toBeGreaterThan(0);
  });
  it('el último que queda no se sacrifica (ai.lastMonSpares)', () => {
    const setup = { mine: [idle(), idle()], theirs: [make('snorlax', 40, ['explosion', 'growl'], { currentHp: 1 })], flags: ['check_bad_move'] as const };
    expect(uses(setup)['explosion']).toBeGreaterThan(0);
    expect(uses({ ...setup, features: { 'ai.lastMonSpares': true } })['explosion'] ?? 0).toBe(0);
  });
  it('los salvajes listos de nivel alto buscan debilitar en dos golpes, y la variable añade más', () => {
    expect(AI_FLAG_BITS[12]).toBe('prefer_status_moves');
    const wild = (level: number, progress?: Record<string, number>): Record<string, number> => uses({ mine: [idle()], theirs: [make('snorlax', level, ['headbutt', 'growl'])], wild: true, ...(progress ? { progress } : {}) });
    expect(wild(70)).toEqual({ headbutt: 30 });
    expect(wild(30, { wildAiFlags: 1 << 12 })).toEqual({ growl: 30 });
  });
});
