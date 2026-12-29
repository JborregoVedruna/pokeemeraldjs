import { afterEach, describe, expect, it } from 'vitest';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

/** HeartGold con el Pokégear y la radio puesta. */
const withRadio = (...flags: string[]): Promise<Stage> => at('johto/05-gym-bugsy', { heartgold: true, player: (player) => ({ ...player, flags: [...(player['flags'] as string[]), 'FLAG_GOT_POKEGEAR', ...flags] }) });
/** Baja el cursor hasta la fila que dice eso. */
const choose = async (label: string): Promise<void> => {
  await s.until(label, () => s.texts().includes(label));
  const row = s.labels().filter((l) => l.text === label).at(-1)!.y;
  for (let i = 0; i < 12 && !s.labels().some((l) => l.text === '▶' && Math.abs(l.y - row) < 4); i++) await s.press('down');
  await s.press('a');
  await s.run(20);
};
/** Abre el aparato desde el menú. */
const openGear = async (): Promise<void> => {
  await s.run(300);
  await s.press('start');
  await choose('POKéGEAR');
  await s.until('el aparato', () => s.texts().includes('QUIT'));
};
/** Lleva la aguja hasta ese número. */
const tune = async (to: string): Promise<void> => {
  for (let i = 0; i < 60 && !s.texts().includes(to); i++) await s.press('right');
  await s.run(30);
};

describe('la radio', () => {
  it('se mueve la aguja, se oye un programa y se guarda', async () => {
    s = await withRadio('FLAG_GOT_POKEGEAR_RADIO');
    await openGear();
    await choose('RADIO');
    // Al principio del dial no hay nada, y no se puede ir más a la izquierda.
    await s.until('el dial', () => s.texts().includes('0.0'));
    expect(s.texts()).toContain('...');
    await s.press('left');
    expect(s.texts()).toContain('0.0');
    // Al lado de la emisora se oye con ruido.
    await tune('4.0');
    await s.until('el programa', () => s.texts().includes('Pokémon Talk'));
    await tune('4.5');
    await s.until('quien lo lleva', () => s.texts().includes('Mary and Oak'));
    const words = (): string[] => s.labels().filter((l) => l.y >= 112 && l.text !== '').map((l) => l.text);
    await s.until('dos renglones', () => words().length === 2);
    const before = words().join();
    await s.run(400);
    expect(words().join()).not.toBe(before);
    await s.press('b');
    await s.until('el aparato', () => s.texts().includes('QUIT'));
    expect(s.errors).toEqual([]);
  });

  it('sin la tarjeta no sale en el aparato', async () => {
    s = await withRadio();
    await openGear();
    expect(s.texts()).not.toContain('RADIO');
    expect(s.texts()).toContain('PHONE');
  });
});
