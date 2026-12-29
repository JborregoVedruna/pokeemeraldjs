import { afterEach, expect, it } from 'vitest';
import { at, orders } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

it('el jugador se pone el traje, corre con él y se lo quita', async () => {
  s = await at('johto/16-radio-tower', { heartgold: true });
  const scene = s.phaser.scene.getScene('OverworldScene') as unknown as { player: { texture: { key: string } } };
  const texture = (): string => scene.player.texture.key.replace(/^.*:/, '');
  expect(texture()).toBe('hero');
  await s.finish('ponérselo', orders(s, ['setflag', 'FLAG_SYS_ROCKET_COSTUME'], ['special', 'RefreshPlayerLook']));
  expect(texture()).toBe('rhero');
  await s.run(20);
  await s.finish('quitárselo', orders(s, ['clearflag', 'FLAG_SYS_ROCKET_COSTUME'], ['special', 'RefreshPlayerLook']));
  expect([texture(), s.errors]).toEqual(['hero', []]);
});
