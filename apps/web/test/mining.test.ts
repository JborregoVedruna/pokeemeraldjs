import { CLEARED, MAX_STRESS, MiningGame, SeededRandom, WALL, sizeOf, type MiningController, type ScriptCommand } from '@pokejs/core';
import { describe, expect, it } from 'vitest';
import { data, dataWith, startGame } from './harness';

const config = (await data.getGameConfig()).mining!;
const items = await data.getAllItems();
const NORMAL = { minItems: 2, maxItems: 4, stones: 2 };
const wall = (seed: number, options = NORMAL): MiningGame => {
  const random = new SeededRandom(seed);
  return new MiningGame(config, options, (n) => random.nextInt(n));
};
const command = (op: string, ...args: (string | number)[]): ScriptCommand => ({ op, args });

describe('minijuego de minería', () => {
  it('los datos: objetos que existen, piedras y sorteos', () => {
    expect(config.objects.filter((o) => o.item)).toHaveLength(26);
    expect(config.objects.filter((o) => !o.item)).toHaveLength(10);
    for (const o of config.objects) {
      expect(sizeOf(o).width).toBeGreaterThan(0);
      if (o.item) expect(items.has(o.item.replace('ITEM_', '').toLowerCase() as never)).toBe(true);
    }
    const known = new Set(config.objects.map((o) => o.id));
    expect(config.rarities.map((r) => r.ids.length)).toEqual([5, 4, 17]);
    for (const id of config.rarities.flatMap((r) => r.ids)) expect(known.has(id)).toBe(true);
  });

  it('de dos a cuatro objetos y dos piedras, sin salirse ni pisarse', () => {
    const counts = new Set<number>();
    for (let seed = 1; seed <= 200; seed++) {
      const g = wall(seed);
      counts.add(g.items.length);
      expect(g.stones.length).toBe(2);
      const used = new Set<string>();
      for (const b of [...g.items, ...g.stones]) b.object.tiles.forEach((on, i) => {
        if (!on) return;
        const [x, y] = [b.x + (i % 4), b.y + Math.floor(i / 4)];
        expect(x < WALL.width && y < WALL.height && !used.has(`${x},${y}`)).toBe(true);
        used.add(`${x},${y}`);
      });
      for (const layer of g.layers) expect(layer).toBeLessThan(CLEARED);
    }
    expect([...counts].sort()).toEqual([2, 3, 4]);
  });

  it('el martillo quita más y agrieta el doble; la pared se cae', () => {
    const hits = (tool: 'pickaxe' | 'hammer'): number => {
      const g = wall(3, { ...NORMAL, minItems: 0, maxItems: 0 });
      let n = 0;
      for (; !g.collapsed; n++) g.hit(tool, 0, 0);
      return n;
    };
    expect(hits('pickaxe')).toBe(6 * MAX_STRESS + 1);
    expect(hits('hammer')).toBeLessThan(hits('pickaxe') * 0.7);
    const [soft, hard] = [wall(5), wall(5)];
    soft.hit('pickaxe', 5, 5);
    hard.hit('hammer', 5, 5);
    const sum = (g: MiningGame): number => g.layers.reduce((a, b) => a + b, 0);
    expect(sum(hard)).toBeGreaterThan(sum(soft));
  });

  it('un objeto cuenta cuando no le queda tierra encima', () => {
    const g = wall(9);
    const found: number[] = [];
    for (let y = 0; y < WALL.height && !g.complete; y++) for (let x = 0; x < WALL.width; x++) for (let n = 0; n < 6; n++) found.push(...g.hit('hammer', x, y).found);
    expect(found.sort()).toEqual(g.items.map((_, i) => i));
    expect(g.complete).toBe(true);
    expect(g.hit('pickaxe', g.items[0]!.x, g.items[0]!.y).stress.frame).toBeGreaterThanOrEqual(0);
  });

  it('el special StartMining abre el juego y mete lo encontrado en la mochila', async () => {
    const scripts = await dataWith({ 'mining.ownMessageBox': true }).getScripts();
    const label = 'LittlerootTown_EventScript_FatMan';
    const before = scripts.labels[label];
    const play = { got: [] as boolean[], names: [] as string[], ownBox: null as boolean | null };
    try {
      (scripts.labels as Record<string, unknown>)[label] = { kind: 'script', commands: [command('lock'), command('special', 'StartMining'), command('waitstate'), command('release'), command('end')] };
      const g = await startGame('01-littleroot', {
        playMining: async (c: MiningController) => {
          play.ownBox = c.ownMessageBox ?? null;
          for (let i = 0; i < c.game.items.length; i++) {
            play.names.push(c.itemName(i));
            play.got.push(await c.take(i));
          }
        },
      }, 7, { 'mining.ownMessageBox': true });
      await g.moveTo('01-littleroot', { mapId: 'LittlerootTown', position: { x: 10, y: 12 }, facing: 'right' });
      Object.assign([...g.app.session.objects.values()].find((o) => o.event.scriptId === label)!, { x: 11, y: 12, visible: true });
      const count = (): number => Object.values(g.app.session.requirePlayer().data.inventory).flat().reduce((n, s) => n + s.quantity, 0);
      const had = count();
      await g.send({ type: 'player.interact' });
      expect(play.names.length).toBeGreaterThanOrEqual(2);
      expect(play.names.every((n) => n.length > 0)).toBe(true);
      expect(play.got.every(Boolean)).toBe(true);
      expect(play.ownBox).toBe(true);
      expect(count() - had).toBe(play.names.length);
    } finally {
      (scripts.labels as Record<string, unknown>)[label] = before;
    }
  });
});
