import { afterEach, describe, expect, it } from 'vitest';
import type { FlipCardsGame, GameCornerView, PadButton } from '@pokejs/pokeengine';
import { moveOnBoard, moveOnMarks } from '../../../packages/pokeengine/src/overworld/FlipCardsScreen';
import { go, sees } from './kanto';
import { at, orders, playThrough } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

const coins = () => s.app.session.requirePlayer().data.coins;
/** Se sienta a la mesa con esas fichas. `game`: la partida que se está jugando. */
const sit = async (held: number): Promise<{ readonly done: Promise<void>; readonly game: () => FlipCardsGame }> => {
  s = await at('johto/06-goldenrod', { heartgold: true, player: (player) => ({ ...player, coins: held }) });
  const scene = s.phaser.scene.getScene('OverworldScene') as unknown as { playFlipCards(game: FlipCardsGame, view: GameCornerView): Promise<void> };
  const play = scene.playFlipCards.bind(scene);
  let game: FlipCardsGame | null = null;
  // Se apunta la partida, para saber qué hay debajo de cada carta.
  scene.playFlipCards = (g, view) => play((game = g), view);
  const done = orders(s, ['playslotmachine', 0]);
  await sees(s, held < 50000 ? 'Play VOLTORB Flip Lv. 1?' : '50,000');
  return { done, game: () => game! };
};
/** Pulsa hasta que se vea ese texto. */
const until = async (text: string, buttons: readonly PadButton[] = ['a'], limit = 600): Promise<void> => {
  for (let i = 0; i < limit && !s.texts().some((t) => t.includes(text)); i++) {
    await s.press(buttons[i % buttons.length]!);
    await s.run(4);
  }
  expect(s.texts().join('|')).toContain(text);
};
/** Lleva el cursor de una carta a otra y la levanta. */
const flip = async (from: number, to: number): Promise<void> => {
  const [down, right] = [Math.floor(to / 5) - Math.floor(from / 5), (to % 5) - (from % 5)];
  await go(s, [...Array<PadButton>(Math.abs(down)).fill(down < 0 ? 'up' : 'down'), ...Array<PadButton>(Math.abs(right)).fill(right < 0 ? 'left' : 'right'), 'a']);
};
/** ¿Está el cursor en el tablero, esperando? */
const waiting = (): boolean => !s.texts().some((t) => /Received|expecting|Oh no/.test(t));

