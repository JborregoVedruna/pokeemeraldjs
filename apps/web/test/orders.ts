import type { Game } from './harness';

/** Una orden de guion: la operación y sus argumentos. */
export type Order = readonly [op: string, ...args: (string | number)[]];

/** Ejecuta órdenes de guion sueltas en la partida, como si las hubiera escrito el juego. */
export const orders = async (game: Game, ...list: Order[]): Promise<void> => {
  const scripts = game.app.scripts as unknown as { load(): Promise<{ labels: Record<string, unknown> }>; run(label: string): Promise<void> };
  const { labels } = await scripts.load();
  labels['Prueba'] = { kind: 'script', commands: [...list, ['end'] as Order].map(([op, ...args]) => ({ op, args })) };
  try {
    await scripts.run('Prueba');
  } finally {
    delete labels['Prueba'];
  }
};
