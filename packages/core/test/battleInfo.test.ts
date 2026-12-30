import { describe, expect, it } from 'vitest';
import { battleInfoEffects, durationKeys, type BattleInfoConfig, type BattleState } from '../src';

const CONFIG: BattleInfoConfig = { enabled: true, accurateDuration: false, trainerNames: 'always' };
const ME = { side: 'player', slot: 0 } as const;
const FOE = { side: 'opponent', slot: 0 } as const;
const CONDITIONS = { reflectTurns: 0, lightScreenTurns: 0, safeguardTurns: 0, mistTurns: 0, tailwindTurns: 0, spikesLayers: 0, toxicSpikesLayers: 0, stealthRock: false };
const side = (uid: string, vol: Record<string, number | string> = {}, conditions: object = {}) => ({
  party: [{ uid }], active: [{ pokemonUid: uid, volatiles: [], vol }], conditions: { ...CONDITIONS, ...conditions },
});
const state = (over: { me?: Record<string, number | string>; foe?: object; field?: Record<string, number | string>; weather?: object }): BattleState => ({
  sides: { player: side('a', over.me), opponent: side('b', {}, over.foe) }, weather: over.weather ?? { weather: 'none', turnsLeft: null }, field: over.field ?? {},
}) as unknown as BattleState;

describe('los efectos del menú de información', () => {
  it('sin nada activo, no hay nada', () => {
    expect(battleInfoEffects(state({}), ME, CONFIG, ['fire'])).toEqual([]);
  });

  it('el clima, con lo que le queda; el del mapa, sin turnos', () => {
    const weather = { weather: 'rain', turnsLeft: 7 };
    const field = (by: string) => ({ [durationKeys('weather').total]: 8, [durationKeys('weather').side]: by });
    // Alargado por el jugador, se sabe; por el rival, no hasta que pasa de los cinco turnos.
    expect(battleInfoEffects(state({ weather, field: field('player') }), ME, CONFIG, [])).toEqual([{ id: 'rain', remaining: 7, total: 8 }]);
    expect(battleInfoEffects(state({ weather, field: field('opponent') }), ME, CONFIG, [])).toEqual([{ id: 'rain', remaining: 4, total: 5 }]);
    expect(battleInfoEffects(state({ weather: { weather: 'rain', turnsLeft: 3 }, field: field('opponent') }), ME, CONFIG, [])).toEqual([{ id: 'rain', remaining: 3, total: 8 }]);
    expect(battleInfoEffects(state({ weather, field: field('opponent') }), ME, { ...CONFIG, accurateDuration: true }, [])).toEqual([{ id: 'rain', remaining: 7, total: 8 }]);
    expect(battleInfoEffects(state({ weather: { weather: 'sun', turnsLeft: null } }), ME, CONFIG, [])).toEqual([{ id: 'harsh_sunlight' }]);
  });

  it('lo de un lado solo sale en ese lado', () => {
    const battle = state({ foe: { spikesLayers: 2, stealthRock: true, reflectTurns: 5 } });
    expect(battleInfoEffects(battle, FOE, CONFIG, [])).toEqual([{ id: 'reflect', remaining: 5, total: 5 }, { id: 'stealth_rock' }, { id: 'spikes', remaining: 2, total: 2 }]);
    expect(battleInfoEffects(battle, ME, CONFIG, [])).toEqual([]);
  });

  it('lo que el combate trae puesto para siempre sale sin cuenta', () => {
    const battle = state({ foe: { tailwindTurns: 9999 }, field: { trickRoom: 9999, 'swamp:opponent': 9999 } });
    expect(battleInfoEffects(battle, FOE, CONFIG, [])).toEqual([{ id: 'trick_room' }, { id: 'tailwind' }, { id: 'swamp' }]);
  });

  it('los estados del combatiente y el tercer tipo', () => {
    const me = { confusion: 3, perish: 2, encore: 1, types: 'fire,flying,ghost', lockMove: 'uproar', lockTurns: 2, semi: 'STATE_UNDERGROUND' };
    expect(battleInfoEffects(state({ me }), ME, CONFIG, ['fire', 'flying'])).toEqual([
      { id: 'underground' }, { id: 'confusion' }, { id: 'perishing', remaining: 2, total: 3 }, { id: 'trick_or_treat' },
      { id: 'uproar', remaining: 2, total: 3 }, { id: 'encore', remaining: 1, total: 3 },
    ]);
  });
});
