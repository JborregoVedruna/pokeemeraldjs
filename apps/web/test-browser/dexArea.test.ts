import { afterEach, expect, it } from 'vitest';
import { openMenu } from './kanto';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

it('el ÁREA de la Pokédex de Johto enseña su mapa y, con SELECT, el de Kanto', async () => {
  s = await at('johto/24-gym-erika', { heartgold: true });
  const player = s.app.session.requirePlayer();
  s.app.session.player = player.with({ pokedex: { seen: ['pidgey', 'rattata', 'zubat'], caught: ['pidgey', 'rattata', 'zubat'] } } as never);
  // La lista, un Pokémon y su página de ÁREA.
  await openMenu(s, 'POKéDEX');
  await s.run(80);
  for (const [button, frames] of [['right', 60], ['down', 30], ['down', 30], ['a', 200], ['a', 100]] as const) {
    await s.press(button);
    await s.run(frames);
  }
  await s.until('el rótulo del otro mapa', () => s.texts().some((t) => t.startsWith('SELECT: ')), 600);
  /** El rótulo que dice a qué mapa se cambia. */
  const other = (): string | undefined => s.texts().find((t) => t.startsWith('SELECT: '));
  const first = other();
  await s.press('select');
  await s.run(110);
  // Ahora ofrece volver al primero.
  expect(other()).toBeDefined();
  expect(other()).not.toBe(first);
  await s.press('select');
  await s.run(110);
  expect(other()).toBe(first);
  // Los encuentros cambian con la hora: arriba y abajo la eligen, sin fallos.
  await s.press('up');
  await s.run(110);
  expect(s.errors).toEqual([]);
}, 120_000);
