import { describe, expect, it } from 'vitest';
import type { FlipCardsGame, GameCornerView } from '@pokejs/core';
import { JOHTO, badTexts, hasJohto, startGame } from './harness';

describe.runIf(hasJohto)('el Casino de Trigal', () => {
  it('con el monedero se juega a levantar cartas, y las fichas se guardan', async () => {
    let seen: GameCornerView | null = null;
    const game = await startGame('johto/06-goldenrod', {
      playFlipCards: async (flip: FlipCardsGame, view: GameCornerView) => {
        seen = view;
        flip.deal();
        // Se levanta una carta buena y se cobra.
        flip.flip(flip.cards.findIndex((c) => c.value === 2 || c.value === 3));
        flip.collect();
        flip.finish('quit');
      },
    } as never, 1, {}, JOHTO);
    const player = () => game.app.session.requirePlayer();
    const script = 'Script_T25SP0101_000';
    // Sin monedero, no dejan.
    game.app.session.player = player().with({ coins: 100, inventory: { ...player().data.inventory, key_items: [] } } as never);
    await game.app.scripts.run(script, null);
    expect([seen, player().data.coins]).toEqual([null, 100]);
    const bag = player().inventory.add('key_items', 'coin_case' as never, 1);
    if (bag.ok) game.app.session.player = player().withInventory(bag.value);
    await game.app.scripts.run(script, null);
    expect(seen).toMatchObject({ playerName: player().data.name, sounds: { flip: 'seq_se_gs_paneru_mekuru' } });
    expect([102, 103]).toContain(player().data.coins);
    expect(badTexts(game.said)).toEqual([]);
  });
});
