import { describe, expect, it } from 'vitest';
import type { DemoStep } from '@pokejs/core';
import { Autopilot, DemoEnded } from '../src/input/Autopilot';
import type { PadButton } from '../src/input/VirtualPad';
import { ButtonQueue } from '../src/menus/ButtonQueue';

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

/** Un piloto con su cola, una pantalla que apunta los botones que le llegan y quien escucha lo que dice. */
const setup = (steps: readonly DemoStep[], every = 3) => {
  const queue = new ButtonQueue();
  const seen: unknown[] = [];
  let read: () => void = () => undefined;
  const pilot = new Autopilot(queue, { every, steps }, {
    say: (key) => new Promise<void>((resolve) => { seen.push(`says ${key}`); read = resolve; }),
    shade: (step) => seen.push(step),
    end: () => seen.push('end'),
  });
  const screen = async (times: number): Promise<void> => {
    for (let i = 0; i < times; i++) seen.push(await queue.next());
  };
  return { queue, seen, pilot, screen, read: () => read(), tick: (n: number) => { for (let i = 0; i < n; i++) pilot.tick(); } };
};

describe('quien maneja una pantalla él solo', () => {
  it('pulsa cada tantos fotogramas, y solo mientras la pantalla espera un botón', async () => {
    const s = setup(['down', 'a'], 3);
    s.tick(10);
    expect(s.seen).toEqual([]);
    void s.screen(2);
    s.tick(2);
    await settle();
    expect(s.seen).toEqual([]);
    s.tick(1);
    await settle();
    expect(s.seen).toEqual(['down']);
    s.tick(3);
    await settle();
    expect(s.seen).toEqual(['down', 'a']);
  });

  it('cambia la luz al momento y, al hablar, espera a que se lea', async () => {
    const light = { x: 0, y: 0, width: 8, height: 8 };
    const s = setup([{ shade: 0.5, light }, { shade: 0 }, { say: 'hola' }, 'b'], 2);
    void s.screen(1);
    s.tick(1);
    expect(s.seen).toEqual([{ shade: 0.5, light }, { shade: 0 }]);
    s.tick(1);
    expect(s.seen.at(-1)).toBe('says hola');
    s.tick(20);
    expect(s.seen).toHaveLength(3);
    s.read();
    await settle();
    s.tick(2);
    await settle();
    expect(s.seen.at(-1)).toBe('b');
  });

  it('acaba al leerse lo último o, si lo último es un botón, cuando vuelve a tocar', async () => {
    const talks = setup([{ say: 'adiós' }], 1);
    void talks.screen(1);
    talks.tick(1);
    talks.read();
    await settle();
    expect(talks.seen).toEqual(['says adiós', 'end']);
    talks.tick(5);
    expect(talks.seen).toHaveLength(2);
    const presses = setup(['a'], 2);
    void presses.screen(3);
    presses.tick(2);
    await settle();
    presses.tick(2);
    await settle();
    expect(presses.seen).toEqual(['a', 'end']);
  });
});

describe('cerrar una pantalla desde fuera', () => {
  it('quien espera un botón recibe el error, y también quien lo pida después', async () => {
    const queue = new ButtonQueue();
    const waiting = queue.next();
    expect(queue.waiting).toBe(true);
    queue.fail(new DemoEnded());
    await expect(waiting).rejects.toBeInstanceOf(DemoEnded);
    expect(queue.waiting).toBe(false);
    await expect(queue.nextRepeating(['a' as PadButton])).rejects.toThrow('demostración');
  });
});
