import { afterEach, describe, expect, it } from 'vitest';
import type { PadButton, PokemonData } from '@pokejs/pokeengine';
import { at, orders, playThrough } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

const data = () => s.app.session.requirePlayer().data;
const boxes = (): readonly (readonly (PokemonData | null)[])[] => ((data() as unknown as { boxes?: (PokemonData | null)[][] }).boxes ?? []);
const everyone = (): string[] => [...data().party, ...boxes().flat()].flatMap((m) => (m ? [m.uid] : [])).sort();
/** Un equipo de tres y una caja 1 con nueve, algunos con objeto. */
const stocked = (p: Record<string, unknown>): Record<string, unknown> => {
  const party = p.party as PokemonData[];
  const box = Array.from({ length: 30 }, (_, i) => (i % 3 === 0 && i < 27 ? { ...party[i % party.length]!, uid: `caja-${i}`, heldItemId: i % 2 ? 'oran_berry' : null } : null));
  return { ...p, boxes: Array.from({ length: 14 }, (_, i) => (i === 0 ? box : Array(30).fill(null))) };
};
const MODES = ['MOVE POKéMON', 'DEPOSIT POKéMON', 'WITHDRAW POKéMON', 'MOVE ITEMS'] as const;
/** Entra en las cajas a hacer eso: baja en el menú del PC hasta su fila. */
const enter = async (mode: number): Promise<{ readonly work: Promise<void> }> => {
  const work = orders(s, ['special', 'ShowPokemonStorageSystemPC']);
  await s.until('el menú del PC', () => s.texts().includes(MODES[mode]!), 600);
  for (let i = 0; i < mode; i++) { await s.press('down'); await s.run(4); }
  await s.press('a');
  await s.until('las cajas', () => s.phaser.scene.isActive('MenuScene') && s.texts().length > 2, 600);
  await s.run(60);
  return { work };
};

describe('las cajas del PC', () => {
  it.each([[0], [1], [2], [3]])('al azar, modo %i: nadie se pierde ni sale dos veces', async (mode) => {
    s = await at('04-rustboro', { player: stocked });
    const before = everyone();
    const { work } = await enter(mode);
    let state = mode + 11;
    let turns = 0;
    const read = await playThrough(s, MODES[mode]!, work, (texts) => {
      state = (Math.imul(state, 1103515245) + 24691) >>> 0;
      // Al menú de soltar se le dice siempre que no.
      if (/Release this/i.test(texts.join(' '))) return 'b';
      if (++turns > 900) return texts.some((t) => /Exit from the BOX/i.test(t)) ? 'a' : (['b', 'b', 'b', 'a', 'down'] as const)[(state >>> 16) % 5]!;
      return (['a', 'a', 'a', 'a', 'down', 'down', 'up', 'left', 'right', 'right', 'l', 'r', 'select', 'start', 'b'] as PadButton[])[(state >>> 16) % 15]!;
    }, { limit: 120_000, gap: 14 });
    expect(read.size).toBeGreaterThan(15);
    expect(everyone()).toEqual(before);
    expect(data().party.some((m) => m.currentHp > 0)).toBe(true);
  }, 200_000);

  it('con la mano amarilla se cogen varios a la vez y se dejan en otra caja', async () => {
    s = await at('04-rustboro', { player: stocked });
    const before = everyone();
    const { work } = await enter(0);
    await s.press('select');
    // A pulsado, y se estira el rectángulo dos a la derecha y una abajo.
    s.pad.press('a');
    await s.run(6);
    for (const b of ['right', 'right', 'right', 'down'] as const) { s.pad.press(b); await s.run(3); s.pad.release(b); await s.run(6); }
    s.pad.release('a');
    await s.run(20);
    await s.press('down', 'up', 'r');
    await s.run(20);
    await s.press('a');
    await s.run(20);
    const next = boxes()[1]!.flatMap((m, i) => (m ? [[i, m.uid]] : []));
    expect(next).toEqual([[0, 'caja-0'], [3, 'caja-3'], [6, 'caja-6'], [9, 'caja-9']]);
    await playThrough(s, 'salir', work, (texts) => (texts.some((t) => /Exit from the BOX/i.test(t)) ? 'a' : 'b'));
    expect(everyone()).toEqual(before);
  });
});
