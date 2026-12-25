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

  it('las órdenes de una pantalla no esperan a la que la abrió', async () => {
    const bus = new GameCommandBus();
    const log: string[] = [];
    // Un guion que enseña una pantalla y no sigue hasta que se cierra.
    bus.register('player.interact', async () => {
      const close = bus.nest();
      expect((await bus.dispatch({ type: 'game.save', slot: 'dentro' })).ok).toBe(true);
      void bus.dispatch({ type: 'game.load', slot: 'a medias' });
      close();
      close();
      log.push('cerrada');
      return ok(undefined);
    });
    bus.register('game.save', async (c) => {
      log.push(c.slot);
      return ok(undefined);
    });
    bus.register('game.load', async (c) => {
      await new Promise((r) => setTimeout(r, 10));
      log.push(c.slot);
      return ok(undefined);
    });
    const opened = bus.dispatch({ type: 'player.interact' });
    const queued = bus.dispatch({ type: 'game.save', slot: 'en cola' });
    await opened;
    expect(bus.busy).toBe(true);
    await queued;
    // Lo que quedó a medias al cerrarla va antes que lo que llega después.
    await bus.dispatch({ type: 'game.save', slot: 'después' });
    expect(log).toEqual(['dentro', 'cerrada', 'en cola', 'a medias', 'después']);
    expect(bus.busy).toBe(false);
  });

  it('un comando sin manejador se rechaza', async () => {
    const r = await new GameCommandBus().dispatch({ type: 'ui.cancel' });
    expect(r.ok).toBe(false);
  });
});
