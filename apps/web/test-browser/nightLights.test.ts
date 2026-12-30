import { afterEach, expect, it } from 'vitest';
import type { NightLight } from '@pokejs/pokeengine';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

type Images = Phaser.GameObjects.Image[];
const images = (): Images => (s.phaser.scene.getScene('OverworldScene')!.children.list as Images).filter((o) => o.texture?.key.startsWith('night_light:'));
/** Pone el reloj del juego a esa hora y espera a que se note. */
const clockAt = async (hour: number): Promise<void> => {
  const scripts = s.app.scripts as unknown as { clock: { now(): number }; updateTimeTint(config: unknown): void };
  const day = new Date(2026, 0, 5, hour, 30).getTime();
  Object.defineProperty(scripts, 'clock', { configurable: true, value: { now: () => day } });
  scripts.updateTimeTint(await s.app.scripts.gameConfig());
  await s.run(30);
};

it('de noche se encienden las farolas y los carteles, y de día se apagan', async () => {
  s = await at('02-oldale');
  const { x, y } = s.app.session.requirePlayer().position;
  const nightLights: NightLight[] = [
    { at: { x: x - 2, y }, look: 'ball' }, { at: { x: x + 3, y: y - 1 }, look: 'center_sign' }, { at: { x: x + 5, y: y - 1 }, look: 'mart_sign' }, { at: { x, y }, look: 'ball', hideFlag: 'FLAG_X' },
  ];
  Object.assign(s.app.session.requireMap().data, { nightLights });
  s.app.session.player = s.app.session.requirePlayer().setFlag('FLAG_X');
  await clockAt(22);
  await s.until('las luces', () => images().length > 0, 300);
  // Cada luz son dos dibujos: uno apaga lo de debajo y el otro suma la luz.
  expect(images().map((i) => i.texture.key.split(':')[1])).toEqual(['ball', 'ball', 'center_sign', 'center_sign', 'mart_sign', 'mart_sign']);
  expect([images()[0]!.x, images()[0]!.y]).toEqual([(x - 2) * 16 + 8, y * 16 + 6]);
  // Con el jugador parado, la farola a media luz y los carteles enteros.
  expect(images().map((i) => Number(i.alpha.toFixed(3)))).toEqual([0.125, 0.219, 0.25, 0.438, 0.25, 0.438]);
  await clockAt(12);
  expect(images()).toEqual([]);
  expect(s.errors).toEqual([]);
});
