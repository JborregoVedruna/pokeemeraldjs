import { afterEach, describe, expect, it } from 'vitest';
import type { PadButton } from '@pokejs/pokeengine';
import { glassShade, symbolSquash } from '../../../packages/pokeengine/src/overworld/LineSlotsScreen';
import { go, kantoStage, sees } from './kanto';
import { orders, playThrough } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

const QUIT = 'Quit playing?';
const data = () => s.app.session.requirePlayer().data;
/** Se sienta en una máquina con esas fichas. */
const sit = async (coins: number, machine = 0): Promise<{ readonly done: Promise<void>; left(): boolean }> => {
  s = await kantoStage({ key_items: [{ itemId: 'coin_case', quantity: 1 }] }, { coins });
  let left = false;
  const done = orders(s, ['playslotmachine', machine]).then(() => { left = true; });
  await s.until('se ve la máquina', () => s.phaser.scene.getScene('OverworldScene').children.list.some((o) => (o as Phaser.GameObjects.Image).texture?.key === 'line_slots:machine'), 1500);
  await s.run(30);
  return { done, left: () => left };
};
/** ¿Dónde está la tabla de combinaciones? */
const combos = (): number => (s.phaser.scene.getScene('OverworldScene').children.list.find((o) => (o as Phaser.GameObjects.Image).texture?.key === 'line_slots:combos') as Phaser.GameObjects.Image).x;

describe('la tragaperras de Rojo Fuego', () => {
  it('el cristal se oscurece y los símbolos se encogen como en las tablas del original', () => {
    const shades = [16, 16, 16, 16, 15, 14, 13, 13, 12, 11, 10, 10, 9, 8, 7, 7, 6, 5, 4, 4, 3, 2, 1, 1, ...Array<number>(48).fill(0), 1, 2, 3, 3, 4, 5, 6, 6, 7, 8, 9, 9];
    expect(Array.from({ length: 84 }, (_, line) => glassShade(line) * 16)).toEqual(shades);
    // 0x120 arriba del todo, 0x100 en el centro y 0x101 al empezar el tercio de abajo.
    expect([44, 76, 107, 108, 0, 200].map((y) => Math.round(256 * 256 / (symbolSquash(y) * 256)))).toEqual([0x120, 0x100, 0x100, 0x101, 0x120, 0x120]);
  });

  it('se mete una ficha, se mira la tabla y al levantarse se recupera', async () => {
    const { done } = await sit(50);
    await go(s, ['down', 'right']);
    await s.run(30);
    expect(combos()).toBe(0);
    await go(s, ['left']);
    await s.run(30);
    expect(combos()).toBe(-256);
    // B pregunta; con otra B se sigue jugando.
    await go(s, ['b'], QUIT);
    await go(s, ['b']);
    await go(s, ['b'], QUIT);
    await go(s, ['a']);
    await s.finish('la tragaperras', done);
    expect(data().coins).toBe(50);
    expect(s.errors).toEqual([]);
  });

  it.each([0, 5])('la máquina %i: se juega hasta quedarse sin fichas o cansarse', async (machine) => {
    const { done } = await sit(30, machine);
    let turns = 0;
    const read = await playThrough(s, 'la tragaperras', done, (texts): PadButton => {
      turns++;
      if (texts.includes(QUIT)) return 'a';
      return turns > 300 ? (turns % 2 ? 'b' : 'a') : (['r', 'a', 'a', 'a', 'start'] as const)[turns % 5]!;
    }, { limit: 60_000 });
    expect([...read].some((t) => t === QUIT || t.startsWith("You've run out"))).toBe(true);
    expect(data().coins).toBeGreaterThanOrEqual(0);
  });

  it('sin fichas se acaba enseguida', async () => {
    const { done } = await sit(0);
    await sees(s, "You've run out of COINS.");
    await go(s, ['a']);
    await s.finish('la tragaperras', done);
    expect(data().coins).toBe(0);
  });
});
