import { afterEach, expect, it } from 'vitest';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => (s as Stage | undefined)?.destroy());

/** Lo que se necesita de la escena del mapa. */
interface World {
  player: { texture: { key: string }; frame: { name: string | number }; x: number; y: number };
  children: { list: { texture?: { key: string }; x: number; y: number; visible: boolean }[] };
  playHealMachine(count: number, machine: unknown, hooks: { ball(): void; fanfare(): void }): Promise<void>;
  moveObject(target: 'player' | number, steps: readonly unknown[]): Promise<void>;
}
const world = (): World => s.phaser.scene.getScene('OverworldScene') as unknown as World;
/** Dónde están las bolas (o las pantallas) que se ven. */
const seen = (key: RegExp): [number, number][] => world().children.list.filter((o) => key.test(o.texture?.key ?? '') && o.visible).map((o) => [o.x, o.y]);

it('las bolas se ponen en la máquina de cada mapa y se enciende su pantalla; donde no hay, solo suena', async () => {
  s = await at('johto/16-radio-tower', { heartgold: true, at: ['VioletPokecenter1F', 8, 13, 'up'] });
  const machine = (await s.app.queries.gameConfig()).field.ballMachines!['FLDEFF_POKECENTER_HEAL']!;
  const [x, y] = machine.places!['VioletPokecenter1F']!;
  const heard: string[] = [];
  const hooks = { ball: () => void heard.push('bola'), fanfare: () => void heard.push('sintonía') };
  let most: [number, number][] = [];
  let screens = 0;
  let over = false;
  const done = world().playHealMachine(6, machine, hooks).then(() => { over = true; });
  for (let i = 0; i < 1200 && !over; i++) {
    await s.run(1);
    const balls = seen(/pokeball_glow/);
    if (balls.length > most.length) most = balls;
    screens = Math.max(screens, seen(/healing_screen/).length);
  }
  await done;
  expect(most).toEqual(machine.offsets!.map(([dx, dy]) => [x + dx, y + dy]));
  expect([screens, heard]).toEqual([1, [...Array.from({ length: 6 }, () => 'bola'), 'sintonía']]);
  expect(seen(/pokeball_glow/)).toEqual([]);
  // En un mapa sin máquina no se pone nada, pero se cura igual.
  heard.length = 0;
  await s.finish('sin máquina', world().playHealMachine(1, { ...machine, places: {} }, hooks));
  expect(heard).toEqual(['sintonía']);
  expect(s.errors).toEqual([]);
});

it('el jugador deja sus Poké Balls en el mostrador y las recoge', async () => {
  s = await at('johto/16-radio-tower', { heartgold: true, at: ['VioletPokecenter1F', 8, 13, 'up'] });
  const look = (): [string, number] => [world().player.texture.key.replace(/^.*:/, ''), Number(world().player.frame.name)];
  const [before] = look();
  await s.finish('dejarlas', world().moveObject('player', [{ kind: 'hand_over', give: true }]));
  expect(look()).toEqual(['banzaihero', 5]);
  await s.finish('recogerlas', world().moveObject('player', [{ kind: 'hand_over', give: false }]));
  expect(look()[0]).toBe(before);
  // Los demás personajes no tienen esos dibujos.
  await s.finish('otro', world().moveObject(1, [{ kind: 'hand_over', give: true }]));
  expect(s.errors).toEqual([]);
});
