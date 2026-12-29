import { afterEach, describe, expect, it } from 'vitest';
import { at } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

/** HeartGold con el Pokégear y esos números apuntados. */
const withPhone = (...contacts: string[]): Promise<Stage> => at('johto/05-gym-bugsy', {
  heartgold: true, player: (player) => ({ ...player, flags: [...(player['flags'] as string[]).filter((f) => !f.startsWith('FLAG_PHONE_CONTACT')), 'FLAG_GOT_POKEGEAR', ...contacts.map((c) => `FLAG_PHONE_CONTACT_${c}`)] }),
});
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
/** Los nombres de la agenda, por orden. */
const names = (...all: string[]): string[] => s.labels().filter((l) => all.includes(l.text)).sort((a, b) => a.y - b.y).map((l) => l.text);

describe('el Pokégear', () => {
  it('llama, ordena y mueve los números de la agenda', async () => {
    s = await withPhone('JOEY', 'MOTHER', 'PROF__ELM');
    await openGear();
    await choose('PHONE');
    await s.until('la agenda', () => s.texts().includes('ROUTE 30'));
    const before = names('JOEY', 'PROF. ELM');
    expect(before).toEqual(['PROF. ELM', 'JOEY']);
    // Por orden alfabético, Joey (40) va antes que Elm (57).
    await s.press('a');
    await choose('SORT');
    await choose('ALPHABET');
    expect(names('JOEY', 'PROF. ELM')).toEqual(['JOEY', 'PROF. ELM']);
    // Se mueve el primero al final.
    await s.press('a');
    await choose('MOVE');
    await s.press('right');
    await s.press('a');
    await s.run(20);
    expect(names('JOEY', 'PROF. ELM')).toEqual(['PROF. ELM', 'JOEY']);
    // Se llama, se cuelga y se vuelve a la agenda.
    await s.press('a');
    await s.press('a');
    await s.until('el tono', () => s.texts().some((t) => t.startsWith('...')));
    for (let i = 0; i < 60 && !s.texts().includes('ROUTE 30'); i++) {
      await s.press('a');
      await s.run(20);
    }
    expect(s.texts()).toContain('ROUTE 30');
    await s.press('b');
    await choose('QUIT');
    await s.until('el menú', () => s.texts().includes('SAVE'));
    expect(s.errors).toEqual([]);
  });

  it('sin apuntar a nadie está mamá, y el mapa se abre y se cierra', async () => {
    s = await withPhone();
    await openGear();
    await choose('PHONE');
    await s.until('la agenda', () => s.texts().includes('MOTHER'));
    expect(s.texts()).not.toContain('PROF. ELM');
    await s.press('b');
    await choose('MAP');
    await s.run(120);
    await s.press('b');
    await s.until('el aparato', () => s.texts().includes('QUIT'));
    await s.press('b');
    expect(s.errors).toEqual([]);
  });
});
