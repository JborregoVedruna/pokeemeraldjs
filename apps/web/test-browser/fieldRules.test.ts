import { afterEach, describe, expect, it } from 'vitest';
import type { IRendererPort, PokemonData } from '@pokejs/pokeengine';
import { go, openMenu } from './kanto';
import { at, orders, playThrough } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

/** Lo que cambia en pantalla con los ajustes por generación de fuera del combate. */
const data = () => s.app.session.requirePlayer().data;

describe('las cajas del PC', () => {
  /** Coge al primero de la caja, se mueve un hueco y pulsa B: ¿sigue en la mano? */
  const heldAfterB = async (generation: number): Promise<{ placed: boolean; read: string }> => {
    s = await at('04-rustboro', {
      features: { 'mechanics.pcButtonB': generation },
      player: (p) => ({ ...p, boxes: Array.from({ length: 14 }, (_, i) => Array.from({ length: 30 }, (_, k) => (i === 0 && k === 0 ? { ...(p.party as PokemonData[])[0]!, uid: 'caja' } : null))) }),
    });
    const work = orders(s, ['special', 'ShowPokemonStorageSystemPC']);
    await s.until('el menú del PC', () => s.texts().includes('MOVE POKéMON'), 600);
    await s.press('a');
    await s.until('las cajas', () => s.phaser.scene.isActive('MenuScene') && s.texts().length > 2, 600);
    await s.run(60);
    await s.press('a');
    await s.run(20);
    await s.press('a');
    await s.run(40);
    await s.press('right');
    await s.run(20);
    await s.press('b');
    await s.run(60);
    const placed = !!(data() as unknown as { boxes: (object | null)[][] }).boxes[0]![1];
    const read = s.texts().join(' ');
    // Mientras siga en la mano se suelta en un hueco libre, y se sale.
    const inHand = (): boolean => !(data() as unknown as { boxes: (object | null)[][] }).boxes[0]!.some(Boolean);
    await playThrough(s, 'salir', work, (texts) => {
      return inHand() || /Exit from the BOX/i.test(texts.join(' ')) ? 'a' : 'b';
    });
    return { placed, read };
  };

  it('B deja al que se lleva en la mano o, hasta la 3.ª generación, solo avisa', async () => {
    const now = await heldAfterB(9);
    expect(now.placed).toBe(true);
    s.destroy();
    const before = await heldAfterB(3);
    expect(before.placed).toBe(false);
    expect(before.read).toMatch(/holding/i);
  });
});

it('la pesca sin minijuego espera a que se pulse A', async () => {
  s = await at('06-dewford');
  const screen = (s.app.scripts as unknown as { presenter: Required<IRendererPort> }).presenter;
  const catching = screen.playFishing({ rod: 'old', dots: [2], bite: true, reelFrames: Number.MAX_SAFE_INTEGER, simple: true }, { bite: 'Oh! A bite!' });
  await s.until('pica', () => s.texts().some((t) => t.includes('bite')), 600);
  await s.run(900);
  await s.press('a');
  await s.finish('pescado', catching, 600);
  expect(await catching).toBe('hooked');
});

it('la Pokédex, en metros y kilos y con los huecos de uno en uno', async () => {
  s = await at('26i-pokedex', { features: { 'pokedex.units': 'metric', 'pokedex.gaps': 'one' }, player: (p) => ({ ...p, pokedex: { ...(p.pokedex as object), seen: ['treecko', 'wurmple'], caught: ['treecko'] } }) });
  await openMenu(s, 'POKéDEX');
  await s.run(120);
  // El hueco de detrás de Treecko, con guiones en vez de número.
  expect(s.texts().join(' ')).toMatch(/---/);
  await go(s, ['a'], 'HT');
  await s.run(60);
  expect(s.texts().join(' ')).toMatch(/0\.5m.*5\.0kg/s);
  expect(s.errors).toEqual([]);
});
