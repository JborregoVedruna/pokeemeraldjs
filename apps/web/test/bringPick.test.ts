import { ALWAYS, DefaultPokemonFactory, SeededRandom, bringPickErrors, problemList, shownSpecies, statsShown, teamSheet, type BringPickView, type FeatureConfig, type PokemonData, type ScriptCommand } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, dataWith, startGame, type Answers, type Game } from './harness';

const [species, moves, items] = await Promise.all([data.getAllSpecies(), data.getAllMoves(), data.getAllItems()]);
const make = (id: string, level: number, known: string[], extra: Partial<PokemonData> = {}): PokemonData =>
  ({ ...new DefaultPokemonFactory().create({ species: species.get(id as never)!, level, moves, template: { speciesId: id as never, level, moves: known as never } }, new SeededRandom(level)).toJSON(), ...extra });
const command = (op: string, ...args: (string | number)[]): ScriptCommand => ({ op, args });
const team = (): PokemonData[] => [make('swampert', 100, ['surf']), make('golem', 100, ['earthquake']), make('starmie', 100, ['psychic']), make('manectric', 100, ['thunderbolt'])];

/** El hombre de Villa Raíz propone un combate con elección de equipo y, si se gana, sigue hablando. */
const challenge = async (features: FeatureConfig, answers: Answers, party: PokemonData[], ...args: (string | number)[]): Promise<Game> => {
  const scripts = await dataWith(features).getScripts();
  (scripts.labels as Record<string, unknown>)['LittlerootTown_EventScript_FatMan'] = {
    kind: 'script', commands: [command('lock'), command('bringxpicky', ...args), command('setvar', 'VAR_PRUEBA', 7), command('release'), command('end')],
  };
  const g = await startGame('01-littleroot', answers, 7, features);
  await g.moveTo('01-littleroot', { mapId: 'LittlerootTown', position: { x: 10, y: 12 }, facing: 'right' }, { party });
  const man = [...g.app.session.objects.values()].find((o) => o.event.scriptId === 'LittlerootTown_EventScript_FatMan')!;
  Object.assign(man, { x: 11, y: 12, visible: true });
  await g.send({ type: 'player.interact' });
  return g;
};
const SINGLE = ['BXPY_BATTLE_SINGLE', 4, 2, 'TRAINER_GABRIELLE_1', 'NULL'] as const;
const went = (g: Game): boolean => g.app.session.requirePlayer().data.vars['VAR_PRUEBA'] === 7;

