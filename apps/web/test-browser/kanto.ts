import type { PadButton } from '@pokejs/pokeengine';
import { startStage, type Stage, type StageOptions } from './stage';

/** Un puñado de un objeto. */
export interface Stack { readonly itemId: string; readonly quantity: number }

/** Rojo Fuego en Pueblo Paleta con lo que se diga en la mochila. */
export const kantoStage = async (inventory: Readonly<Record<string, readonly Stack[]>> = {}, more: Readonly<Record<string, unknown>> = {}, options: StageOptions = {}): Promise<Stage> => {
  const s = await startStage({
    firered: true, save: '05-gym-roxanne', at: ['PalletTown_Frlg', 10, 12],
    player: (player) => ({ ...player, ...more, inventory: { items: [], poke_balls: [], tm_hm: [], berries: [], key_items: [], ...inventory } }),
    ...options,
  });
  await s.run(60);
  await s.until('se puede andar', () => !(s.app.commands as { busy?: boolean }).busy);
  return s;
};

/** Espera a que se vea un texto y a que la pantalla se quede quieta. */
export const sees = async (s: Stage, text: string): Promise<void> => {
  await s.until(`se ve «${text}»`, () => s.texts().some((t) => t.includes(text)), 1500);
  await s.run(40);
};

/** Pulsa botones, uno a uno, y espera a ver un texto. */
export const go = async (s: Stage, buttons: readonly PadButton[], text?: string): Promise<void> => {
  for (const b of buttons) {
    await s.press(b);
    await s.run(10);
  }
  if (text !== undefined) await sees(s, text);
};

/** Lleva el cursor del menú de encima hasta una fila, aunque no esté a la vista, y la elige. */
export const pick = async (s: Stage, row: string, text?: string): Promise<void> => {
  const last = (t: string): number => s.labels().findLast((l) => l.text === t)?.y ?? NaN;
  for (let i = 0; i < 60; i++) {
    const gap = last(row) - last('▶');
    if (gap === 0) {
      // Los menús de dos columnas (USE | GIVE): si la flecha se mueve de lado, hay que estar en la suya.
      const column = (t: string): number => s.labels().findLast((l) => l.text === t)?.x ?? NaN;
      const aside = column(row) - column('▶');
      if (aside < 32 && aside > 0) return go(s, ['a'], text);
      const from = column('▶');
      await go(s, [aside > 0 ? 'right' : 'left']);
      if (column('▶') === from) return go(s, ['a'], text);
      continue;
    }
    // Las listas recuerdan por dónde iban: si no se ve, se busca hacia arriba y luego hacia abajo.
    await go(s, [(Number.isNaN(gap) ? i >= 20 : gap > 0) ? 'down' : 'up']);
  }
  throw new Error(`No se llega a la fila «${row}»: ${s.texts().join(' / ')}`);
};

/** Abre una pantalla del menú START. */
export const openMenu = async (s: Stage, row: string, text?: string): Promise<void> => {
  await go(s, ['start'], 'EXIT');
  await pick(s, row, text);
};

/** Va a un bolsillo de la mochila, que recuerda por dónde iba. */
export const pocket = async (s: Stage, name: string): Promise<void> => {
  for (let i = 0; i < 6 && !s.texts().includes(name); i++) {
    await go(s, ['left']);
    await s.run(30);
  }
  await sees(s, name);
};
