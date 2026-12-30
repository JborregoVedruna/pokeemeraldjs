import { afterEach, describe, expect, it } from 'vitest';
import type { PadButton, ScratchCard } from '@pokejs/pokeengine';
import { at, orders } from './play';
import { sees } from './kanto';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

/** Abre las tarjetas desde un guion. */
const open = async (): Promise<{ readonly cards: () => readonly ScratchCard[]; readonly done: Promise<void>; readonly press: (...buttons: PadButton[]) => Promise<void> }> => {
  s = await at('johto/02-violet', { heartgold: true });
  const scene = s.phaser.scene.getScene('OverworldScene') as unknown as { playScratchCards(cards: readonly ScratchCard[], view: unknown): Promise<void> };
  const play = scene.playScratchCards.bind(scene);
  let cards: readonly ScratchCard[] = [];
  scene.playScratchCards = (c, view) => play((cards = c), view);
  const done = orders(s, ['lockall'], ['special', 'PlayScratchCards'], ['waitstate'], ['releaseall']);
  await sees(s, 'select card no. 1');
  await s.run(20);
  const press = async (...buttons: PadButton[]): Promise<void> => {
    for (const button of buttons) {
      await s.press(button);
      await s.run(24);
    }
  };
  return { cards: () => cards, done, press };
};
/** Los botones para ir de una casilla a otra. */
const route = (from: number, to: number): PadButton[] => {
  const [dx, dy] = [(to % 3) - (from % 3), Math.floor(to / 3) - Math.floor(from / 3)];
  return [...Array<PadButton>(Math.abs(dx)).fill(dx < 0 ? 'left' : 'right'), ...Array<PadButton>(Math.abs(dy)).fill(dy < 0 ? 'up' : 'down')];
};

describe('las tarjetas de rascar', () => {
  it('se elige, se rasca y se gana, se pierde o se deja', async () => {
    const { cards, done, press } = await open();
    // La primera, por la izquierda: la última tarjeta. Se rascan tres que dan premio, y en una no se puede dos veces.
    await press('left', 'a');
    const [win, lose] = [cards()[0]!, cards()[1]!];
    const symbol = win.cells.find((one, _, all) => one !== 4 && all.filter((o) => o === one).length === 3)!;
    const good = win.cells.flatMap((one, i) => (one === symbol ? [i] : []));
    let cell = 4;
    for (const [i, to] of good.entries()) {
      await press(...route(cell, to), 'a', ...(i === 0 ? ['a' as const] : []));
      cell = to;
    }
    expect(win.prize?.item).toBe(win.prizes[symbol]!.item);
    await sees(s, 'Card no. 1');
    for (let i = 0; i < 100 && !s.texts().join().includes('card no. 2'); i++) await press('a');
    // La segunda: tres distintas no dan nada. Antes se pregunta si se deja y se dice que no.
    await press('b', 'right', 'a');
    await press('b');
    await sees(s, 'stop scratching');
    await press('b');
    const kinds = [0, 1, 2, 3].flatMap((one) => { const i = lose.cells.indexOf(one); return i < 0 ? [] : [i]; });
    cell = 4;
    for (const to of kinds) {
      await press(...route(cell, to), 'a');
      cell = to;
    }
    expect([lose.over, lose.prize]).toEqual([true, null]);
    await sees(s, 'Too bad');
    for (let i = 0; i < 100 && !s.texts().join().includes('card no. 3'); i++) await press('a');
    // La tercera se deja: el cursor tampoco sale de la rejilla.
    await press('a', 'left', 'left', 'up', 'up', 'right', 'right', 'right', 'down', 'down', 'down', 'b');
    await sees(s, 'stop scratching');
    await press('a');
    for (let i = 0; i < 20 && s.texts().join().includes('stop'); i++) await press('a');
    await s.finish('las tarjetas', done);
    expect(cards()[2]!.revealed).toEqual([]);
    expect(s.errors).toEqual([]);
  }, 180_000);
});
