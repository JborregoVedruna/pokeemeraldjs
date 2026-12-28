import { expect } from 'vitest';
import type { PadButton } from '@pokejs/pokeengine';
import { startStage, type Stage, type StageOptions } from './stage';

/** Una orden de guion: la operación y sus argumentos. */
export type Order = readonly [op: string, ...args: (string | number)[]];
type Runner = { load(): Promise<{ labels: Record<string, unknown> }>; run(label: string): Promise<void> };

/** Ejecuta órdenes de guion sueltas, como si las hubiera escrito el juego. */
export const orders = async (s: Stage, ...list: Order[]): Promise<void> => {
  const scripts = s.app.scripts as unknown as Runner;
  const { labels } = await scripts.load();
  labels['Prueba'] = { kind: 'script', commands: [...list, ['end'] as Order].map(([op, ...args]) => ({ op, args })) };
  await scripts.run('Prueba');
};

/** Pone en marcha una partida en un sitio. */
export const at = (save: string, options: Omit<StageOptions, 'save'> = {}): Promise<Stage> => startStage({ save, ...options });

/** Espera a que acabe lo que se ha pedido pulsando botones entre medias, al azar (con semilla) o según lo que se lee; dice todo lo que se ha leído. */
export const playThrough = async (s: Stage, what: string, work: Promise<unknown>, buttons: readonly PadButton[] | ((texts: readonly string[]) => PadButton) = ['a'], { limit = 30_000, gap = 10, seed = 7 } = {}): Promise<ReadonlySet<string>> => {
  let done = false;
  const read = new Set<string>();
  work.then(() => (done = true), (e: unknown) => { s.errors.push(e instanceof Error ? e.stack ?? e.message : String(e)); done = true; });
  let state = seed;
  for (let used = 0; !done; used += gap + 9) {
    if (used > limit) throw new Error(`No acaba: ${what}. En pantalla: ${s.texts().join(' / ')}. Errores: ${s.errors.join('\n')}`);
    state = (Math.imul(state, 1103515245) + 24691) >>> 0;
    await s.press(typeof buttons === 'function' ? buttons(s.texts()) : buttons[(state >>> 16) % buttons.length]!);
    await s.run(gap);
    for (const t of s.texts()) read.add(t);
  }
  expect(s.errors).toEqual([]);
  return read;
};
