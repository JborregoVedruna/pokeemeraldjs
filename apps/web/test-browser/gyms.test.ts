import { afterEach, expect, it } from 'vitest';
import { at, orders } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

/** Lo que se ve ahora de la escena del mapa: las máquinas y los destellos, con su dibujo. */
const machines = (): { x: number; y: number; visible: boolean; frame: { name: string | number }; texture: { key: string } }[] =>
  s.phaser.scene.getScene('OverworldScene').children.list.filter((o) => (o as { texture?: { key: string } }).texture?.key.startsWith('machine:')) as never;
/** Un paso: si miraba a otro lado, primero se gira. */
const step = async (direction: 'up' | 'down' | 'left' | 'right'): Promise<void> => {
  const at = (): string => JSON.stringify(s.app.session.requirePlayer().position.toJSON());
  const from = at();
  for (let i = 0; i < 3 && at() === from; i++) await s.press(direction);
};

it('en Azalea la araña lleva al jugador, y el interruptor cambia la cuerda', async () => {
  s = await at('johto/05-gym-bugsy', { heartgold: true, at: ['AzaleaGym', 3, 33, 'up'], player: (p) => ({ ...p, vars: { ...(p['vars'] as object), VAR_MACHINE_SPIDER_2: 1, VAR_MACHINE_SPIDER_3: 2, VAR_MACHINE_SPIDER_4: 7 } }) });
  await s.run(30);
  expect(machines()).toHaveLength(10);
  const before = machines().at(-4)!.y;
  await s.press('up');
  await s.run(120);
  await s.run(400);
  expect(machines().at(-4)!.y).toBeLessThan(before);
  await s.finish('el interruptor', orders(s, ['setvar', 'VAR_0x8004', 0], ['setvar', 'VAR_0x8005', 1], ['special', 'MoveMachine']));
  expect(s.errors).toEqual([]);
}, 120_000);


it('la plataforma de Endrino se va de lado con el jugador y gira', async () => {
  s = await at('johto/17-gym-clair', { heartgold: true, at: ['BlackthornGym', 14, 33, 'up'] });
  await s.run(30);
  await step('right');
  await step('up');
  await s.run(12);
  await s.run(200);
  expect(s.app.session.requirePlayer().getVar('VAR_MACHINE_PLATFORM_3')).toBe(1);
  await step('left');
  await s.run(16);
  await s.run(200);
  expect(s.errors).toEqual([]);
}, 120_000);

it('el ascensor de Pegaso tiembla y las verjas de Carmín se apagan', async () => {
  s = await at('johto/03-gym-falkner', { heartgold: true, at: ['VioletGym', 14, 22, 'up'] });
  await s.run(30);
  await step('up');
  await step('up');
  await s.run(20);
  await s.run(200);
  expect(s.app.session.requirePlayer().getVar('VAR_MACHINE_LIFT')).toBe(1);
  s.destroy();
  s = await at('johto/21-gym-surge', { heartgold: true, at: ['VermilionGym', 6, 12, 'up'] });
  await s.run(30);
  await s.finish('la verja', orders(s, ['setvar', 'VAR_0x8004', 0], ['setvar', 'VAR_0x8005', 1], ['special', 'MoveMachine']));
  expect(machines().filter((m) => m.visible)).toHaveLength(1);
  expect(s.errors).toEqual([]);
}, 120_000);

it('la cascada de Aníbal se corta', async () => {
  s = await at('johto/11-gym-chuck', { heartgold: true, at: ['CianwoodGym', 11, 5, 'up'] });
  await s.run(30);
  const done = orders(s, ['setvar', 'VAR_0x8004', 1], ['setvar', 'VAR_0x8005', 1], ['special', 'MoveMachine']);
  await s.run(60);
  await s.finish('la cascada', done);
  expect(s.errors).toEqual([]);
}, 120_000);

it('los muros de Fucsia se ven al chocar y las flechas de Verde brillan al pisarlas', async () => {
  s = await at('johto/25-gym-janine', { heartgold: true, at: ['FuchsiaGym', 5, 5, 'up'] });
  await s.run(30);
  await s.press('up');
  await s.run(3);
  expect(machines()).toHaveLength(1);
  await s.run(60);
  expect(machines()).toHaveLength(0);
  s.destroy();
  s = await at('johto/28-gym-blue', { heartgold: true, at: ['ViridianGym', 4, 31, 'up'] });
  await s.run(30);
  await s.press('up');
  await s.until('la flecha', () => machines().length > 0, 60);
  await s.run(400);
  expect([machines(), s.errors]).toEqual([[], []]);
}, 120_000);
