import { MoveId, SeededRandom, SpeciesId, type BattleAction, type BattleState, type PokemonData } from '@pokejs/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { data } from './harness';
import { loadDomainServices } from '../../../packages/pokeengine/src/boot/domainServices';

const random = new SeededRandom(3);
let engine: Awaited<ReturnType<typeof loadDomainServices>>['services']['battle'];
let make: (species: string, moves: string[], level?: number, abilityId?: string) => PokemonData;

beforeAll(async () => {
  const { services, catalog } = await loadDomainServices(data, random);
  engine = services.battle;
  make = (species, moves, level = 60, abilityId) => {
    const mon = services.pokemonFactory.create({ species: catalog.species.get(SpeciesId(species))!, level, moves: catalog.moves }, random).toJSON();
    return { ...mon, ...(abilityId ? { abilityId: abilityId as never } : {}), moves: moves.map((id) => ({ moveId: MoveId(id), pp: 10, ppUps: 0 })) };
  };
});

const start = (party: PokemonData[], foes: PokemonData[]): BattleState =>
  engine.start({ kind: 'trainer', format: 'double', playerParty: party, opponentParty: foes, opponentTrainer: null, canEscape: false, initialWeather: { weather: 'none', turnsLeft: null } } as never).state;
const fight = (slot: number, moveSlot = 0, target = 0): BattleAction => ({ kind: 'fight', actor: { side: 'player', slot }, moveSlot, target: { side: 'opponent', slot: target } });
const act = (state: BattleState, ...actions: BattleAction[]) => {
  const result = engine.submitActions(state, actions);
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
};
const foes = (): PokemonData[] => [make('blissey', ['splash']), make('blissey', ['splash'])];
const me = (state: BattleState, slot: number) => state.sides.player.active[slot];

describe('Comandar', () => {
  it('Tatsugiri se mete en la boca de Dondozo y le suben todas las características', () => {
    const state = start([make('tatsugiri', ['splash']), make('dondozo', ['splash', 'order_up'])], foes());
    expect(me(state, 0)?.vol?.['semi']).toBe('STATE_COMMANDER');
    expect(me(state, 1)?.stages).toMatchObject({ attack: 2, defense: 2, spAttack: 2, spDefense: 2, speed: 2, accuracy: 0 });
    // Solo elige Dondozo, y no puede cambiarse.
    expect(act(state, fight(1)).state.phase).toBe('awaiting_actions');
    const bench = start([make('tatsugiri', ['splash']), make('dondozo', ['splash']), make('blissey', ['splash'])], foes());
    expect(engine.submitActions(bench, [{ kind: 'switch', actor: { side: 'player', slot: 1 }, partyIndex: 2 }]).ok).toBe(false);
  });

  it('sin Dondozo, o sin la habilidad, no pasa nada', () => {
    expect(me(start([make('tatsugiri', ['splash']), make('blissey', ['splash'])], foes()), 0)?.vol?.['semi']).toBeUndefined();
    expect(me(start([make('tatsugiri', ['splash'], 60, 'storm_drain'), make('dondozo', ['splash'])], foes()), 0)?.vol?.['semi']).toBeUndefined();
  });

  it.each([['tatsugiri', 'attack'], ['tatsugiri_droopy', 'defense'], ['tatsugiri_stretchy', 'speed']] as const)('Orden Lista con %s sube %s', (species, stat) => {
    const state = start([make(species, ['splash']), make('dondozo', ['order_up'])], foes());
    const after = act(state, fight(1)).state;
    expect(me(after, 1)?.stages[stat]).toBe(3);
  });

  it('Orden Lista a solas no sube nada', () => {
    const state = start([make('blissey', ['splash']), make('dondozo', ['order_up'])], foes());
    expect(Object.values(me(act(state, fight(0), fight(1)).state, 1)!.stages).every((n) => n === 0)).toBe(true);
  });

  it('a Tatsugiri no le pueden dar; al caer Dondozo, vuelve a salir', () => {
    const state = start([make('tatsugiri', ['splash']), { ...make('dondozo', ['splash'], 1), currentHp: 1 }], [make('pikachu', ['thunder'], 100), make('pikachu', ['swift'], 100)]);
    const { state: after, events } = act(state, fight(1));
    expect(me(after, 1)).toBeNull();
    expect(me(after, 0)?.vol?.['semi']).toBeUndefined();
    expect(events).toContainEqual(expect.objectContaining({ type: 'battle.semi_invulnerable', at: { side: 'player', slot: 0 }, hidden: false }));
  });
});