describe('elegir equipo antes de combatir (bringxpicky)', () => {
  it('sin su flag no se puede usar', async () => {
    const g = await challenge({}, {}, team(), ...SINGLE);
    expect(g.events.some((e) => e.type === 'script.unsupported' && e.op === 'bringxpicky')).toBe(true);
    expect(g.calls).not.toContain('bringPick');
  });

  it('se ven los dos equipos, se lucha con los elegidos y todo vuelve como estaba', async () => {
    const views: BringPickView[] = [];
    let fighting: string[] = [];
    let foes = 0;
    const party = team();
    const g = await challenge({ 'bringPick.flag': 'FLAG_TEMP_2' }, {
      bringPick: async (v) => { views.push(v); return [2, 0]; },
      showBattle: async (s) => { fighting = s.sides.player.party.map((m) => String(m.speciesId)); foes = s.sides.opponent.party.length; },
    }, party, ...SINGLE);
    expect(views[0]).toMatchObject({ bring: 4, pick: 2, partner: null });
    expect(views[0]!.player).toHaveLength(4);
    expect(views[0]!.opponents[0]!.party).toHaveLength(6);
    expect(fighting).toEqual(['starmie', 'swampert']);
    expect(foes).toBe(2);
    expect(went(g)).toBe(true);
    const after = g.app.session.requirePlayer();
    expect(after.data.party.map((m) => m.moves.map((x) => x.pp))).toEqual(party.map((m) => m.moves.map((x) => x.pp)));
    expect(after.hasFlag('FLAG_TEMP_2')).toBe(false);
  });

  it('con retainChanges, el equipo se queda como acaba; con heal, curado', async () => {
    const pp = async (features: FeatureConfig): Promise<number> => {
      const g = await challenge({ 'bringPick.flag': ALWAYS, 'bringPick.retainChanges': true, ...features }, { bringPick: async () => [0, 1] }, team(), ...SINGLE);
      return g.app.session.requirePlayer().data.party.reduce((n, m) => n + m.moves[0]!.pp, 0);
    };
    const full = team().reduce((n, m) => n + m.moves[0]!.pp, 0);
    expect(await pp({})).toBeLessThan(full);
    expect(await pp({ 'bringPick.heal': 'after' })).toBe(full);
  });

  it('contra dos y con compañero: cada entrenador elige a los suyos', async () => {
    const views: BringPickView[] = [];
    const sizes: number[] = [];
    const g = await challenge({ 'bringPick.flag': ALWAYS }, {
      bringPick: async (v) => { views.push(v); return [1, 0]; },
      showBattle: async (s) => { sizes.push(s.sides.player.party.length, s.sides.opponent.party.length); },
    }, team(), 'BXPY_BATTLE_DOUBLE', 4, 2, 'TRAINER_GABRIELLE_1', 'NULL', 'TRAINER_COLTON', 'NULL', 'PARTNER_STEVEN');
    expect(views[0]!.opponents).toHaveLength(2);
    expect(views[0]!.partner!.length).toBeGreaterThan(0);
    expect(sizes).toEqual([4, 4]);
    expect(went(g)).toBe(true);
  });

  it('dice lo que no cumple el equipo y no se combate', async () => {
    const twins = [...team().slice(0, 3).map((m) => ({ ...m, heldItemId: 'leftovers' as never })), make('swampert', 50, ['surf'])];
    const g = await challenge({ 'bringPick.flag': ALWAYS }, {}, twins, 'BXPY_BATTLE_SINGLE', 3, 2, 'TRAINER_GABRIELLE_1', 'NULL');
    expect(g.calls).not.toContain('bringPick');
    expect(went(g)).toBe(false);
    expect(g.said.join('|')).toMatch(/cannot have more than\s3/);
    expect(g.said.join('|')).toMatch(/unique species/);
    expect(g.said.join('|')).toMatch(/held items/);
  });

  it('las cláusulas se pueden quitar', () => {
    const party = [make('mewtwo', 50, ['psychic']), make('mewtwo', 50, ['psychic'])];
    const keys = (features: FeatureConfig): string[] => bringPickErrors({ features }, party, { bring: 3 }, { species, items }).map((e) => e.key);
    expect(keys({})).toEqual(['not_enough', 'same_species', 'banned']);
    expect(keys({ 'bringPick.minimumMons': false, 'bringPick.speciesClause': false, 'bringPick.specialClause': false })).toEqual([]);
    expect(problemList(['A', 'B', 'C'])).toBe('A,\\lB & C');
  });

  it('la hoja de equipo enseña lo que diga el juego', () => {
    const base = teamSheet({});
    expect(base).toMatchObject({ open: true, item: 'full', evs: false, ivs: false, species: 'full' });
    expect(statsShown(base)).toBe(false);
    expect(statsShown(teamSheet({ features: { 'bringPick.showEvs': true, 'bringPick.showIvs': true } }))).toBe(true);
    expect(shownSpecies(teamSheet({ features: { 'bringPick.showSpecies': 'hidden' } }), 'mewtwo', species)).toBeNull();
    expect(shownSpecies(teamSheet({ features: { 'bringPick.showSpecies': 'base' } }), 'rotom_heat', species)).toBe('rotom');
  });
});

describe('la IA que elige equipo', () => {
  it('se lleva a los que ganan a lo que ha visto', async () => {
    const { DefaultDamageCalculator, TurnBasedBattleEngine, TrainerId } = await import('@pokejs/core');
    const engine = new TurnBasedBattleEngine({ species, moves, items, typeChart: await data.getTypeChart() } as never, new DefaultDamageCalculator(), new SeededRandom(3));
    const trainer = { id: TrainerId('T'), trainerClass: '', name: 'T', gender: 'male', party: [], items: [], aiFlags: ['check_bad_move'], doubleBattle: false, baseReward: 1, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '' } as const;
    const mine = [make('charizard', 50, ['flamethrower']), make('arcanine', 50, ['flamethrower'])];
    const theirs = [make('breloom', 50, ['mach_punch']), make('swampert', 60, ['surf']), make('starmie', 60, ['surf'])];
    const picked = engine.pickTeam({ kind: 'trainer', format: 'single', playerParty: mine, opponentParty: theirs, opponentTrainer: trainer, initialWeather: { weather: 'none', turnsLeft: null } }, { side: 'opponent', slot: 0 }, 2);
    expect([...picked].sort()).toEqual([1, 2]);
  });
});
