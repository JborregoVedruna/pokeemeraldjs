import { describe, expect, it } from 'vitest';
import { HeldRepeat } from '../src/input/HeldRepeat';
import type { PadButton } from '../src/input/VirtualPad';
import { ButtonQueue } from '../src/menus/ButtonQueue';
import { askQuantity, stepQuantity } from '../src/menus/quantity';
import type { MenuContext } from '../src/menus/ui';

describe('mantener pulsada una dirección (JOY_REPEAT)', () => {
  it('repite a los 40 fotogramas y luego cada 5; al soltarla, se empieza de nuevo', () => {
    const down = new Set<PadButton>(['down']);
    const given: number[] = [];
    let frame = 0;
    const held = new HeldRepeat((b) => down.has(b), (b) => { expect(b).toBe('down'); given.push(frame); });
    for (frame = 1; frame <= 52; frame++) held.tick();
    expect(given).toEqual([41, 46, 51]);
    down.clear();
    held.tick();
    down.add('down');
    for (frame = 1; frame <= 41; frame++) held.tick();
    expect(given).toEqual([41, 46, 51, 41]);
  });

  it('A y B no se repiten', () => {
    const given: PadButton[] = [];
    const held = new HeldRepeat((b) => b === 'a' || b === 'b', (b) => given.push(b));
    for (let i = 0; i < 100; i++) held.tick();
    expect(given).toEqual([]);
  });
});

describe('la cola de botones de los menús', () => {
  it('las repeticiones solo llegan a quien las espera', async () => {
    const queue = new ButtonQueue();
    // Sin nadie esperando se pierden.
    queue.push('a');
    queue.repeat('down');
    const next = queue.next();
    queue.repeat('down');
    queue.push('b');
    expect(await next).toBe('b');
    const repeating = queue.nextRepeating();
    queue.repeat('down');
    expect(await repeating).toBe('down');
  });

  it('con una lista de botones, los demás se saltan; al cancelar nadie espera', async () => {
    const queue = new ButtonQueue();
    const next = queue.next(['a']);
    queue.push('up');
    await Promise.resolve();
    queue.push('a');
    expect(await next).toBe('a');
    let given = false;
    void queue.next().then(() => { given = true; });
    queue.cancel();
    queue.push('a');
    await Promise.resolve();
    expect(given).toBe(false);
  });
});

describe('elegir una cantidad (AdjustQuantityAccordingToDPadInput)', () => {
  it('de uno en uno da la vuelta y de diez en diez se para en los extremos', () => {
    expect([stepQuantity(5, 5, 'up'), stepQuantity(4, 5, 'up'), stepQuantity(1, 5, 'down'), stepQuantity(3, 5, 'down')]).toEqual([1, 5, 5, 2]);
    expect([stepQuantity(5, 40, 'right'), stepQuantity(35, 40, 'right'), stepQuantity(15, 40, 'left'), stepQuantity(5, 40, 'left')]).toEqual([15, 40, 5, 1]);
    expect(stepQuantity(5, 40, 'start')).toBe(5);
  });

  it('enseña cada cambio; A da la cantidad y B, ninguna', async () => {
    const ask = async (buttons: readonly PadButton[]): Promise<{ result: number; shown: number[]; sounds: number }> => {
      const left = [...buttons];
      let sounds = 0;
      const shown: number[] = [];
      const ctx = { input: { nextRepeating: () => Promise.resolve(left.shift()) }, sound: () => void sounds++ } as unknown as MenuContext;
      return { result: await askQuantity(ctx, 12, (n) => shown.push(n)), shown, sounds };
    };
    expect(await ask(['up', 'right', 'right', 'a'])).toEqual({ result: 12, shown: [1, 2, 12, 12], sounds: 3 });
    expect(await ask(['down', 'b'])).toEqual({ result: 0, shown: [1, 12], sounds: 2 });
  });
});
