import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { DefaultDamageCalculator, DefaultPokemonFactory, SeededRandom, TrainerId, TurnBasedBattleEngine, opponentsSentOut, type BattleState, type FeatureConfig, type PokemonData, type Trainer } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, startGame } from './harness';

const [species, moves, items, typeChart] = await Promise.all([data.getAllSpecies(), data.getAllMoves(), data.getAllItems(), data.getTypeChart()]);
const make = (id: string, level: number, known: string[], extra: Partial<PokemonData> = {}): PokemonData =>
  ({ ...new DefaultPokemonFactory().create({ species: species.get(id as never)!, level, moves, template: { speciesId: id as never, level, moves: known as never } }, new SeededRandom(level)).toJSON(), ...extra });
const trainer: Trainer = { id: TrainerId('T'), trainerClass: '', name: 'T', gender: 'male', party: [], items: [], aiFlags: ['check_bad_move'], doubleBattle: false, baseReward: 1, sprite: '', introText: null, defeatText: null, encounterMusic: null, battleMusic: '' };
const engine = (features: FeatureConfig = {}): TurnBasedBattleEngine => new TurnBasedBattleEngine({ species, moves, items, typeChart, features } as never, new DefaultDamageCalculator(), new SeededRandom(4));

describe('presentación del combate', () => {
  it('lo que enseña el compañero es lo que luego hace', () => {
    const e = engine();
    const { state } = e.start({
      kind: 'trainer', format: 'double', playerParty: [make('snorlax', 60, ['splash']), make('jolteon', 50, ['thunderbolt', 'quick_attack', 'splash', 'bite'])], playerPartner: trainer, playerOwners: [0, 1],
      opponentParty: [make('blissey', 60, ['splash']), make('gyarados', 61, ['splash'])], opponentTrainer: trainer, initialWeather: { weather: 'none', turnsLeft: null },
    });
    const plan = e.partnerPlan(state)!;
    expect(plan).not.toBeNull();
    expect(e.partnerPlan(state)).toEqual(plan);
    const r = e.submitActions(state, [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } }]);
    const used = r.ok ? r.value.events.find((x) => x.type === 'battle.move_used' && x.user.side === 'player' && x.user.slot === 1) : undefined;
    expect(used).toMatchObject({ moveId: plan.moveId });
    expect(e.partnerPlan({ ...state, sides: { ...state.sides, player: { ...state.sides.player, trainerB: undefined } } } as unknown as BattleState)).toBeNull();
  });

  it('Dinamax: un mensaje más con la función', () => {
    const grown = (features: FeatureConfig): boolean => {
      const e = engine(features);
      const { state } = e.start({ kind: 'trainer', format: 'single', playerParty: [make('snorlax', 60, ['tackle'])], opponentParty: [make('blissey', 60, ['splash'])], opponentTrainer: trainer, initialWeather: { weather: 'none', turnsLeft: null }, gimmicks: ['dynamax'] });
      const r = e.submitActions(state, [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'opponent', slot: 0 }, gimmick: 'dynamax' }]);
      if (!r.ok) throw new Error(r.error.message);
      expect(r.value.events.some((x) => x.type === 'battle.message' && x.key === 'STRINGID_TIMETODYNAMAX')).toBe(true);
      return r.value.events.some((x) => x.type === 'battle.message' && x.key === 'STRINGID_PKMNDYNAMAXED');
    };
    expect([grown({}), grown({ 'battleUi.dynamaxMessage': true })]).toEqual([false, true]);
  });

  it('los del compañero, vistos solo si se pide', () => {
    const events = [['opponent', 0, 'a'], ['player', 0, 'b'], ['player', 1, 'c']].map(([side, slot, id]) => ({ type: 'battle.pokemon_sent_out', at: { side, slot }, pokemon: { speciesId: id } }));
    expect(opponentsSentOut(events)).toEqual(['a']);
    expect(opponentsSentOut(events, true)).toEqual(['a', 'c']);
  });

  it('el combate con pareja del Centro Espacial, con su compañero al lado: se enseñan los dos equipos y se lucha', async () => {
    const shown: unknown[][] = [];
    const game = await startGame('21t-space-center-steven', { showMessage: async () => true, chooseHalfParty: async () => [0, 1, 2], showMultiParties: async (...args: unknown[]) => void shown.push(args) } as never);
    for (let i = 0; i < 3 && shown.length === 0; i++) await game.send({ type: 'player.interact' } as never);
    const [own, partner, frames] = shown[0] as [PokemonData[], PokemonData[], number];
    expect([own.length, partner.map((p) => p.speciesId), frames]).toEqual([3, ['metang', 'skarmory', 'aggron'], 256]);
    const started = game.events.flatMap((e) => (e.type === 'battle.started' ? [e.state] : []))[0];
    expect(started?.sides.player.trainerB).toBeTruthy();
    expect(started?.sides.opponent.trainerB).toBeTruthy();
  });

  it('se leen del juego', async () => {
    const game = await startGame('01-littleroot', {}, 7, { 'battleUi.types': 'always', 'particles.sword': true });
    expect((await game.app.queries.gameConfig()).features).toEqual({ 'battleUi.types': 'always', 'particles.sword': true });
  });

  it('las animaciones llevan los dibujos nuevos dentro', () => {
    const dir = new URL('../../../packages/pokeengine/public/assets/battle_anims/', import.meta.url);
    const code = readFileSync(new URL('engine.js', dir), 'utf8');
    expect(code).toContain('HostNewLook:');
    expect(inflateSync(readFileSync(new URL('engine.bin', dir))).length).toBeGreaterThan(1_000_000);
  });
});
