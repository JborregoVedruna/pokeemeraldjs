import { describe, expect, it } from 'vitest';
import type { BattleAction, BattleState, DomainEvent, PokemonData } from '../src';
import { calm, mon, play } from './battlePlay';

/** Con esa Velocidad. */
const at = (p: PokemonData, speed: number, more: Partial<PokemonData> = {}): PokemonData => ({ ...p, stats: { ...p.stats, speed }, ...more });
/** Un movimiento de ese sitio hacia ese otro. */
const fight = (slot: number, side: 'player' | 'opponent', to: number, moveSlot = 0): BattleAction => ({ kind: 'fight', actor: { side: 'player', slot }, moveSlot, target: { side, slot: to } });
/** A qué sitios se ha hecho daño, por orden. */
const hits = (events: readonly DomainEvent[]): string[] => events.flatMap((e) => (e.type === 'battle.damage_dealt' ? [`${e.target.side}:${e.target.slot}`] : []));
/** Quién usa cada movimiento, y desde qué sitio. */
const used = (events: readonly DomainEvent[]): string[] => events.flatMap((e) => (e.type === 'battle.move_used' ? [`${e.user.side}:${e.user.slot}:${e.moveId}`] : []));
const rivals = [at(mon('kadabra', calm), 2), at(mon('abra', calm), 1)];

describe('Cambio Banda (ally_switch.c)', () => {
  it('el compañero hace lo que había elegido, desde su sitio nuevo y contra quien había elegido', () => {
    for (const target of [0, 1]) {
      const { events } = play([at(mon('wobbuffet', ['ally_switch']), 9), at(mon('wynaut', ['scratch']), 5)], rivals, { double: true, act: () => [fight(0, 'opponent', 0), fight(1, 'opponent', target)] });
      expect(used(events).filter((u) => u.startsWith('player'))).toEqual(['player:0:ally_switch', 'player:0:scratch']);
      expect(hits(events)).toEqual([`opponent:${target}`]);
    }
  });

  it('los que apuntaban a su compañero fallan, y los que son para uno mismo no', () => {
    for (const move of ['coaching', 'aromatic_mist', 'hold_hands']) {
      const { said } = play([at(mon('wobbuffet', ['ally_switch']), 9), at(mon('wynaut', [move]), 5)], rivals, { double: true, act: () => [fight(0, 'opponent', 0), fight(1, 'player', 0)] });
      expect(said, move).toContain('STRINGID_BUTITFAILED');
    }
    const { mine } = play([at(mon('wobbuffet', ['ally_switch']), 9), at(mon('wynaut', ['harden']), 5)], rivals, { double: true });
    expect(mine.stages.defense).toBe(1);
  });

  it('los rivales atacan al sitio, salvo Disparo Certero, Acérrimo y Hélice Caudal, que siguen a su presa', () => {
    const struck = (move: string, ability: string): string[] => hits(play(
      [at(mon('wobbuffet', ['ally_switch']), 9), at(mon('wynaut', calm), 5)], [at(mon('ralts', [move], { ability }), 2), at(mon('abra', calm), 1)], { double: true },
    ).events);
    const plain = struck('scratch', 'telepathy')[0]!;
    const other = plain === 'player:0' ? 'player:1' : 'player:0';
    expect(struck('scratch', 'stalwart')).toEqual([other]);
    expect(struck('scratch', 'propeller_tail')).toEqual([other]);
    expect(struck('snipe_shot', 'telepathy')).toEqual([other]);
  });

  it('quien estaba enamorado lo sigue estando del mismo', () => {
    const love = (state: BattleState): BattleState => ({ ...state, sides: { ...state.sides, opponent: { ...state.sides.opponent, active: state.sides.opponent.active.map((b, i) => (i === 0 && b ? { ...b, vol: { ...b.vol, infatuatedWith: 'player:1' } } : b)) } } });
    const begun = play([at(mon('wobbuffet', ['ally_switch']), 9), at(mon('wynaut', calm), 5)], rivals, { double: true, turns: 0 });
    const next = begun.engine.submitActions(love(begun.state), [fight(0, 'opponent', 0), fight(1, 'opponent', 0)]);
    if (!next.ok) throw new Error(next.error.message);
    expect(next.value.state.sides.opponent.active[0]!.vol!['infatuatedWith']).toBe('player:0');
  });
});
