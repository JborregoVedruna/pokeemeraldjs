import { afterEach, expect, it } from 'vitest';
import { openMenu } from './kanto';
import { at, orders, playThrough } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

it('el combate guardado se ve desde el Pase del Frente, y con B se vuelve a él', async () => {
  s = await at('23-battle-frontier', { player: (p) => ({ ...p, flags: [...(p.flags as string[]), 'FLAG_SYS_FRONTIER_PASS'] }) });
  const { session, scripts } = s.app;
  // Un combate como los de una instalación.
  let pending: object | null = null;
  Object.defineProperty(session, 'pendingTrainerBattle', { configurable: true, get: () => (pending ? { ...pending, facility: true, frontier: true } : pending), set: (value: object | null) => void (pending = value) });
  await playThrough(s, 'el combate', orders(s, ['trainerbattle_no_intro', 'TRAINER_CALVIN_1', 'Texto']).then(() => s.until('acaba', () => session.mode === 'overworld', 60_000)), ['a'], { limit: 90_000 });
  expect(scripts.frontier.recordBattle!()).toBe(true);
  const { party } = session.requirePlayer().data;
  await openMenu(s, session.requirePlayer().data.name);
  await s.run(60);
  // El recuadro del combate grabado, a la izquierda.
  s.pad.press('left');
  await s.run(50);
  s.pad.release('left');
  s.pad.press('down');
  await s.until('el recuadro', () => s.texts().some((t) => /View recorded battle/.test(t)), 200);
  s.pad.release('down');
  /** Lo pone y espera a que se vea al rival. */
  const watch = async (): Promise<void> => {
    await s.press('a');
    await s.until('empieza', () => s.texts().some((t) => /CALVIN/.test(t)), 900);
  };
  const back = (frames: number): Promise<void> => s.until('vuelve el pase', () => s.texts().some((t) => /View recorded battle/.test(t)) && !s.phaser.scene.isActive('BattleScene'), frames);
  // Con B, a medias; si no, sigue solo hasta el final.
  await watch();
  await s.press('b');
  await back(120);
  await s.run(60);
  await watch();
  await back(6000);
  expect([session.mode, session.requirePlayer().data.party]).toEqual(['overworld', party]);
  expect(s.errors).toEqual([]);
});
