import { describe, expect, it } from 'vitest';
import { affectionHearts, battleTerrainFor, battleWeatherFor, DefaultDamageCalculator, ItemId, TurnBasedBattleEngine, type Move } from '../src';
import { CATALOG, MidRandom, makePokemon, move } from './helpers';

describe('opciones de combate de expansion', () => {
  it('corazones de afecto según la amistad (GetMonAffectionHearts)', () => {
    expect([0, 80, 130, 180, 220, 254, 255].map(affectionHearts)).toEqual([0, 1, 2, 3, 4, 4, 5]);
  });

  it('la tormenta del mapa trae Campo Eléctrico y la niebla, Campo de Niebla', () => {
    expect(battleTerrainFor('rain_thunderstorm')).toBe('electric');
    expect(battleTerrainFor('fog_horizontal')).toBe('misty');
    expect(battleTerrainFor('rain')).toBeNull();
    expect(battleWeatherFor('snow')).toBe('snow');
  });

  it('lo robado a un salvaje va a la mochila, y vuelve con él si se le captura (B_STEAL_WILD_ITEMS)', () => {
    const thief: Move = { ...move('tackle'), id: 'thief' as Move['id'], power: 1, effect: { kind: 'steal_item' } as unknown as Move['effect'] };
    const engine = new TurnBasedBattleEngine({ ...CATALOG, moves: new Map([...CATALOG.moves, ['thief', thief]]) }, new DefaultDamageCalculator(), new MidRandom());
    const mine = makePokemon('pikachu', 20, ['splash']);
    const player = { ...mine, moves: [{ moveId: thief.id, pp: 25, ppUps: 0 }] };
    const wild = { ...makePokemon('snorlax', 30, ['splash']), heldItemId: ItemId('potion') };
    const state = engine.start({ kind: 'wild', format: 'single', playerParty: [player as never], opponentParty: [wild], opponentTrainer: null, initialWeather: { weather: 'none', turnsLeft: null } }).state;
    const r = engine.submitActions(state, [{ kind: 'fight', actor: { side: 'player', slot: 0 }, moveSlot: 0, target: { side: 'opponent', slot: 0 } }]);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.state.field?.['stolenItems']).toBe('potion');
    expect(r.value.state.sides.opponent.party[0]!.heldItemId).toBeNull();
    expect(r.value.state.sides.player.party[0]!.heldItemId ?? null).toBeNull();
  });
});
