import { afterEach, expect, it } from 'vitest';
import { openMenu } from './kanto';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

/** Una partida de cada juego con más de un mapa. */
const GAMES = [
  ['Johto', 2, () => at('johto/24-gym-erika', { heartgold: true })],
  ['Kanto', 4, () => at('04-rustboro', { firered: true, at: ['PewterCity_Frlg', 18, 20] })],
] as const;

it.each(GAMES)('el ÁREA de la Pokédex de %s enseña su mapa y, con SELECT, otro de la región', async (_, maps, start) => {
  s = await start();
  const player = s.app.session.requirePlayer();
  // Los de las primeras páginas de las dos: a dónde lleva el cursor depende de la lista de cada juego.
  const known = ['pidgey', 'rattata', 'zubat', 'squirtle', 'wartortle', 'blastoise', 'caterpie', 'metapod', 'butterfree', 'weedle', 'kakuna', 'beedrill'];
  s.app.session.player = player.with({ pokedex: { seen: known, caught: known } } as never);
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
  // Se pasa por todos hasta volver al primero: su propia región y la otra.
  const seen = new Set<string | undefined>();
  for (let i = 0; i < maps; i++) {
    seen.add(other());
    await s.press('select');
    await s.run(110);
  }
  expect([seen.size, other()]).toEqual([2, first]);
  // Los encuentros cambian con la hora: arriba y abajo la eligen, sin fallos.
  await s.press('up');
  await s.run(110);
  expect(s.errors).toEqual([]);
}, 120_000);