describe('levantar cartas', () => {
  it('el cursor da la vuelta al tablero y sale a los botones por los lados', () => {
    const path = (from: number, panel: boolean, ...buttons: PadButton[]): number => buttons.reduce((i, b) => moveOnBoard(i, b, panel, Math.floor(from / 5)), from);
    expect([path(0, true, 'up'), path(20, true, 'down'), path(0, true, 'right'), path(6, true, 'left')]).toEqual([20, 0, 1, 5]);
    // De las tres primeras filas, al de las marcas; de las otras dos, al de dejarlo. Y de vuelta a su fila.
    expect([path(4, true, 'right'), path(0, true, 'left'), path(19, true, 'right'), path(9, true, 'right', 'down'), path(9, true, 'right', 'down', 'up')]).toEqual([25, 25, 26, 26, 25]);
    expect([path(9, true, 'right', 'left'), path(9, true, 'right', 'right')]).toEqual([9, 5]);
    // Con las marcas abiertas no hay botones: se da la vuelta.
    expect([path(4, false, 'right'), path(5, false, 'left')]).toEqual([0, 9]);
  });

  it('el cursor de las marcas', () => {
    expect([moveOnMarks(0, 'down', 0), moveOnMarks(2, 'down', 0), moveOnMarks(0, 'right', 0), moveOnMarks(0, 'left', 0), moveOnMarks(3, 'up', 0)]).toEqual([2, 4, 1, 0, 1]);
    // Desde el de volver, arriba lleva a la de la que se vino.
    expect([moveOnMarks(4, 'up', 3), moveOnMarks(4, 'up', 1), moveOnMarks(4, 'right', 0)]).toEqual([3, 2, 4]);
  });

  it('se marcan cartas, y dando con una bomba se pierde y se sigue en el nivel 1', async () => {
    const { done, game } = await sit(120);
    await go(s, ['a']);
    await s.run(10);
    const bomb = game().cards.findIndex((c) => c.value === 0);
    // SELECT abre las marcas; con A se ponen la de la bomba y la del 1, y la del 1 se quita.
    await go(s, ['select', 'a', 'a', 'right', 'a', 'a', 'down', 'down', 'up', 'b']);
    expect(game().cards[0]!.marks).toEqual([true, false, false, false]);
    // Se vuelve también con su botón, y SELECT desde las marcas lo cierra todo.
    await go(s, ['right', 'a', 'down', 'down', 'a', 'left', 'a', 'select']);
    expect(s.texts()).toContain('Open Memo');
    await flip(0, bomb);
    await until('Oh no! You get 0 Coins!', ['start']);
    await until('Play VOLTORB Flip Lv. 1?', ['start', 'b']);
    await go(s, ['b']);
    await s.finish('la mesa', done);
    expect([coins(), s.errors]).toEqual([120, []]);
  });

  it('encontrándolo todo se cobra y se sube de nivel; dejándolo, se cobra lo que se lleve', async () => {
    const { done, game } = await sit(10);
    await go(s, ['a']);
    await s.run(10);
    let from = 0;
    for (const [i, card] of game().cards.entries()) {
      if (card.value < 2) continue;
      await flip(from, i);
      from = i;
      // Se espera a que se gire, se cuente y se pueda seguir.
      await s.until('la carta', () => game().cards[i]!.flipped, 900);
      for (let n = 0; n < 60 && !game().cleared && (n < 8 || !waiting()); n++) {
        await s.press('start');
        await s.run(4);
      }
    }
    const won = game().payout;
    expect(game().cleared).toBe(true);
    await until('Game clear!', ['start']);
    await until('Advanced to Game Lv. 2!', ['a']);
    expect(game().coins).toBe(10 + won);
    await until('even more Coins', ['a']);
    await until('Play VOLTORB Flip Lv. 2?', ['a']);
    await go(s, ['a']);
    await s.run(10);
    // Sin nada todavía, avisa; con B se sigue.
    await go(s, ['b']);
    await until('found any Coins', ['start']);
    await go(s, ['b', 'b']);
    // Una carta buena y se deja con el botón del panel.
    const good = game().cards.findIndex((c) => c.value > 0);
    await flip(0, good);
    await s.until('la carta', () => game().cards[good]!.flipped, 900);
    await s.run(80);
    await go(s, ['start']);
    // Una ya levantada no hace nada.
    await go(s, ['a', 'b']);
    await until('Will you quit?', ['a']);
    const kept = game().payout;
    expect(kept).toBeGreaterThan(0);
    await until('Play VOLTORB Flip', ['a']);
    await go(s, ['b']);
    await s.finish('la mesa', done);
    expect([coins(), s.errors]).toEqual([10 + won + kept, []]);
  });

  it('se leen las tres explicaciones, y desde los botones se abren las marcas y se deja', async () => {
    const { done } = await sit(0);
    for (const [i, text] of ['The first number', 'In the same way', 'remove a mark'].entries()) {
      await until('Which set of info?', ['down', 'a']);
      await go(s, [...Array<PadButton>(i).fill('down'), 'a']);
      await until(text);
      await until('Which set of info?');
    }
    await go(s, ['b', 'a']);
    await s.run(10);
    // Por la izquierda se llega al botón de las marcas; con otra B se cierran.
    await go(s, ['left', 'a']);
    expect(s.texts()).toContain('Close Memo');
    await go(s, ['b', 'left', 'down', 'a']);
    await until('found any Coins', ['start']);
    await until('Play VOLTORB Flip', ['a']);
    await go(s, ['down', 'down', 'a']);
    await s.finish('la mesa', done);
    expect([coins(), s.errors]).toEqual([0, []]);
  });

  it('con el monedero lleno no se juega', async () => {
    const { done } = await sit(50000);
    await playThrough(s, 'el aviso', done, ['a']);
    expect(coins()).toBe(50000);
  });
});
