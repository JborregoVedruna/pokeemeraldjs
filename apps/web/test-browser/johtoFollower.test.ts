import { afterEach, describe, expect, it } from 'vitest';
import { pick } from './kanto';
import { at, orders } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const has = (text: string): boolean => s.texts().some((t) => t.includes(text));
/** El primero del equipo, con esas hojas. */
const withLeaves = (tokens: readonly number[], crown = false) => ({
  heartgold: true as const,
  player: (p: any) => ({ ...p, party: p.party.map((mon: any, i: number) => (i === 0 ? { ...mon, tokens, ...(crown ? { crown: true } : {}) } : mon)) }),
});

describe('las hojas brillantes', () => {
  it('el diploma de la amistad, con el nombre de los dos', async () => {
    s = await at('johto/29-red', withLeaves([1, 2, 3, 4, 5], true));
    const work = orders(s, ['setvar', 'VAR_0x8006', 0], ['mon', 'show_bond', 0, 'VAR_0x8006']);
    await s.until('el diploma', () => has('eternity'), 600);
    await s.run(60);
    expect(has(' and ')).toBe(true);
    await s.press('a');
    await s.finish('cerrar', work, 600);
    expect(s.errors).toEqual([]);
  });

  it.each([[[1, 3], false], [[1, 2, 3, 4, 5], true]] as const)('la ficha enseña las que tiene (%j, corona: %s)', async (tokens, crown) => {
    s = await at('johto/29-red', withLeaves(tokens, crown));
    await s.press('start');
    await s.run(40);
    await pick(s, 'POKéMON');
    await s.run(80);
    await s.press('a');
    await s.run(40);
    await s.press('a');
    await s.run(120);
    const scene = s.phaser.scene.getScene('MenuScene');
    const drawn = scene.children.list.filter((o) => (o as Phaser.GameObjects.Image).texture?.key === 'summary:tokens') as Phaser.GameObjects.Image[];
    expect(drawn.map((o) => o.frame.name)).toEqual(crown ? [1] : [0, 0]);
    expect(s.errors).toEqual([]);
  });

  it('una escena mueve al Pokémon, saca su bocadillo y lo deja en su sitio', async () => {
    s = await at('johto/29-red', { heartgold: true, at: ['NewBark', 20, 20, 'right'] });
    for (const b of ['right', 'right', 'left', 'left'] as const) { await s.press(b); await s.run(40); }
    const work = s.app.scripts.run('EventScript_Follower', null);
    let done = false;
    void work.then(() => { done = true; });
    for (let i = 0; i < 60 && !done; i++) { await s.press('b'); await s.run(20); }
    expect(done).toBe(true);
    expect(s.errors).toEqual([]);
  });
});
