import { afterEach, expect, it } from 'vitest';
import { at, orders } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

it('la película del tren se ve, plano a plano, y acaba en negro', async () => {
  s = await at('johto/06-goldenrod', { heartgold: true });
  const done = orders(s, ['setvar', 'VAR_0x8004', 0], ['special', 'PlayFilm']);
  const film = () => s.phaser.scene.getScene('OverworldScene').children.list.find((o) => (o as { texture?: { key: string } }).texture?.key === 'film:screen');
  await s.until('la película', () => film() !== undefined, 900);
  await s.run(60);
  await s.finish('la película', done, 3000);
  expect([film(), s.errors]).toEqual([undefined, []]);
});
