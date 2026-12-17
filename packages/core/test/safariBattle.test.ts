import { describe, expect, it } from 'vitest';
import { DefaultDamageCalculator, ItemId, TurnBasedBattleEngine, type BattleAction, type BattleSetup, type BattleState, type Item, type RandomSource } from '../src';
import { CATALOG, MidRandom, POKE_BALL, makePokemon } from './helpers';

// FASE 19, tanda 2: combate de la Zona Safari (battle_util.c: HandleAction_SafariZoneBallThrow, _GoNear,
// _ThrowPokeblock, _SafariZoneRun; battle_ai_main.c: AI_Safari).

const SAFARI_BALL: Item = { ...POKE_BALL, id: ItemId('safari_ball'), name: 'Safari Ball', effect: { kind: 'poke_ball', catchMultiplier: 1.5 } };
const catalog = { ...CATALOG, items: new Map([...CATALOG.items, ['safari_ball', SAFARI_BALL]]) };

/** Azar fijo: siempre el mismo valor relativo (0 = el más bajo, 1 = el más alto). */
class FixedRandom extends MidRandom implements RandomSource {
  constructor(private readonly high: boolean) {
    super();
  }
  override nextInt(maxExclusive: number): number {
    return this.high ? maxExclusive - 1 : 0;
  }
  override range(min: number, max: number): number {
    return this.high ? max : min;
  }
  override chance(): boolean {
    return !this.high;
  }
}

const setup = (balls: number): BattleSetup => ({
  kind: 'wild', format: 'single',
  playerParty: [makePokemon('charmander', 30, ['scratch'])],
  opponentParty: [makePokemon('zigzagoon', 25, ['tackle'])],
  opponentTrainer: null,
  initialWeather: { weather: 'none', turnsLeft: null },
  safari: { balls, ball: 'safari_ball', playerName: 'MAY' },
});

const player = { side: 'player', slot: 0 } as const;
const submit = (engine: TurnBasedBattleEngine, state: BattleState, action: BattleAction) => {
  const r = engine.submitActions(state, [action]);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const field = (state: BattleState, key: string): number => Number(state.field?.[key] ?? 0);
const messages = (events: readonly { type: string }[]): string[] =>
  events.filter((e): e is { type: 'battle.message'; key: string } & { type: string } => e.type === 'battle.message').map((e) => (e as unknown as { key: string }).key);

describe('combate de la Zona Safari', () => {
  it('empieza con safariCatchFactor = ratio × 100 / 1275 y safariEscapeFactor = 3, sin sacar al Pokémon del jugador', () => {
    const engine = new TurnBasedBattleEngine(catalog, new DefaultDamageCalculator(), new MidRandom());
    const { state, events } = engine.start(setup(30));
    const rate = CATALOG.species.get('zigzagoon' as never)!.catchRate;
    expect(field(state, 'safariCatch')).toBe(Math.floor((rate * 100) / 1275));
    expect(field(state, 'safariEscape')).toBe(3);
    expect(events.filter((e) => e.type === 'battle.pokemon_sent_out' && e.at.side === 'player')).toHaveLength(0);
  });

  it('solo deja BALL, POKéCUBO, ACERCARSE y HUIR', () => {
    const engine = new TurnBasedBattleEngine(catalog, new DefaultDamageCalculator(), new MidRandom());
    const { state } = engine.start(setup(30));
    const ready = { ...state, phase: 'awaiting_actions' as const };
    expect(engine.submitActions(ready, [{ kind: 'fight', actor: player, moveSlot: 0, target: { side: 'opponent', slot: 0 } }]).ok).toBe(false);
  });

  it('ACERCARSE: +4/+3/+2/+1 de captura (hasta 20) y +4 de huida; a la cuarta ya no se acerca más', () => {
    // Azar alto: el salvaje nunca huye (99 ≥ huida × 5).
    const engine = new TurnBasedBattleEngine(catalog, new DefaultDamageCalculator(), new FixedRandom(true));
    let state: BattleState = { ...engine.start(setup(30)).state, phase: 'awaiting_actions' };
    state = { ...state, field: { ...state.field, safariCatch: 3 } };
    const keys: string[] = [];
    for (let i = 0; i < 4; i++) {
      const t = submit(engine, state, { kind: 'safari_go_near', actor: player });
      keys.push(...messages(t.events));
      state = t.state;
    }
    expect(field(state, 'safariCatch')).toBe(3 + 4 + 3 + 2 + 1);
    expect(field(state, 'safariEscape')).toBe(Math.min(20, 3 + 16));
    expect(keys.filter((k) => k === 'STRINGID_CREPTCLOSER')).toHaveLength(3);
    expect(keys).toContain('STRINGID_CANTGETCLOSER');
    expect(keys).toContain('STRINGID_PKMNWATCHINGCAREFULLY');
  });

  it('el salvaje huye con probabilidad safariEscapeFactor × 5 %, después de que el jugador actúe', () => {
    const engine = new TurnBasedBattleEngine(catalog, new DefaultDamageCalculator(), new FixedRandom(false));
    const state: BattleState = { ...engine.start(setup(30)).state, phase: 'awaiting_actions' };
    const t = submit(engine, state, { kind: 'safari_go_near', actor: player });
    const keys = messages(t.events);
    expect(keys.indexOf('STRINGID_CREPTCLOSER')).toBeLessThan(keys.indexOf('STRINGID_WILDPKMNFLED'));
    expect(t.state.outcome).toEqual({ kind: 'opponent_fled' });
  });

  it('POKéCUBO: baja la huida según el gusto (sPkblToEscapeFactor) y nunca por debajo de 1', () => {
    const engine = new TurnBasedBattleEngine(catalog, new DefaultDamageCalculator(), new FixedRandom(true));
    const state: BattleState = { ...engine.start(setup(30)).state, phase: 'awaiting_actions' };
    const t = submit(engine, state, { kind: 'safari_pokeblock', actor: player, name: 'Red Pokéblock', reaction: 1 });
    // Primer lanzamiento, encantado: 5 > 3 → queda en 1.
    expect(field(t.state, 'safariEscape')).toBe(1);
    expect(field(t.state, 'safariPkblThrows')).toBe(1);
    expect(messages(t.events)).toEqual(expect.arrayContaining(['STRINGID_THREWPOKEBLOCKATPKMN', 'STRINGID_PKMNENTHRALLEDBYX']));
  });

  it('una Safari Ball menos por lanzamiento; sin bolas y sin capturarlo, se acaba el juego', () => {
    // Azar alto: la bola nunca atrapa.
    const engine = new TurnBasedBattleEngine(catalog, new DefaultDamageCalculator(), new FixedRandom(true));
    let state: BattleState = { ...engine.start(setup(2)).state, phase: 'awaiting_actions' };
    state = submit(engine, state, { kind: 'safari_ball', actor: player }).state;
    expect(field(state, 'safariBalls')).toBe(1);
    expect(state.outcome).toBeNull();
    const t = submit(engine, state, { kind: 'safari_ball', actor: player });
    expect(field(t.state, 'safariBalls')).toBe(0);
    expect(messages(t.events)).toContain('STRINGID_OUTOFSAFARIBALLS');
    expect(t.state.outcome).toEqual({ kind: 'no_safari_balls' });
  });

  it('HUIR siempre escapa', () => {
    const engine = new TurnBasedBattleEngine(catalog, new DefaultDamageCalculator(), new FixedRandom(true));
    const state: BattleState = { ...engine.start(setup(30)).state, phase: 'awaiting_actions' };
    expect(submit(engine, state, { kind: 'run', actor: player }).state.outcome).toEqual({ kind: 'fled' });
  });
});
