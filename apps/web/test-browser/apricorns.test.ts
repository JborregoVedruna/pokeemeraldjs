import { afterEach, describe, expect, it } from 'vitest';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

describe('los Bonguris', () => {
  it('se sacude el árbol y el fruto deja de verse', async () => {
    s = await at('johto/05-gym-bugsy', { heartgold: true, player: (player) => ({ ...player, location: { ...(player['location'] as object), mapId: 'Azalea', position: { x: 12, y: 6 }, facing: 'up' } }) });
    await s.run(300);
    await s.press('a');
    await s.until('el árbol', () => s.texts().some((t) => t.includes('Apricorn Tree')));
    for (let i = 0; i < 20 && !s.texts().some((t) => t.includes('Apricorn Box')); i++) {
      await s.press('a');
      await s.run(30);
    }
    expect(s.app.session.requirePlayer().hasFlag('FLAG_DAILY_APRICORN_30')).toBe(true);
    expect(s.errors).toEqual([]);
  });
});
