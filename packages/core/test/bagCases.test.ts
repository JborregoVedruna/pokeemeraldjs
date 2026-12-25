import { describe, expect, it } from 'vitest';
import { GameSession, ItemId, withBagCases, type BagCase, type PlayerState } from '../src';
import { makePlayer } from './helpers';

const TUBE: BagCase = { item: 'tm_case', pocket: 'tm_hm' };
const POUCH: BagCase = { item: 'berry_pouch', pocket: 'berries', flag: 'FLAG_SYS_GOT_BERRY_POUCH' };

/** El jugador con algo guardado en un bolsillo. */
const holding = (player: PlayerState, pocket: 'tm_hm' | 'berries', id: string): PlayerState => {
  const added = player.inventory.add(pocket, ItemId(id));
  if (!added.ok) throw new Error('No cabe');
  return player.withInventory(added.value);
};
const keyItems = (player: PlayerState | null): string[] => (player?.inventory.pocket('key_items') ?? []).map((s) => String(s.itemId));

describe('los estuches (AddBagItem)', () => {
  it('con lo primero de su bolsillo se tiene también el estuche, una sola vez', () => {
    const player = makePlayer({ x: 1, y: 1 }, 'down');
    expect(withBagCases(player, [TUBE, POUCH])).toBe(player);
    const one = withBagCases(holding(player, 'tm_hm', 'tm_focus_punch'), [TUBE, POUCH]);
    expect(keyItems(one)).toEqual(['tm_case']);
    expect(withBagCases(holding(one, 'tm_hm', 'tm_dragon_claw'), [TUBE, POUCH]).inventory.quantityOf(ItemId('tm_case'))).toBe(1);
  });

  it('el que lleva flag la pone', () => {
    const player = withBagCases(holding(makePlayer({ x: 1, y: 1 }, 'down'), 'berries', 'oran_berry'), [TUBE, POUCH]);
    expect([keyItems(player), player.hasFlag('FLAG_SYS_GOT_BERRY_POUCH')]).toEqual([['berry_pouch'], true]);
    expect(withBagCases(player, [TUBE, POUCH])).toBe(player);
  });

  it('la partida los da sola al cambiar lo que se lleva', () => {
    const session = new GameSession();
    session.bagCases = [TUBE, POUCH];
    expect(session.player).toBeNull();
    session.player = holding(makePlayer({ x: 1, y: 1 }, 'down'), 'berries', 'oran_berry');
    expect(keyItems(session.player)).toEqual(['berry_pouch']);
    // Sin tocar lo que lleva, no se mira.
    const before = session.requirePlayer();
    session.player = before.with({ money: 5 });
    expect(keyItems(session.player)).toEqual(['berry_pouch']);
    // Si los estuches se saben con la partida ya puesta, se dan entonces.
    const late = new GameSession();
    late.player = holding(makePlayer({ x: 1, y: 1 }, 'down'), 'tm_hm', 'tm_focus_punch');
    expect(keyItems(late.player)).toEqual([]);
    late.bagCases = [TUBE];
    expect(keyItems(late.player)).toEqual(['tm_case']);
    late.player = null;
    expect(() => late.requirePlayer()).toThrow();
  });
});
