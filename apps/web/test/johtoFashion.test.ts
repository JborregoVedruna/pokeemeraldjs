import { describe, expect, it, vi } from 'vitest';
import type { FashionPhoto } from '@pokejs/core';
import { JOHTO, badTexts, hasJohto, startGame, type Spot } from './harness';

const SAVE = 'johto/29-red';
/** El estudio de fotos: quien viste a los Pokémon y el marco del jugador. */
const [STUDIO, FRAME] = ['Script_D37R0102_005', 'Script_D37R0102_012'] as const;

describe.skipIf(!hasJohto)('el estudio de la Caja Moda', () => {
  it('viste a uno, le pone título y la foto queda en su marco', async () => {
    const seen: { photo: FashionPhoto; title: string }[] = [];
    const openDressUp = vi.fn(async ({ start }: { start: FashionPhoto }) => ({ ...start, items: [{ id: 1, x: 50, y: 50 }] }));
    const game = await startGame(SAVE, {
      showMessage: async () => true,
      openDressUp,
      composeEasyChat: async ({ groups }) => [groups[0]!.words[0]!.word],
      showFashionPhoto: async (photo, { title }) => { seen.push({ photo, title }); },
    }, 9, {}, JOHTO);
    await game.moveTo(SAVE, { mapId: 'GoldenrodTunnelB1F', position: { x: 10, y: 10 }, facing: 'up' } as unknown as Spot);
    const player = () => game.app.session.requirePlayer();
    // Sin foto, el marco está vacío.
    await game.app.scripts.run(FRAME, null);
    expect(seen).toEqual([]);
    game.app.session.player = player().with({ wardrobe: { accessories: { 1: 2 }, backdrops: [0] } });
    await game.app.scripts.run(STUDIO, null);
    expect(openDressUp).toHaveBeenCalledOnce();
    const word = player().data.wardrobe?.photos?.[0]?.word;
    expect(word).toBeGreaterThan(0);
    await game.app.scripts.run(FRAME, null);
    expect(seen).toMatchObject([{ photo: { items: [{ id: 1 }], word } }]);
    expect(seen[0]!.title.length).toBeGreaterThan(0);
    // El título se lee también en lo que dice el fotógrafo.
    expect(game.said.join(' ')).toContain(seen[0]!.title);
    expect(badTexts(game.said)).toEqual([]);
  });
});
