import { afterEach, describe, expect, it } from 'vitest';
import type { PadButton, TilePuzzleGame } from '@pokejs/pokeengine';
import { at, orders } from './play';
import { sees } from './kanto';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

type Cell = readonly [number, number];
const STEPS = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]] as const;
/** Los botones para ir de una casilla a otra sin pasar por las esquinas. */
const route = (game: TilePuzzleGame, from: Cell, to: Cell): PadButton[] => {
  const seen = new Set([from.join()]);
  const queue: { at: Cell; way: PadButton[] }[] = [{ at: from, way: [] }];
  for (const { at: [x, y], way } of queue) {
    if (x === to[0] && y === to[1]) return way;
    for (const [button, dx, dy] of STEPS) {
      const next: Cell = [x + dx, y + dy];
      if (!game.inside(...next) || seen.has(next.join())) continue;
      seen.add(next.join());
      queue.push({ at: next, way: [...way, button] });
    }
  }
  return [];
};

/** Abre un puzle desde un guion. `solved`: si se resolvió. */
const open = async (index: number): Promise<{ readonly game: TilePuzzleGame; readonly done: Promise<void>; readonly solved: () => boolean | null; readonly press: (...buttons: PadButton[]) => Promise<void> }> => {
  s = await at('johto/02-violet', { heartgold: true });
  const scene = s.phaser.scene.getScene('OverworldScene') as unknown as { playTilePuzzle(game: TilePuzzleGame, view: unknown): Promise<boolean> };
  const play = scene.playTilePuzzle.bind(scene);
  let [game, solved] = [null as TilePuzzleGame | null, null as boolean | null];
  scene.playTilePuzzle = async (g, view) => (solved = await play((game = g), view));
  const done = orders(s, ['lockall'], ['setvar', 'VAR_0x8004', index], ['special', 'OpenTilePuzzle'], ['waitstate'], ['releaseall']);
  await sees(s, 'Pokémon');
  // Se pasa la pista y cómo se juega.
  for (let i = 0; i < 200 && s.texts().length > 0; i++) {
    await s.press('a');
    await s.run(4);
  }
  const press = async (...buttons: PadButton[]): Promise<void> => {
    for (const button of buttons) {
      await s.press(button);
      await s.run(18);
    }
  };
  return { game: game!, done, solved: () => solved, press };
};

describe('el puzle de piezas', () => {
  it('se resuelve moviendo y girando las piezas', async () => {
    const { game, done, solved, press } = await open(2);
    let cursor: Cell = [1, 1];
    /** Lleva una pieza a una casilla y la deja derecha. */
    const carry = async (index: number, to: Cell): Promise<void> => {
      const { x, y, turns } = game.pieces[index]!;
      await press(...route(game, cursor, [x, y]), 'a', ...Array<PadButton>((4 - turns) % 4).fill('r'), ...route(game, [x, y], to), 'a');
      cursor = to;
    };
    const target = (i: number): Cell => [(i % 4) + 1, Math.floor(i / 4) + 1];
    for (let guard = 0; guard < 60 && !game.solved; guard++) {
      const wrong = game.pieces.flatMap((p, i) => (p.fixed || (p.turns === 0 && p.x === target(i)[0] && p.y === target(i)[1]) ? [] : [i]));
      const ready = wrong.find((i) => [-1, i].includes(game.at(...target(i))));
      if (ready !== undefined) await carry(ready, target(ready));
      else {
        // Ninguna tiene su sitio libre: se aparta una al borde.
        const free = Array.from({ length: 36 }, (_, i): Cell => [i % 6, Math.floor(i / 6)]).find(([x, y]) => (x % 5 === 0 || y % 5 === 0) && game.inside(x, y) && game.at(x, y) < 0)!;
        await carry(wrong[0]!, free);
      }
    }
    expect(game.solved).toBe(true);
    await s.until('se cierra el puzle', () => solved() !== null, 600);
    await s.finish('se cierra', done);
    expect([solved(), s.app.session.requirePlayer().hasFlag('FLAG_SYS_ALPH_PUZZLE_OMANYTE'), s.errors]).toEqual([true, true, []]);
  }, 120_000);

  it('las fijas no se mueven, B suelta la pieza y luego pregunta si dejarlo', async () => {
    const { game, done, solved, press } = await open(0);
    const before = structuredClone(game.pieces);
    // La primera está fija: ni se coge ni se gira; y de la esquina no se pasa.
    await press('a', 'l', 'up', 'left', 'down', 'left', 'down');
    expect(game.pieces).toEqual(before);
    // La de la izquierda sí: se coge, se gira hacia atrás, no se deja encima de otra y B la suelta donde estaba.
    await press('up', 'a', 'l', 'right', 'a', 'b');
    expect(game.pieces.filter((p, i) => p.turns !== before[i]!.turns)).toHaveLength(1);
    expect(game.pieces.map(({ x, y }) => [x, y])).toEqual(before.map(({ x, y }) => [x, y]));
    // SELECT repite la pista.
    await s.press('select');
    await sees(s, 'Pokémon');
    for (let i = 0; i < 200 && s.texts().length > 0; i++) {
      await s.press('a');
      await s.run(4);
    }
    // Se pregunta: que no, y luego que sí.
    await s.press('b');
    await sees(s, 'quit?');
    await s.run(60);
    await s.press('b');
    await s.run(60);
    expect(solved()).toBeNull();
    await s.press('b');
    await sees(s, 'quit?');
    for (let i = 0; i < 60 && solved() === null; i++) {
      await s.press('a');
      await s.run(10);
    }
    await s.finish('se cierra', done);
    expect([solved(), s.errors]).toEqual([false, []]);
  }, 120_000);

  it('el cartel de las palabras se queda hasta pulsar A', async () => {
    s = await at('johto/02-violet', { heartgold: true });
    const done = orders(s, ['setvar', 'VAR_0x8004', 3], ['special', 'ShowPlaque'], ['waitstate']);
    await s.run(40);
    const { textures } = s.phaser;
    expect(textures.exists('asset:tile_puzzle/word_3.png')).toBe(true);
    await s.press('a');
    await s.finish('se cierra', done);
    expect(s.errors).toEqual([]);
  }, 60_000);
});
