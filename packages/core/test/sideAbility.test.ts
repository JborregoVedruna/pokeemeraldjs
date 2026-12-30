import { describe, expect, it } from 'vitest';
import { BattleDraft } from '../src/domain/services/impl/battle/BattleDraft';
import { MoveExecutor } from '../src/domain/services/impl/battle/MoveExecutor';
import { DefaultDamageCalculator } from '../src';
import { CAT, MidRandom, mon, play } from './battlePlay';

/** `Abilities.sideHas`: para las habilidades que valen a todo un lado. */
describe('una habilidad en un lado', () => {
  it('la tiene cualquiera de los que combaten y siguen en pie, no los del otro lado ni los del banquillo', () => {
    const { abilities } = new MoveExecutor(CAT, new DefaultDamageCalculator(), new MidRandom());
    const { state } = play([mon('pikachu', ['splash']), mon('eevee', ['splash'], { ability: 'aroma_veil' }), mon('ditto', ['splash'], { ability: 'sweet_veil' })], [mon('mudkip', ['splash'], { ability: 'torrent' }), mon('torchic', ['splash'])], { double: true, turns: 0 });
    const has = (from: typeof state, side: 'player' | 'opponent', ability: string): boolean => abilities.sideHas(new BattleDraft(from), side, ability);
    expect([has(state, 'player', 'aroma_veil'), has(state, 'opponent', 'aroma_veil'), has(state, 'player', 'sweet_veil'), has(state, 'opponent', 'torrent')]).toEqual([true, false, false, true]);
    // Debilitado, ya no cuenta.
    const { player } = state.sides;
    const fainted = { ...state, sides: { ...state.sides, player: { ...player, party: player.party.map((p, i) => (i === 1 ? { ...p, currentHp: 0 } : p)) } } };
    expect(has(fainted, 'player', 'aroma_veil')).toBe(false);
  });
});
