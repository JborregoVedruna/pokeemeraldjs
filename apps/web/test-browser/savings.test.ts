import { afterEach, describe, expect, it } from 'vitest';
import { at, orders } from './play';
import type { Stage } from './stage';

let s: Stage;
afterEach(() => s.destroy());

describe('los ahorros', () => {
  it('se elige la cantidad cifra a cifra y se ve cómo cambia', async () => {
    s = await at('johto/05-gym-bugsy', { heartgold: true, player: (player) => ({ ...player, money: 5000, vars: { ...(player['vars'] as object), VAR_MOM_SAVINGS: 1234 } }) });
    await s.run(120);
    // El cuadro, y sacar dinero.
    const work = orders(s, ['lockall'], ['setvar', 'VAR_0x8004', 1], ['special', 'SavingsBox'], ['specialvar', 'VAR_RESULT', 'BankTransaction'], ['special', 'SavingsBox'], ['waitbuttonpress'], ['setvar', 'VAR_0x8004', 0], ['special', 'SavingsBox'], ['releaseall']);
    await s.until('el cuadro', () => s.texts().includes('DEPOSITED') && s.texts().includes('¥1234') && s.texts().includes('¥5000'));
    // Dos centenas y una unidad.
    for (const button of ['up', 'left', 'left', 'up', 'up', 'a'] as const) await s.press(button);
    await s.until('lo que queda', () => s.texts().includes('¥1033') && s.texts().includes('¥5201'));
    await s.press('a');
    await work;
    expect(s.texts()).not.toContain('DEPOSITED');
    expect(s.errors).toEqual([]);
  });
});
