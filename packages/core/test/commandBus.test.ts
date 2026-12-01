import { describe, expect, it } from 'vitest';
import { GameCommandBus, ok } from '../src';

describe('GameCommandBus', () => {
  it('ejecuta los comandos en orden, sin solaparlos ni descartarlos', async () => {
    const bus = new GameCommandBus();
    const log: string[] = [];
    bus.register('game.save', async (c) => {
      log.push(`inicio ${c.slot}`);
      await new Promise((r) => setTimeout(r, 10));
      log.push(`fin ${c.slot}`);
      return ok(undefined);
    });
    const a = bus.dispatch({ type: 'game.save', slot: 'a' });
    const b = bus.dispatch({ type: 'game.save', slot: 'b' });
    expect(bus.busy).toBe(true);
    const results = await Promise.all([a, b]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(log).toEqual(['inicio a', 'fin a', 'inicio b', 'fin b']);
    expect(bus.busy).toBe(false);
  });

  it('un error dentro de un caso de uso se devuelve como resultado y no bloquea la cola', async () => {
    const bus = new GameCommandBus();
    bus.register('game.load', async () => {
      throw new Error('fallo de prueba');
    });
    bus.register('game.save', async () => ok(undefined));
    const failed = await bus.dispatch({ type: 'game.load', slot: 'x' });
    expect(failed.ok).toBe(false);
    expect((await bus.dispatch({ type: 'game.save', slot: 'y' })).ok).toBe(true);
  });

  it('un comando sin manejador se rechaza', async () => {
    const r = await new GameCommandBus().dispatch({ type: 'ui.cancel' });
    expect(r.ok).toBe(false);
  });
});
