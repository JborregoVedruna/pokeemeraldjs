import { afterEach, describe, expect, it } from 'vitest';
import type { PadButton } from '@pokejs/pokeengine';
import { ButtonQueue } from '../../../packages/pokeengine/src/menus/ButtonQueue';
import { pickOption } from '../../../packages/pokeengine/src/menus/CursorList';
import { hpBar, type MenuContext } from '../../../packages/pokeengine/src/menus/ui';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());
const scene = (): Phaser.Scene => s.phaser.scene.getScene('OverworldScene');

/** Piezas de menú que ofrece el motor para los juegos, aunque ninguno las use todavía. */
describe('piezas de menú', () => {
  it('la ventana de opciones: elige, sale con B si se puede y no se sale de la pantalla', async () => {
    s = await at('01-littleroot');
    const heard: string[] = [];
    const input = new ButtonQueue();
    const ctx = { scene: scene(), input, sound: (id: string) => void heard.push(id) } as unknown as MenuContext;
    const before = scene().children.list.length;
    /** Abre la ventana y pulsa esos botones. */
    const ask = async (buttons: readonly PadButton[], ...options: [initial?: number, cancellable?: boolean]): Promise<number> => {
      const choice = pickOption(ctx, ['YES', 'NO'], 230, 40, ...options);
      const drawn = scene().children.list.slice(before) as unknown as { x: number }[];
      expect(drawn.length).toBeGreaterThan(0);
      expect(s.labels().filter((l) => ['YES', 'NO'].includes(l.text)).every((l) => l.x < 220)).toBe(true);
      for (const button of buttons) {
        input.push(button);
        await Promise.resolve();
        await new Promise((ok) => queueMicrotask(() => ok(null)));
      }
      return choice;
    };
    expect([await ask(['a']), await ask(['down', 'a']), await ask(['a'], 1), await ask(['b'])]).toEqual([0, 1, 1, -1]);
    // Si no se puede salir, B no hace nada.
    expect(await ask(['b', 'a'], 0, false)).toBe(0);
    expect(heard).toContain('cancel');
    // Al cerrarse no deja nada puesto.
    expect(scene().children.list.length).toBe(before);
  });

  it('la barra de PS: su largo y su color según lo que queda', async () => {
    s = await at('01-littleroot');
    /** El ancho relleno y el color con que se ha pintado. */
    const bar = (current: number, max: number): readonly [number, number] => {
      const g = hpBar(scene(), 10, 10, 48, current, max);
      const { commandBuffer: b } = g as unknown as { commandBuffer: number[] };
      const result = [b.at(-2)!, b[b.length - 6 - 1]!] as const;
      g.destroy();
      return result;
    };
    expect([bar(50, 50), bar(20, 50), bar(5, 50), bar(0, 0), bar(90, 50)].map(([w]) => w)).toEqual([48, 19, 5, 0, 48]);
    expect([bar(50, 50), bar(20, 50), bar(5, 50)].map(([, c]) => c)).toEqual([0x58d080, 0xf8e038, 0xf85838]);
  });
});
