import { afterEach, describe, expect, it } from 'vitest';
import { at, orders } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

/** Las tripas del mapa. */
const world = () => s.phaser.scene.getScene('OverworldScene') as unknown as Phaser.Scene & { player: Phaser.GameObjects.Sprite; layers: { above: Phaser.Tilemaps.TilemapLayer }; doors: { shown: Map<string, Phaser.GameObjects.Image> } };
/** Las puertas que no están cerradas: su casilla y el dibujo que enseñan. */
const open = (): Record<string, string> => Object.fromEntries([...world().doors.shown].map(([k, i]) => [k, String(i.frame.name)]));

describe('las puertas del mapa', () => {
  it('se abre al entrar, el jugador pasa y se cierra; al salir, ya está abierta y se cierra detrás', async () => {
    s = await at('01-littleroot', { at: ['LittlerootTown', 14, 9, 'up'] });
    await s.run(200);
    const seen: string[] = [];
    void s.press('up');
    await s.until('la puerta abierta', () => {
      const now = open()['14,8'];
      if (now !== undefined && now !== seen.at(-1)) seen.push(now);
      return now === '2';
    });
    // Lo que el mapa dibuja sobre el jugador no la tapa mientras está abierta.
    expect(world().layers.above.getTileAt(14, 7)?.visible ?? false).toBe(false);
    expect(seen).toEqual(['0', '1', '2']);
    await s.until('el jugador ya dentro', () => !world().player.visible);
    expect(open()['14,8']).toBe('2');
    await s.until('la puerta cerrada', () => open()['14,8'] === undefined);
    await s.until('la casa', () => String(s.app.session.currentMap!.id) === 'LittlerootTown_MaysHouse_1F', 1200);
    expect(s.errors).toEqual([]);
  });

  it('al salir de una casa', async () => {
    s = await at('01-littleroot', { at: ['LittlerootTown_MaysHouse_1F', 2, 8, 'down'] });
    await s.run(200);
    void s.press('down');
    await s.until('el pueblo, con la puerta abierta', () => String(s.app.session.currentMap!.id) === 'LittlerootTown' && open()['14,8'] === '2', 1200);
    expect(world().player.visible).toBe(false);
    await s.until('el jugador sale', () => world().player.visible, 600);
    // Mientras anda sigue abierta.
    await s.run(6);
    expect(open()['14,8']).toBe('2');
    await s.until('se cierra detrás', () => open()['14,8'] === undefined, 600);
    expect([world().player.x, world().player.y]).toEqual([14 * 16 + 8, 10 * 16]);
    expect(s.errors).toEqual([]);
  });

  it('una de dos hojas, por un guion', async () => {
    s = await at('23-battle-frontier', { at: ['BattleFrontier_BattleTowerMultiCorridor', 7, 4, 'up'] });
    await s.run(200);
    await s.finish('las dos hojas', orders(s, ['setdooropen', 8, 1]) as Promise<unknown>);
    const image = world().doors.shown.get('8,1')!;
    // La que se pisa es la de la derecha: el dibujo empieza una casilla antes.
    expect([image.x, image.y, image.width, image.height]).toEqual([7 * 16, 0, 32, 32]);
    await s.finish('se cierra', orders(s, ['setdoorclosed', 8, 1]) as Promise<unknown>);
    expect(open()).toEqual({});
  });
});
