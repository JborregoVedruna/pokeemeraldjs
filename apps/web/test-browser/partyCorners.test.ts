import { afterEach, describe, expect, it } from 'vitest';
import type { PadButton } from '@pokejs/pokeengine';
import { pick, sees } from './kanto';
import { at, orders, playThrough } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const data = () => s.app.session.requirePlayer().data;
const tap = async (...buttons: PadButton[]): Promise<void> => { for (const b of buttons) { await s.press(b); await s.run(20); } };

describe('con un compañero al lado', () => {
  it('se eligen tres, se enseñan los dos equipos y los dos entran de frente si él no tiene dibujo de espaldas', async () => {
    s = await at('21t-space-center-steven');
    // Como los compañeros del Frente: solo su foto.
    const repo = (s.app.scripts as unknown as { repository: { getTrainer(id: string): Promise<{ backSprite?: string }> } }).repository;
    const real = repo.getTrainer.bind(repo);
    repo.getTrainer = async (id) => { const t = { ...(await real(id)) }; if (/PARTNER/.test(String(id))) delete t.backSprite; return t; };
    let moved = false;
    await s.press('a');
    for (let i = 0; i < 900 && !s.app.session.battle; i++) {
      const texts = s.texts();
      // A sobre quien no está apuntado y abajo si ya lo está; con los tres, confirmar.
      const done = texts.includes('THIRD') || !texts.includes('FIRST');
      moved = !moved && !done;
      await s.press(texts.includes('ENTER') || done ? 'a' : moved ? 'down' : 'a');
      await s.run(14);
    }
    expect(s.app.session.battle?.sides.player.trainerB).toBeTruthy();
    await s.run(1200);
    expect(s.phaser.scene.isActive('BattleScene')).toBe(true);
    expect(s.errors).toEqual([]);
  });
});

describe('la mochila de la Pirámide', () => {
  it('no hay sitio: se elige qué tirar', async () => {
    s = await at('23k-battle-pyramid');
    const pyramid = (s.app.scripts as unknown as { pyramid: { setBag(bag: readonly (readonly [string, number])[]): void; view(): { stacks: readonly { itemId: string; quantity: number }[] } } }).pyramid;
    pyramid.setBag([['potion', 3], ['oran_berry', 2]]);
    const work = orders(s, ['special', 'ChooseItemsToTossFromPyramidBag']);
    await sees(s, 'Potion');
    await tap('a');
    await pick(s, 'TOSS');
    await s.run(30);
    await tap('a');
    await sees(s, 'YES');
    await tap('a', 'a');
    await playThrough(s, 'salir', work, ['b']);
    expect(pyramid.view().stacks).toEqual([{ itemId: 'potion', quantity: 2 }, { itemId: 'oran_berry', quantity: 2 }]);
    expect(data().party.length).toBeGreaterThan(0);
  });
});
